import { useLocalSearchParams, useRouter } from "expo-router";
import { CheckCircle, Warning } from "phosphor-react-native";
import { useEffect, useRef, useState } from "react";
import { Share, StyleSheet, Switch, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { addServer, getServer } from "@/core/servers/api";
import { installCommand, unixAgo } from "@/core/servers/format";
import { CodeBlock } from "@/features/errors/CodeBlock";
import { GithubConnection } from "@/features/runners/GithubConnection";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

/** Adds a server, or with `runner` a machine that runs GitHub Actions jobs. */
export default function NewServerScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow();
    const session = useApp((s) => s.session);
    const request = useApp((s) => s.request);
    const serversVersion = useApp((s) => s.serversVersion);
    const lastChangedServerId = useApp((s) => s.lastChangedServerId);

    const isRunner = useLocalSearchParams<{ runner?: string }>().runner === "1";
    const kind = isRunner ? "runner" : "server";

    const [name, setName] = useState("");
    const [nameError, setNameError] = useState<string | null>(null);
    const [saving, setSaving] = useState(false);
    const [created, setCreated] = useState<{ id: number; name: string } | null>(null);
    const [token, setToken] = useState("");
    const [docker, setDocker] = useState(false);
    const [reportedAt, setReportedAt] = useState<number | null>(null);
    const checking = useRef(false);

    useEffect(() => {
        if (!created || reportedAt !== null || checking.current) {
            return undefined;
        }
        if (lastChangedServerId == null || String(lastChangedServerId) !== String(created.id)) {
            return undefined;
        }
        let active = true;
        checking.current = true;
        void getServer(request, created.id)
            .then((srv) => {
                if (active && srv.lastSeen != null && srv.status !== "unknown") {
                    setReportedAt(srv.lastSeen);
                }
            })
            .catch(() => undefined)
            .finally(() => {
                checking.current = false;
            });
        return () => {
            active = false;
        };
    }, [serversVersion, lastChangedServerId, created, reportedAt, request]);

    async function create() {
        const trimmed = name.trim();
        if (!trimmed) {
            setNameError(`Enter a ${kind} name.`);
            return;
        }
        if (trimmed.length > 100) {
            setNameError("Use 100 characters or fewer.");
            return;
        }
        setNameError(null);
        setSaving(true);
        try {
            const res = await addServer(request, trimmed, isRunner);
            setCreated(res.server);
            setToken(res.token);
        } catch (e) {
            setNameError(messageOf(e));
        } finally {
            setSaving(false);
        }
    }

    const command = installCommand({
        baseUrl: session?.serverUrl ?? "",
        token,
        docker,
    });

    return (
        <Screen scroll edges={["top", "bottom"]}>
            <Header title={created ? created.name : `Add ${kind}`} close />

            {!created ? (
                <View style={styles.form}>
                    <Text tone="secondary">Give the {kind} a name, then run one command on it to connect its agent.</Text>
                    <Field
                        label={isRunner ? "Runner machine name" : "Server name"}
                        placeholder={isRunner ? "For example build-laptop" : "For example prod-web-1"}
                        value={name}
                        onChangeText={(text) => {
                            setName(text);
                            setNameError(null);
                        }}
                        error={nameError}
                        autoCapitalize="none"
                        autoCorrect={false}
                        maxLength={100}
                    />
                    <Button label={`Create ${kind}`} loading={saving} onPress={() => void create()} />
                </View>
            ) : (
                <View style={styles.install}>
                    <Card style={styles.statusCard}>
                        {reportedAt !== null ? (
                            <CheckCircle size={20} color={t.upText} weight="fill" />
                        ) : (
                            <View style={[styles.pulseDot, { backgroundColor: t.warn }]} />
                        )}
                        <View style={styles.statusText}>
                            <Text weight="medium" tone={reportedAt !== null ? "up" : "primary"}>
                                {reportedAt !== null ? `First report received ${unixAgo(reportedAt, now)}.` : "Waiting for the first report"}
                            </Text>
                            {reportedAt === null ? (
                                <Text variant="caption" tone="tertiary">
                                    You can leave this screen before the first report.
                                </Text>
                            ) : null}
                        </View>
                        {reportedAt !== null ? (
                            <Button
                                label={isRunner ? "Open runner machine" : "Open server"}
                                onPress={() => router.replace({ pathname: "/server/[id]", params: { id: String(created.id) } })}
                            />
                        ) : null}
                    </Card>

                    <CodeBlock title="Agent token (shown once)" code={token} />
                    <View style={styles.warnRow}>
                        <Warning size={16} color={t.warnText} weight="fill" />
                        <Text variant="caption" tone="warn" style={styles.warnText}>
                            This token is shown once. If you lose it, rotate it from the server settings.
                        </Text>
                    </View>

                    <Card style={styles.switchCard}>
                        <View style={styles.switchRow}>
                            <Text weight="medium" style={styles.switchLabel}>
                                This server runs Docker
                            </Text>
                            <Switch value={docker} onValueChange={setDocker} trackColor={{ false: t.line, true: t.accent }} />
                        </View>
                        {docker ? (
                            <Text variant="caption" tone="warn">
                                Docker access lets the agent see container names and labels. The Docker socket gives root level access to the machine, so only turn this on if you accept that.
                            </Text>
                        ) : null}
                    </Card>

                    <CodeBlock title="Install command (run as sudo)" code={command} />
                    <Button variant="secondary" label="Share install command" onPress={() => void Share.share({ message: command }).catch(() => undefined)} />
                    {isRunner && reportedAt !== null ? <GithubConnection serverId={created.id} /> : null}
                    <Button
                        variant="ghost"
                        label={isRunner ? "Open runner machine" : "Open server page"}
                        onPress={() => router.replace({ pathname: "/server/[id]", params: { id: String(created.id) } })}
                    />
                </View>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    form: { gap: space.lg, marginTop: space.sm },
    install: { gap: space.md, marginTop: space.sm },
    statusCard: { flexDirection: "row", alignItems: "center", gap: space.md, flexWrap: "wrap" },
    pulseDot: { width: 10, height: 10, borderRadius: 5 },
    statusText: { flex: 1, minWidth: 160, gap: 2 },
    warnRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
    warnText: { flex: 1 },
    switchCard: { gap: space.sm },
    switchRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    switchLabel: { flex: 1 },
});
