/*
 * The platforms a project can be for, and the setup each one needs. Shared by the web app (guides and prompts) and
 * the server (which accepts only these ids).
 */

export const PLATFORMS = [
    { id: "nextjs", name: "Next.js", short: "NX", family: "browser", maps: true },
    { id: "react", name: "React", short: "RE", family: "browser", maps: true },
    { id: "javascript", name: "Browser JavaScript", short: "JS", family: "browser", maps: true },
    { id: "react-native", name: "React Native", short: "RN", family: "mobile", maps: false },
    { id: "node", name: "Node.js", short: "NO", family: "server", maps: false },
    { id: "express", name: "Express", short: "EX", family: "server", maps: false },
    { id: "fastify", name: "Fastify", short: "FY", family: "server", maps: false },
    { id: "python", name: "Python", short: "PY", family: "server", maps: false },
    { id: "fastapi", name: "FastAPI", short: "FA", family: "server", maps: false },
    { id: "other", name: "Other Sentry SDK", short: "??", family: "server", maps: false },
];

export const PLATFORM_IDS = PLATFORMS.map((platform) => platform.id);

/**
 * @param {string} id Platform id
 * @returns {object} The platform, "other" when unknown
 */
export function platformOf(id) {
    return PLATFORMS.find((platform) => platform.id === id) ?? PLATFORMS.at(-1);
}

const OFF = "// Status Board stores errors only";

/**
 * Next.js uploads maps from its build plugin. A Vite or plain bundler build needs these two commands.
 * @param {string} folder Build output folder
 * @returns {{name: string, code: string}} Step that uploads source maps
 */
function uploadStep(folder) {
    return {
        name: `After each production build (turn source maps on, in Vite: build.sourcemap = true)`,
        code: `npm install --save-dev @sentry/cli
npx sentry-cli sourcemaps inject ${folder}
npx sentry-cli sourcemaps upload ${folder}`,
    };
}

/**
 * @param {string} sdk Package name
 * @param {string} dsn DSN
 * @param {string} extra More lines for the init call
 * @returns {string} A JavaScript init call
 */
function jsInit(sdk, dsn, extra = "") {
    return `import * as Sentry from "${sdk}";

Sentry.init({
    dsn: "${dsn}",
    environment: process.env.NODE_ENV,
    ${OFF}
    tracesSampleRate: 0,${extra}
});`;
}

/**
 * @param {string} dsn DSN
 * @returns {string} A Python init call
 */
function pythonInit(dsn) {
    return `import sentry_sdk

sentry_sdk.init(
    dsn="${dsn}",
    environment="production",
    # Status Board stores errors only
    traces_sample_rate=0,
    send_default_pii=False,
)`;
}

/**
 * @param {string} id Platform id
 * @param {{dsn: string, baseUrl: string, slug: string}} values What the project is reached by
 * @returns {{install: string, files: {name: string, code: string}[], verify: string}} What to do in the app
 */
export function setupFor(id, { dsn, baseUrl, slug }) {
    const browserVerify = `// Run once, for example from a temporary button
setTimeout(() => {
    throw new Error("Status Board test error");
});`;

    switch (id) {
        case "nextjs":
            return {
                install: "npm install @sentry/nextjs",
                files: [
                    {
                        name: "instrumentation-client.ts",
                        code: `${jsInit("@sentry/nextjs", dsn)}

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;`,
                    },
                    { name: "sentry.server.config.ts", code: jsInit("@sentry/nextjs", dsn) },
                    { name: "sentry.edge.config.ts", code: jsInit("@sentry/nextjs", dsn) },
                    {
                        name: "instrumentation.ts",
                        code: `import * as Sentry from "@sentry/nextjs";

export async function register() {
    if (process.env.NEXT_RUNTIME === "nodejs") {
        await import("./sentry.server.config");
    }
    if (process.env.NEXT_RUNTIME === "edge") {
        await import("./sentry.edge.config");
    }
}

export const onRequestError = Sentry.captureRequestError;`,
                    },
                    {
                        name: "next.config.mjs",
                        code: `import { withSentryConfig } from "@sentry/nextjs";

const nextConfig = {};

export default withSentryConfig(nextConfig, {
    // Source maps go to Status Board. Without a token the build still succeeds.
    sentryUrl: "${baseUrl}",
    org: "status-board",
    project: "${slug}",
    authToken: process.env.SENTRY_AUTH_TOKEN,
    telemetry: false,
});`,
                    },
                ],
                verify: browserVerify,
            };
        case "react":
            return {
                install: "npm install @sentry/react",
                files: [
                    {
                        name: "src/main.tsx, before the app renders",
                        code: `import * as Sentry from "@sentry/react";

Sentry.init({
    dsn: "${dsn}",
    environment: import.meta.env.MODE,
    ${OFF}
    tracesSampleRate: 0,
});`,
                    },
                    {
                        name: "Around your app, so render errors are caught",
                        code: `<Sentry.ErrorBoundary fallback={<p>Something went wrong.</p>}>
    <App />
</Sentry.ErrorBoundary>`,
                    },
                    uploadStep("dist"),
                ],
                verify: browserVerify,
            };
        case "javascript":
            return {
                install: "npm install @sentry/browser",
                files: [
                    {
                        name: "Your entry file",
                        code: `import * as Sentry from "@sentry/browser";

Sentry.init({
    dsn: "${dsn}",
    ${OFF}
    tracesSampleRate: 0,
});`,
                    },
                    uploadStep("dist"),
                ],
                verify: browserVerify,
            };
        case "react-native":
            return {
                install: "npx expo install @sentry/react-native",
                files: [{ name: "App entry", code: jsInit("@sentry/react-native", dsn) }],
                verify: `Sentry.captureException(new Error("Status Board test error"));`,
            };
        case "node":
        case "express":
        case "fastify": {
            const handler = {
                express: `import * as Sentry from "@sentry/node";

// After all routes, before your own error handler
Sentry.setupExpressErrorHandler(app);`,
                fastify: `import * as Sentry from "@sentry/node";

// Before registering routes
Sentry.setupFastifyErrorHandler(app);`,
            }[id];
            const files = [
                { name: "instrument.js, imported before everything else", code: jsInit("@sentry/node", dsn) },
            ];
            if (handler) {
                files.push({ name: "Where the server is built", code: handler });
            }
            return {
                install: "npm install @sentry/node",
                files,
                verify: `Sentry.captureException(new Error("Status Board test error"));
await Sentry.flush(5000);`,
            };
        }
        case "python":
        case "fastapi":
            return {
                install: id === "fastapi" ? 'pip install "sentry-sdk[fastapi]"' : "pip install sentry-sdk",
                files: [
                    {
                        name: id === "fastapi" ? "main.py, before the app is created" : "At start up",
                        code: pythonInit(dsn),
                    },
                ],
                verify: `sentry_sdk.capture_message("Status Board test error", level="error")
sentry_sdk.flush(5)`,
            };
        default:
            return {
                install: "Install the Sentry SDK for your language",
                files: [{ name: "DSN to give the SDK", code: dsn }],
                verify: "Capture a test exception with the SDK",
            };
    }
}

/**
 * A prompt that has an AI coding agent do the whole setup. It carries no secret: the DSN is public by design.
 * @param {string} id Platform id
 * @param {object} project dsn, baseUrl and slug of the project
 * @returns {string} Prompt
 */
export function agentPrompt(id, project) {
    const platform = platformOf(id);
    const setup = setupFor(id, project);
    const files = setup.files.map((file) => `### ${file.name}\n\`\`\`\n${file.code}\n\`\`\``).join("\n\n");
    const maps = platform.maps
        ? `
## Source maps
Make the production build upload source maps, using the code above. It reads these where the app is built, and the
build must still succeed when they are missing. Do not invent a token and do not write it into the repository. Tell me to create one in Status Board, then to set:
\`\`\`
SENTRY_URL=${project.baseUrl}
SENTRY_ORG=status-board
SENTRY_PROJECT=${project.slug}
SENTRY_AUTH_TOKEN=<upload token>
\`\`\`
`
        : "";

    return `Set up error reporting for this ${platform.name} app with the official Sentry SDK. Events go to our own
server, Status Board, which speaks the Sentry protocol. Nothing may be sent to sentry.io.

DSN: ${project.dsn}

## Rules
- Read the code first. If Sentry is already set up, change its DSN and remove what is listed below. Do not add a
  second init.
- Status Board stores errors only. Set the traces sample rate to 0 and remove session replay, profiling, logs and
  cron check-ins.
- Remove any \`tunnelRoute\` option. It only works with sentry.io.
- Do not run the Sentry wizard. It signs in to sentry.io.
- Keep the project's own structure and conventions. Use its package manager.

## Install
\`\`\`
${setup.install}
\`\`\`

## Code
${files}
${maps}
## Verify
Send one test error, then remove the test code:
\`\`\`
${setup.verify}
\`\`\`
Then run the project's lint, type check, tests and build, and tell me which files you changed and what I still have
to set by hand.`;
}
