import { CaretRight, Warning } from "phosphor-react-native";
import { Alert, Image, Linking, Pressable, StyleSheet, View } from "react-native";
import { aboutFacts, aboutState, runningFor, SUPPORT_EMAIL } from "@/core/about/about";
import { useApp, usePermissions } from "@/core/app/useApp";
import { updateAvailable } from "@/core/update/update";
import { installedVersion, useUpdate } from "@/core/update/updateStore";
import { Pulse } from "@/features/about/Pulse";
import { Card } from "@/ui/Card";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { StatTile } from "@/ui/StatTile";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

const APP_ICON = require("@/assets/images/icon.png");

function writeToSupport() {
    Linking.openURL(`mailto:${SUPPORT_EMAIL}`).catch(() => Alert.alert("No mail app found", `Write to ${SUPPORT_EMAIL} from any mail account.`));
}

/** What is running: this app, the server behind it, and who to write to. */
export default function AboutScreen() {
    const { t } = useTheme();
    const { seesAll } = usePermissions();
    const now = useNow();
    const info = useApp((s) => s.serverInfo);
    const host = useApp((s) => (s.session?.serverUrl ?? "").replace(/^https?:\/\//, ""));
    const connection = useApp((s) => s.connectionState);
    const monitors = useApp((s) => Object.keys(s.monitorState.monitors).length);
    const statusPages = useApp((s) => s.statusPages.length);
    const release = useUpdate((s) => s.info);

    const installed = installedVersion();
    const state = aboutState({ connection, host, newVersion: updateAvailable(installed, release)?.version ?? null });
    // Without a connection nobody knows whether the server still runs, so its clock must not go on
    const running = connection === "live" ? info : null;
    // The server sends its lists together with its info, so before that a count of zero would only mean "not here yet"
    const count = (value: number) => (info === null ? "-" : String(value));

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content}>
            <Header title="About" />

            <View style={styles.intro}>
                <Image source={APP_ICON} style={[styles.icon, { borderColor: t.line }]} accessibilityIgnoresInvertColors accessible={false} />
                <View style={styles.grow}>
                    <Text variant="title" weight="medium" accessibilityRole="header">
                        Statusboard
                    </Text>
                    <Text tone="secondary">Uptime, servers, errors and runners in one place.</Text>
                </View>
            </View>

            <View>
                <Pulse />
                <View style={styles.state}>
                    {state.tone === "up" ? <StatusDot state="up" /> : <Warning size={16} color={t.warnText} weight="fill" />}
                    <Text tone={state.tone === "up" ? "secondary" : "warn"} style={styles.grow}>
                        {state.text}
                    </Text>
                </View>
            </View>

            <View style={styles.tiles}>
                <View style={styles.row}>
                    <StatTile
                        label="Server running for"
                        value={runningFor(running, now)}
                        hint={running?.startedAt == null ? undefined : `Since ${new Date(running.startedAt * 1000).toLocaleString(undefined, { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" })}`}
                    />
                </View>
                <View style={styles.row}>
                    <StatTile label="Monitors" value={count(monitors)} />
                    {seesAll ? <StatTile label="Status pages" value={count(statusPages)} /> : null}
                </View>
            </View>

            <View style={styles.section}>
                <Text variant="caption" tone="secondary" accessibilityRole="header">
                    This install
                </Text>
                <Card style={styles.rows}>
                    {aboutFacts(info, installed).map((fact, index) => (
                        <View key={fact.label} accessible accessibilityLabel={`${fact.label}: ${fact.value === "-" ? "not known" : fact.value}`} style={[styles.fact, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}>
                            <Text tone="secondary">{fact.label}</Text>
                            <Text mono style={styles.value}>
                                {fact.value}
                            </Text>
                        </View>
                    ))}
                </Card>
            </View>

            <View style={styles.section}>
                <Text variant="caption" tone="secondary" accessibilityRole="header">
                    Support
                </Text>
                <Card style={styles.rows}>
                    <Pressable accessibilityRole="link" accessibilityLabel={`Write to ${SUPPORT_EMAIL}`} onPress={writeToSupport} style={styles.fact}>
                        <Text style={styles.grow}>{SUPPORT_EMAIL}</Text>
                        <CaretRight size={18} color={t.textTertiary} />
                    </Pressable>
                </Card>
            </View>

            <Text variant="caption" tone="tertiary" style={styles.madeBy}>
                Made by Fynix Digital
            </Text>
        </Screen>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.xl, paddingBottom: space.xxl },
    intro: { flexDirection: "row", alignItems: "center", gap: space.lg },
    icon: { width: 56, height: 56, borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth },
    grow: { flex: 1 },
    state: { flexDirection: "row", alignItems: "center", gap: space.sm, marginTop: space.sm },
    tiles: { gap: space.md },
    row: { flexDirection: "row", gap: space.md },
    section: { gap: space.sm },
    rows: { paddingVertical: 0 },
    fact: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.lg, minHeight: 48, paddingVertical: space.sm },
    value: { flexShrink: 1, textAlign: "right" },
    madeBy: { textAlign: "center" },
});
