import { ArrowCircleDown, ArrowCircleUp, ArrowCounterClockwise, ArrowsLeftRight, Clock, Info, Warning } from "phosphor-react-native";
import { StyleSheet, View } from "react-native";
import { groupEventsByDay } from "@/core/servers/format";
import type { ServerEvent } from "@/core/servers/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { formatClock } from "@/ui/format";
import { radius, space } from "@/ui/tokens";

const KIND_META = {
    restart: { label: "Restarted", tone: "warn" as const, Icon: ArrowCounterClockwise },
    oom: { label: "Out of memory kill", tone: "down" as const, Icon: Warning },
    status: { label: "Status changed", tone: "secondary" as const, Icon: ArrowsLeftRight },
    agent_up: { label: "Agent back", tone: "up" as const, Icon: ArrowCircleUp },
    agent_down: { label: "Agent silent", tone: "down" as const, Icon: ArrowCircleDown },
};

export function EventTimeline({
    events,
    appNames,
    loading = false,
    error = "",
    onRetry,
}: {
    events: ServerEvent[];
    appNames?: Record<number, string>;
    loading?: boolean;
    error?: string;
    onRetry?: () => void;
}) {
    const { t } = useTheme();
    const groups = groupEventsByDay(events);

    if (loading) {
        return (
            <View style={styles.skeletons}>
                <Skeleton height={44} />
                <Skeleton height={44} />
            </View>
        );
    }

    if (error) {
        return (
            <Card style={styles.error}>
                <Text variant="caption" tone="down">
                    {error}
                </Text>
                {onRetry ? <Button variant="secondary" label="Try again" onPress={onRetry} /> : null}
            </Card>
        );
    }

    if (groups.length === 0) {
        return <EmptyState icon={Clock} title="No events in the last 30 days" description="Restart, out-of-memory kill and status changes appear here." />;
    }

    return (
        <View style={styles.groups}>
            {groups.map((group) => (
                <View key={group.label} style={styles.group}>
                    <Text variant="caption" weight="medium" tone="secondary">
                        {group.label}
                    </Text>
                    <Card style={styles.list}>
                        {group.events.map((event) => {
                            const meta = KIND_META[event.kind as keyof typeof KIND_META] ?? {
                                label: event.kind,
                                tone: "secondary" as const,
                                Icon: Info,
                            };
                            const color =
                                meta.tone === "up"
                                    ? t.upText
                                    : meta.tone === "down"
                                      ? t.downText
                                      : meta.tone === "warn"
                                        ? t.warnText
                                        : t.textSecondary;
                            const appName = event.appId !== null && appNames ? appNames[event.appId] : undefined;
                            const ms = Math.abs(event.ts) < 1e12 ? event.ts * 1000 : event.ts;

                            return (
                                <View key={event.id} style={[styles.row, { borderBottomColor: t.line }]}>
                                    <View style={styles.rowTop}>
                                        <View style={styles.kind}>
                                            <meta.Icon size={14} color={color} />
                                            <Text variant="caption" weight="medium" tone={meta.tone}>
                                                {meta.label}
                                            </Text>
                                        </View>
                                        <Text variant="micro" mono tone="tertiary">
                                            {formatClock(ms)}
                                        </Text>
                                    </View>
                                    {appName || event.detail ? (
                                        <View style={styles.detailRow}>
                                            {appName ? (
                                                <View style={[styles.appBadge, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                                                    <Text variant="micro" weight="medium">
                                                        {appName}
                                                    </Text>
                                                </View>
                                            ) : null}
                                            {event.detail ? (
                                                <Text variant="caption" tone="secondary" style={styles.detail}>
                                                    {event.detail}
                                                </Text>
                                            ) : null}
                                        </View>
                                    ) : null}
                                </View>
                            );
                        })}
                    </Card>
                </View>
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    skeletons: { gap: space.sm },
    error: { gap: space.sm },
    groups: { gap: space.md },
    group: { gap: space.xs },
    list: { paddingVertical: 0 },
    row: { paddingVertical: space.md, gap: 4, borderBottomWidth: StyleSheet.hairlineWidth },
    rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
    kind: { flexDirection: "row", alignItems: "center", gap: 6 },
    detailRow: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.xs },
    appBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    detail: { flex: 1, minWidth: 120 },
});
