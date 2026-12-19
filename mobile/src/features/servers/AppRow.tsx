import { ArrowSquareOut, ArrowCounterClockwise, WarningCircle } from "phosphor-react-native";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import { formatBytes, formatCores, pctBarWidth, safeHttpsUrl, serverTone, statusLabel } from "@/core/servers/format";
import type { ServerAppSummary } from "@/core/servers/types";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { ShareLine } from "./ShareLine";
import { Sparkline } from "./Sparkline";

export function AppRow({
    app,
    compact = false,
    selectable = false,
    selected = false,
    onSelect,
    onEdit,
}: {
    app: ServerAppSummary;
    compact?: boolean;
    selectable?: boolean;
    selected?: boolean;
    onSelect?: (appId: number) => void;
    onEdit?: (app: ServerAppSummary) => void;
}) {
    const { t } = useTheme();
    const safeUrl = safeHttpsUrl(app.url);
    const dotColor =
        app.status === "up" ? t.up : app.status === "down" ? t.down : app.status === "degraded" || app.status === "maintenance" ? t.warn : t.paused;
    const tone = serverTone(app.cpuServerPct);
    const barColor = tone === "down" ? t.down : tone === "warn" ? t.warn : t.accent;

    return (
        <View
            style={[
                styles.wrap,
                {
                    borderColor: selected ? t.accent : t.line,
                    backgroundColor: selected ? `${t.accent}14` : compact ? t.surfaceHigh : t.surface,
                },
            ]}
        >
            <Pressable
                accessibilityRole={selectable || onEdit ? "button" : undefined}
                accessibilityState={selectable ? { selected } : undefined}
                onPress={() => {
                    if (selectable && onSelect) {
                        onSelect(app.id);
                    } else if (onEdit) {
                        onEdit(app);
                    }
                }}
                onLongPress={onEdit ? () => onEdit(app) : undefined}
                style={styles.main}
            >
                <View style={styles.top}>
                    <View style={[styles.dot, { backgroundColor: dotColor }]} />
                    <Text variant={compact ? "caption" : "headline"} weight="medium" numberOfLines={1} style={styles.name}>
                        {app.name}
                    </Text>
                    {app.instanceCount > 1 ? (
                        <View style={[styles.badge, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                            <Text variant="micro" mono tone="secondary">
                                x{app.instanceCount}
                            </Text>
                        </View>
                    ) : null}
                    {!compact ? (
                        <Text variant="micro" tone={app.status === "down" ? "down" : app.status === "degraded" ? "warn" : "tertiary"}>
                            {statusLabel(app.status)}
                        </Text>
                    ) : null}
                </View>

                {!compact && app.reason && app.status !== "up" ? (
                    <Text variant="caption" tone="down" numberOfLines={2}>
                        {app.reason}
                    </Text>
                ) : null}

                <View style={styles.metrics}>
                    <View style={styles.metric}>
                        <Text variant="micro" tone="tertiary">
                            CPU
                        </Text>
                        <ShareLine value={formatCores(app.cpu)} serverPct={app.cpuServerPct} usedPct={compact ? null : app.cpuUsedPct} />
                    </View>
                    <View style={styles.metric}>
                        <Text variant="micro" tone="tertiary">
                            Memory
                        </Text>
                        <ShareLine value={formatBytes(app.mem)} serverPct={app.memServerPct} usedPct={compact ? null : app.memUsedPct} />
                    </View>
                </View>

                {!compact && app.spark.length > 0 ? <Sparkline points={app.spark} height={24} tone={tone === "ok" ? "neutral" : tone} /> : null}

                {!compact ? (
                    <View style={[styles.track, { backgroundColor: t.line }]}>
                        <View style={[styles.fill, { width: `${pctBarWidth(app.cpuServerPct)}%`, backgroundColor: barColor }]} />
                    </View>
                ) : null}

                {app.restarts24h > 0 || app.oom24h > 0 ? (
                    <View style={styles.badges}>
                        {app.restarts24h > 0 ? (
                            <View style={[styles.eventBadge, { backgroundColor: t.warnTint }]}>
                                <ArrowCounterClockwise size={11} color={t.warnText} />
                                <Text variant="micro" mono tone="warn">
                                    {app.restarts24h} restarts
                                </Text>
                            </View>
                        ) : null}
                        {app.oom24h > 0 ? (
                            <View style={[styles.eventBadge, { backgroundColor: t.downTint }]}>
                                <WarningCircle size={11} color={t.downText} weight="fill" />
                                <Text variant="micro" mono tone="down">
                                    {app.oom24h} OOM
                                </Text>
                            </View>
                        ) : null}
                    </View>
                ) : null}
            </Pressable>

            {safeUrl ? (
                <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Open ${app.name}`}
                    onPress={() => void Linking.openURL(safeUrl).catch(() => undefined)}
                    style={[styles.extBtn, { borderLeftColor: t.line }]}
                >
                    <ArrowSquareOut size={18} color={t.accent} />
                </Pressable>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: {
        flexDirection: "row",
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        overflow: "hidden",
    },
    main: { flex: 1, minWidth: 0, padding: space.md, gap: space.xs },
    top: { flexDirection: "row", alignItems: "center", gap: space.xs },
    dot: { width: 7, height: 7, borderRadius: 3.5, flexShrink: 0 },
    name: { flex: 1, minWidth: 0 },
    badge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    metrics: { flexDirection: "row", gap: space.md },
    metric: { flex: 1, minWidth: 0, gap: 1 },
    track: { height: 3, borderRadius: radius.pill, overflow: "hidden" },
    fill: { height: "100%", borderRadius: radius.pill },
    badges: { flexDirection: "row", flexWrap: "wrap", gap: space.xs, marginTop: 2 },
    eventBadge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill },
    extBtn: { width: 44, alignItems: "center", justifyContent: "center", borderLeftWidth: StyleSheet.hairlineWidth },
});
