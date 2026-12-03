import { useRouter } from "expo-router";
import { memo } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { downSince, latestState, type MonitorState } from "@/core/store/monitorState";
import { formatDuration, formatUptime, parseServerTime } from "@/ui/format";
import { SparkBars } from "@/ui/SparkBars";
import { StatusDot, healthLabel } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

function address(monitor: MonitorState["monitors"][number]): string {
    if (monitor.url && monitor.url !== "https://") {
        return monitor.url.replace(/^https?:\/\//, "").replace(/\/$/, "");
    }
    if (monitor.hostname) {
        return monitor.port ? `${monitor.hostname}:${monitor.port}` : monitor.hostname;
    }
    return monitor.type === "push" ? "Heartbeat" : "";
}

export const MonitorRow = memo(function MonitorRow({ state, id, uptime, now }: { state: MonitorState; id: number; uptime: number | undefined; now: number }) {
    const router = useRouter();
    const { t } = useTheme();
    const monitor = state.monitors[id];
    if (!monitor) {
        return null;
    }

    const health = latestState(state, id);
    const beats = state.beats[id] ?? [];
    const since = health === "down" ? parseServerTime(downSince(beats)) : null;
    const secondary =
        health === "down"
            ? `Down ${since ? formatDuration((now - since) / 1000) : ""}${beats[beats.length - 1]?.msg ? `, ${beats[beats.length - 1]?.msg}` : ""}`.trim()
            : health === "paused"
              ? "Paused"
              : address(monitor);

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${monitor.name}, ${healthLabel(health)}${uptime === undefined ? "" : `, ${formatUptime(uptime)} uptime`}`}
            onPress={() => router.push({ pathname: "/monitor/[id]", params: { id: String(id) } })}
            style={[styles.row, { borderBottomColor: t.line, backgroundColor: health === "down" ? t.downTint : "transparent" }]}
        >
            <StatusDot state={health} />
            <View style={styles.text}>
                <Text variant="headline" weight="medium" numberOfLines={1} tone={health === "paused" ? "secondary" : "primary"}>
                    {monitor.name}
                </Text>
                <Text variant="caption" tone={health === "down" ? "down" : "tertiary"} mono={health !== "down" && health !== "paused"} numberOfLines={1} ellipsizeMode="middle">
                    {secondary}
                </Text>
            </View>
            {health !== "paused" ? (
                <View style={styles.right}>
                    <Text variant="caption" mono>
                        {formatUptime(uptime)}
                    </Text>
                    <SparkBars beats={beats} />
                </View>
            ) : null}
        </Pressable>
    );
});

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 64, paddingVertical: space.md, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    text: { flex: 1, minWidth: 0, gap: 2 },
    right: { alignItems: "flex-end", gap: 4, flexShrink: 0 },
});
