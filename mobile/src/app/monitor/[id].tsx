import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { monitorDetails } from "@/core/monitors/details";
import { isEditableType } from "@/core/monitors/edit";
import { MonitorExtras } from "@/features/monitors/MonitorExtras";
import { ResponseChart } from "@/features/monitors/ResponseChart";
import { RecentErrors } from "@/features/errors/RecentErrors";
import { downSince, latestState } from "@/core/store/monitorState";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatDuration, formatUptime, parseServerTime, timeAgo } from "@/ui/format";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { StatusDot, healthLabel } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

export default function MonitorDetailScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const monitorId = Number(id);
    const router = useRouter();
    const monitorState = useApp((s) => s.monitorState);
    const uptime = useApp((s) => s.uptime24[monitorId]);
    const info = useApp((s) => s.monitorInfo[monitorId]);
    const channels = useApp((s) => s.channels);
    const request = useApp((s) => s.request);
    const now = useNow();
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const { canEdit } = usePermissions();

    const monitor = monitorState.monitors[monitorId];
    const beats = useMemo(() => monitorState.beats[monitorId] ?? [], [monitorState, monitorId]);
    const health = latestState(monitorState, monitorId);
    const last = beats[beats.length - 1];

    // The monitor can disappear while the screen is open, for example when it is deleted on another device
    useEffect(() => {
        if (!monitor && router.canGoBack()) {
            router.back();
        }
    }, [monitor, router]);

    if (!monitor) {
        return null;
    }

    const since = health === "down" ? parseServerTime(downSince(beats)) : null;

    async function run(event: string, ...args: unknown[]) {
        setError(null);
        setBusy(true);
        try {
            await request(event, ...args);
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    function confirmDelete() {
        Alert.alert("Delete this monitor?", "Its history is deleted too. This cannot be undone.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    void request("deleteMonitor", monitorId)
                        .then(() => router.back())
                        .catch((e: unknown) => setError(messageOf(e)));
                },
            },
        ]);
    }

    return (
        <Screen scroll edges={["top", "bottom"]}>
            <Header title={monitor.name} />

            <Card tint={health === "down" ? "down" : undefined}>
                <View style={styles.state}>
                    <StatusDot state={health} />
                    <Text variant="title" weight="medium" tone={health === "down" ? "down" : "primary"}>
                        {health === "down" && since ? `Down for ${formatDuration((now - since) / 1000)}` : healthLabel(health)}
                    </Text>
                </View>
                {last?.msg ? (
                    <Text variant="caption" tone="secondary" mono style={styles.cause} numberOfLines={3}>
                        {last.msg}
                    </Text>
                ) : null}
            </Card>

            <View style={styles.tiles}>
                <Tile label="Uptime 24 h" value={formatUptime(uptime)} />
                <Tile label="30 days" value={formatUptime(info?.uptime30d)} />
                <Tile label="1 year" value={formatUptime(info?.uptime1y)} />
            </View>
            <View style={styles.tiles}>
                <Tile label="Response" value={last?.ping != null ? `${Math.round(last.ping)} ms` : "-"} />
                <Tile label="Every" value={formatDuration(monitor.interval)} />
            </View>

            <ResponseChart monitorId={monitorId} />

            <Card style={styles.details}>
                <Text variant="caption" tone="secondary">
                    Details
                </Text>
                {monitorDetails(monitor, channels, info).map((row) => (
                    <View key={row.label} style={styles.detailRow}>
                        <Text variant="caption" tone="secondary">
                            {row.label}
                        </Text>
                        <Text mono numberOfLines={2} selectable>
                            {row.value}
                        </Text>
                    </View>
                ))}
            </Card>

            <MonitorExtras monitorId={monitorId} lastBeat={monitor.type === "push" ? last?.time : undefined} />

            <RecentErrors monitorId={monitorId} />

            <Text variant="caption" tone="secondary" style={styles.section}>
                Recent checks
            </Text>
            {beats.length === 0 ? (
                <Text tone="tertiary">No checks yet.</Text>
            ) : (
                beats
                    .slice(-12)
                    .reverse()
                    .map((beat) => (
                        <View key={beat.time} style={styles.beat}>
                            <Text variant="caption" mono tone="tertiary" style={styles.beatTime}>
                                {timeAgo(beat.time)}
                            </Text>
                            <Text variant="caption" tone={beat.status === 1 ? "up" : beat.status === 0 ? "down" : "warn"} numberOfLines={1} style={styles.beatMsg}>
                                {beat.msg || (beat.status === 1 ? "OK" : "No message")}
                            </Text>
                        </View>
                    ))
            )}

            {error ? (
                <Text tone="down" style={styles.section}>
                    {error}
                </Text>
            ) : null}

            {canEdit ? (
                <View style={styles.actions}>
                    <Button
                        variant="secondary"
                        label={monitor.active ? "Pause" : "Resume"}
                        loading={busy}
                        onPress={() => void run(monitor.active ? "pauseMonitor" : "resumeMonitor", monitorId)}
                    />
                    {isEditableType(monitor.type) ? (
                        <Button variant="secondary" label="Edit" onPress={() => router.push({ pathname: "/monitor/edit", params: { id: String(monitorId) } })} />
                    ) : null}
                    <Button variant="danger" label="Delete monitor" onPress={confirmDelete} />
                </View>
            ) : null}
        </Screen>
    );
}

function Tile({ label, value }: { label: string; value: string }) {
    return (
        <Card style={styles.tile}>
            <Text variant="micro" tone="tertiary" numberOfLines={1}>
                {label}
            </Text>
            <Text variant="headline" weight="medium" mono numberOfLines={1}>
                {value}
            </Text>
        </Card>
    );
}

const styles = StyleSheet.create({
    state: { flexDirection: "row", alignItems: "center", gap: space.md },
    cause: { marginTop: space.sm },
    tiles: { flexDirection: "row", gap: space.sm, marginTop: space.md },
    tile: { flex: 1, padding: space.md, gap: 2 },
    details: { marginTop: space.md, gap: space.sm },
    detailRow: { gap: 2 },
    section: { marginTop: space.xl, marginBottom: space.sm },
    beat: { flexDirection: "row", gap: space.md, paddingVertical: space.xs + 2 },
    beatTime: { width: 72 },
    beatMsg: { flex: 1 },
    actions: { gap: space.sm, marginTop: space.xl },
});
