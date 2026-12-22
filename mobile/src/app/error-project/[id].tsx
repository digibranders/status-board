import { useFocusEffect, useLocalSearchParams, useRouter, type Href } from "expo-router";
import { Bug, MagnifyingGlass } from "phosphor-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { Share, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { ApiError } from "@/core/api/socketClient";
import { messageOf } from "@/core/errors";
import { getProject } from "@/core/errors/api";
import { agentPrompt, platformOf, setupFor } from "@/core/errors/shared";
import type { ErrorProject } from "@/core/errors/types";
import { CodeBlock } from "@/features/errors/CodeBlock";
import { Section } from "@/features/errors/Section";
import { hasReceivedEvent, projectLinks } from "@/features/errors/projectLogic";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { timeAgo } from "@/ui/format";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

type Load = { kind: "loading" } | { kind: "missing" } | { kind: "failed"; message: string } | { kind: "ready"; project: ErrorProject };

/** The setup guide of one project: whether events have arrived, the DSN, and the code for its platform. */
export default function SetupScreen() {
    const { isAdmin } = usePermissions();
    const router = useRouter();
    const now = useNow();
    const request = useApp((s) => s.request);
    const errorsVersion = useApp((s) => s.errorsVersion);
    const session = useApp((s) => s.session);
    const { id } = useLocalSearchParams<{ id: string }>();
    const projectId = Number(id);
    const validId = Number.isInteger(projectId) && projectId > 0;

    const [load, setLoad] = useState<Load>(validId ? { kind: "loading" } : { kind: "missing" });

    const fetchProject = useCallback(async () => {
        if (!validId) {
            return;
        }
        try {
            const project: ErrorProject | undefined = await getProject(request, projectId);
            setLoad(project ? { kind: "ready", project } : { kind: "missing" });
        } catch (e) {
            // The server refuses a project that was deleted or is not the user's
            setLoad(e instanceof ApiError && e.code === "server" ? { kind: "missing" } : { kind: "failed", message: messageOf(e) });
        }
    }, [request, projectId, validId]);

    useFocusEffect(
        useCallback(() => {
            void fetchProject();
        }, [fetchProject])
    );

    // A new event turns "Waiting for the first event" into the time of the last one
    const loadedVersion = useRef(errorsVersion);
    useEffect(() => {
        if (loadedVersion.current !== errorsVersion) {
            loadedVersion.current = errorsVersion;
            void fetchProject();
        }
    }, [errorsVersion, fetchProject]);

    if (load.kind !== "ready") {
        return (
            <Screen>
                <Header title="Setup" />
                {load.kind === "loading" ? (
                    <View style={styles.skeletons}>
                        <Skeleton height={28} width="60%" />
                        <Skeleton height={120} />
                    </View>
                ) : load.kind === "missing" ? (
                    <EmptyState icon={MagnifyingGlass} title="Project not found" description="It may have been deleted.">
                        <Button label="Back to projects" variant="secondary" onPress={() => router.back()} />
                    </EmptyState>
                ) : (
                    <EmptyState icon={Bug} title="Could not load the project" description={load.message}>
                        <Button label="Retry" variant="secondary" onPress={() => void fetchProject()} />
                    </EmptyState>
                )}
            </Screen>
        );
    }

    const { project } = load;
    const received = hasReceivedEvent(project);
    const links = session ? projectLinks(session.serverUrl, project) : null;

    if (!links) {
        return (
            <Screen>
                <Header title={project.name} />
                <EmptyState icon={Bug} title="This address cannot receive errors" description="The server address on this phone is not valid. Sign in again." />
            </Screen>
        );
    }

    const platform = platformOf(project.platform);
    const setup = setupFor(platform.id, links);
    const prompt = agentPrompt(platform.id, links);
    const uploadSettings = [`SENTRY_URL=${links.baseUrl}`, "SENTRY_ORG=statusboard", `SENTRY_PROJECT=${links.slug}`, "SENTRY_AUTH_TOKEN=<upload token>"].join("\n");

    function sharePrompt() {
        void Share.share({ message: prompt }).catch(() => undefined);
    }

    return (
        <Screen scroll edges={["top", "bottom"]}>
            <Header title={project.name} />

            <Card style={styles.status}>
                <View style={styles.statusRow}>
                    <StatusDot state={received ? "up" : "pending"} />
                    <Text style={styles.statusText}>{received ? `Received an event ${timeAgo(project.lastSeen, now)}` : "Waiting for the first event"}</Text>
                </View>
                {received ? <Button label="View issues" variant="secondary" onPress={() => router.navigate("/errors" as Href)} /> : null}
            </Card>

            <Section title="Set up with a coding agent">
                <Text tone="secondary">Share this prompt with a coding agent that has your project open. The prompt holds no secret.</Text>
                <Button label="Share prompt" variant="secondary" onPress={sharePrompt} />
            </Section>

            <Section title="Or set it up yourself">
                <Text variant="caption" tone="secondary">
                    Install the SDK
                </Text>
                <CodeBlock title="Terminal" code={setup.install} />
                <Text variant="caption" tone="secondary">
                    Add the code
                </Text>
                {setup.files.map((file) => (
                    <CodeBlock key={file.name} title={file.name} code={file.code} />
                ))}
                <Text variant="caption" tone="secondary">
                    Use this DSN. It is the address the app sends errors to.
                </Text>
                <CodeBlock title="DSN" code={links.dsn} />
            </Section>

            {platform.maps ? (
                <Section title="Upload source maps">
                    <Text tone="secondary">Create an upload token in the project settings, then add these values to the build.</Text>
                    <CodeBlock title=".env" code={uploadSettings} />
                </Section>
            ) : null}

            <Section title="Send a test error">
                <Text tone="secondary">Run this once from a temporary button or script. The error should appear within a few seconds.</Text>
                <CodeBlock title="Test" code={setup.verify} />
            </Section>

            {isAdmin ? (
                <View style={styles.actions}>
                    <Button label="Project settings" variant="secondary" onPress={() => router.push({ pathname: "/error-project/edit", params: { id: String(project.id) } })} />
                </View>
            ) : null}
        </Screen>
    );
}

const styles = StyleSheet.create({
    skeletons: { gap: space.md, marginTop: space.md },
    status: { gap: space.md, marginTop: space.sm },
    statusRow: { flexDirection: "row", alignItems: "center", gap: space.md },
    statusText: { flex: 1 },
    actions: { marginTop: space.xl },
});
