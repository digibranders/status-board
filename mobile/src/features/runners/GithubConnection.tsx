import { CaretDown, CaretRight, CheckCircle, Clock } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { Alert, Linking, Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { getRunnerSetup, rotateRunnerSecret, saveRunner, saveRunnerToken } from "@/core/runners/api";
import { webhookUrl } from "@/core/runners/format";
import type { RunnerSetup } from "@/core/runners/types";
import { CodeBlock } from "@/features/errors/CodeBlock";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { Pending } from "./Section";
import { useLiveLoad } from "./useLiveLoad";

const VERIFY_MS = 10_000;
const NEW_TOKEN_URL = "https://github.com/settings/personal-access-tokens/new";

const isSaved = (setup: RunnerSetup) => setup.webhookSecret !== null || setup.runnerName !== "";

/** How a runner machine is connected to GitHub: its name there, the webhook and the token for logs. Admins only. */
export function GithubConnection({ serverId }: { serverId: number }) {
    const { t } = useTheme();
    const request = useApp((s) => s.request);
    const baseUrl = useApp((s) => s.session?.serverUrl ?? "");
    const [open, setOpen] = useState<boolean | null>(null);
    const [showSetup, setShowSetup] = useState(false);
    const [name, setName] = useState<string | null>(null);
    const [labels, setLabels] = useState<string | null>(null);
    const [nameError, setNameError] = useState<string | null>(null);
    const [token, setToken] = useState("");
    const [replacing, setReplacing] = useState(false);
    const [unreadable, setUnreadable] = useState<string[]>([]);
    const [busy, setBusy] = useState<"runner" | "secret" | "token" | null>(null);
    const [failed, setFailed] = useState<{ part: "runner" | "secret" | "token"; text: string } | null>(null);

    // GitHub confirms with its first event, so ask until it did
    const load = useLiveLoad(
        useCallback(() => getRunnerSetup(request, serverId), [request, serverId]),
        (data) => (data && isSaved(data) && !data.verified ? VERIFY_MS : null)
    );
    const setup = load.data;
    const verified = setup?.verified === true;
    // Stays open once it opened by itself, so the fields do not vanish while someone types
    if (open === null && setup && !verified) {
        setOpen(true);
    }
    const isOpen = open ?? (setup === null && load.error !== null);
    const Caret = isOpen ? CaretDown : CaretRight;
    const nameValue = name ?? (setup?.runnerName || setup?.detectedName || "");
    const labelsValue = labels ?? setup?.labels.join(", ") ?? "";

    async function run(part: "runner" | "secret" | "token", work: () => Promise<void>) {
        setBusy(part);
        setFailed(null);
        try {
            await work();
            load.refresh();
        } catch (e) {
            setFailed({ part, text: messageOf(e) });
        } finally {
            setBusy(null);
        }
    }

    function save() {
        if (nameValue.trim() === "") {
            setNameError("Enter the runner name.");
            return;
        }
        void run("runner", async () => {
            await saveRunner(request, serverId, { runnerName: nameValue.trim(), labels: labelsValue });
            setName(null);
            setLabels(null);
        });
    }

    function saveToken(value: string) {
        void run("token", async () => {
            setUnreadable(await saveRunnerToken(request, serverId, value));
            setToken("");
            setReplacing(false);
        });
    }

    function confirmRotate() {
        Alert.alert("Rotate the webhook secret?", "The old secret stops working at once. Add the new secret to the webhook in GitHub, or GitHub deliveries are refused.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Rotate secret",
                style: "destructive",
                onPress: () =>
                    void run("secret", async () => {
                        await rotateRunnerSecret(request, serverId);
                        setShowSetup(true);
                    }),
            },
        ]);
    }

    function confirmRemoveToken() {
        Alert.alert("Remove the GitHub token?", "Job logs and live steps stop working on this machine.", [
            { text: "Cancel", style: "cancel" },
            { text: "Remove token", style: "destructive", onPress: () => saveToken("") },
        ]);
    }

    const problem = (part: "runner" | "secret" | "token") =>
        failed?.part === part ? (
            <Text variant="caption" tone="down" accessibilityLiveRegion="polite">
                {failed.text}
            </Text>
        ) : null;

    return (
        <Card style={styles.card}>
            <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: isOpen }}
                accessibilityLabel={`GitHub connection${setup && isSaved(setup) ? `, ${verified ? "connected" : "waiting for GitHub"}` : ""}`}
                onPress={() => setOpen(!isOpen)}
                style={styles.head}
            >
                <Text variant="headline" weight="medium" style={styles.grow}>
                    GitHub connection
                </Text>
                {setup && isSaved(setup) ? (
                    <View style={styles.status}>
                        {verified ? <CheckCircle size={16} color={t.upText} weight="fill" /> : <Clock size={16} color={t.warnText} weight="fill" />}
                        <Text variant="caption" weight="medium" tone={verified ? "up" : "warn"}>
                            {verified ? "Connected" : "Waiting for GitHub"}
                        </Text>
                    </View>
                ) : null}
                <Caret size={18} color={t.textSecondary} />
            </Pressable>

            {isOpen && !setup ? <Pending load={load} heights={[48, 48]} /> : null}
            {isOpen && setup ? (
                <>
                    {isSaved(setup) ? null : <Text tone="secondary">Confirm the runner name and labels. Then Statusboard shows the webhook to add in GitHub.</Text>}
                    <Field
                        label="Runner name"
                        help="The name GitHub shows for this runner."
                        value={nameValue}
                        onChangeText={(text) => {
                            setName(text);
                            setNameError(null);
                        }}
                        error={nameError}
                        autoCapitalize="none"
                        autoCorrect={false}
                    />
                    <Field label="Labels" help="Separate labels with commas." value={labelsValue} onChangeText={setLabels} autoCapitalize="none" autoCorrect={false} />
                    {problem("runner")}
                    <Button
                        variant={isSaved(setup) ? "secondary" : "primary"}
                        label="Save runner"
                        loading={busy === "runner"}
                        disabled={isSaved(setup) && name === null && labels === null}
                        onPress={save}
                    />

                    {isSaved(setup) && verified ? (
                        <Button variant="ghost" label={showSetup ? "Hide webhook setup" : "Show webhook setup"} onPress={() => setShowSetup(!showSetup)} />
                    ) : null}
                    {isSaved(setup) && (!verified || showSetup) ? (
                        <View style={styles.part}>
                            <CodeBlock title="Payload URL" code={webhookUrl(baseUrl, serverId)} />
                            {setup.webhookSecret ? (
                                <CodeBlock title="Secret" code={setup.webhookSecret} />
                            ) : (
                                <Text variant="caption" tone="warn">
                                    The stored secret cannot be read. Rotate it to get a new one.
                                </Text>
                            )}
                            <Text tone="secondary">In GitHub, open the settings of your organisation, then Webhooks.</Text>
                            <Text tone="secondary">Add a webhook with the payload URL and secret above, and the content type application/json.</Text>
                            <Text tone="secondary">Choose individual events and tick only Workflow jobs and Workflow runs.</Text>
                            <Text variant="caption" tone="secondary">
                                No access to the organisation? Add the same URL and secret as a webhook on each repo.
                            </Text>
                            {problem("secret")}
                            <Button variant="danger" label="Rotate secret" loading={busy === "secret"} onPress={confirmRotate} />
                        </View>
                    ) : null}

                    {isSaved(setup) ? (
                        <View style={[styles.part, styles.token, { borderTopColor: t.line }]}>
                            <Text variant="headline" weight="medium">
                                Logs and live steps
                            </Text>
                            {setup.hasToken && !replacing ? (
                                <>
                                    <Text tone="secondary">A GitHub token is saved.</Text>
                                    {problem("token")}
                                    <Button variant="secondary" label="Replace token" onPress={() => setReplacing(true)} />
                                    <Button variant="danger" label="Remove token" loading={busy === "token"} onPress={confirmRemoveToken} />
                                </>
                            ) : (
                                <>
                                    <Text tone="secondary">
                                        Paste a fine-grained token for the repositories that use this runner, with only Actions set to read-only. Statusboard checks it with GitHub and stores it encrypted.
                                    </Text>
                                    <Button variant="ghost" label="Create a token on GitHub" onPress={() => void Linking.openURL(NEW_TOKEN_URL).catch(() => undefined)} />
                                    <Field label="GitHub token" value={token} onChangeText={setToken} secureTextEntry autoCapitalize="none" autoCorrect={false} autoComplete="off" />
                                    {problem("token")}
                                    <Button label="Save token" loading={busy === "token"} disabled={token.trim() === ""} onPress={() => saveToken(token.trim())} />
                                    {replacing ? (
                                        <Button
                                            variant="ghost"
                                            label="Keep the saved token"
                                            onPress={() => {
                                                setToken("");
                                                setFailed(null);
                                                setReplacing(false);
                                            }}
                                        />
                                    ) : null}
                                </>
                            )}
                            {unreadable.length > 0 ? (
                                <Text variant="caption" tone="warn">
                                    This token cannot read: {unreadable.join(", ")}
                                </Text>
                            ) : null}
                        </View>
                    ) : null}
                </>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.md },
    head: { flexDirection: "row", alignItems: "center", alignContent: "center", flexWrap: "wrap", gap: space.sm, minHeight: 44 },
    grow: { flex: 1 },
    status: { flexDirection: "row", alignItems: "center", gap: space.xs },
    part: { gap: space.md },
    token: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md },
});
