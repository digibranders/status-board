import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { ListBullets } from "phosphor-react-native";
import { formatBytes, formatCores, formatPct } from "@/core/servers/format";
import type { ServerWorkload } from "@/core/servers/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

type SortKey = "cpu" | "mem" | "name" | "state";

export function WorkloadList({
    workloads,
    loading = false,
    error = "",
    onRetire,
    onRetry,
}: {
    workloads: ServerWorkload[];
    loading?: boolean;
    error?: string;
    onRetire?: (key: string) => void;
    onRetry?: () => void;
}) {
    const { t } = useTheme();
    const [sortKey, setSortKey] = useState<SortKey>("cpu");

    if (loading) {
        return (
            <View style={styles.skeletons}>
                <Skeleton height={64} />
                <Skeleton height={64} />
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

    if (workloads.length === 0) {
        return (
            <EmptyState
                icon={ListBullets}
                title="No workloads matched yet"
                description="Workloads that match this project's rules appear here after the next report."
            />
        );
    }

    const sorted = workloads.slice().sort((a, b) => {
        if (sortKey === "cpu" || sortKey === "mem") {
            const va = Number.isFinite(a[sortKey]) ? (a[sortKey] as number) : -1;
            const vb = Number.isFinite(b[sortKey]) ? (b[sortKey] as number) : -1;
            if (vb !== va) {
                return vb - va;
            }
            return a.name.localeCompare(b.name);
        }
        return String(a[sortKey] ?? "").localeCompare(String(b[sortKey] ?? "")) || a.name.localeCompare(b.name);
    });

    function confirmRetire(row: ServerWorkload) {
        Alert.alert(
            "Stop requiring this workload?",
            `${row.name}\n\nRetiring stops it from turning the project red when it stops.`,
            [
                { text: "Cancel", style: "cancel" },
                { text: "Retire", style: "destructive", onPress: () => onRetire?.(row.key) },
            ]
        );
    }

    const sorts: { key: SortKey; label: string }[] = [
        { key: "cpu", label: "CPU" },
        { key: "mem", label: "Memory" },
        { key: "name", label: "Name" },
        { key: "state", label: "State" },
    ];

    return (
        <View style={styles.wrap}>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.sorts}>
                {sorts.map((s) => {
                    const active = sortKey === s.key;
                    return (
                        <Pressable
                            key={s.key}
                            accessibilityRole="button"
                            accessibilityState={{ selected: active }}
                            onPress={() => setSortKey(s.key)}
                            style={[styles.sortChip, { borderColor: active ? t.primaryFill : t.line, backgroundColor: active ? t.primaryFill : "transparent" }]}
                        >
                            <Text variant="caption" weight={active ? "medium" : "regular"} tone={active ? "onPrimary" : "secondary"}>
                                Sort: {s.label}
                            </Text>
                        </Pressable>
                    );
                })}
            </ScrollView>

            <View style={styles.list}>
                {sorted.map((row) => {
                    const stateTone = row.state === "running" ? "up" : row.state === "failed" ? "down" : "secondary";
                    return (
                        <Card key={row.key} style={styles.row}>
                            <View style={styles.rowTop}>
                                <Text variant="headline" weight="medium" numberOfLines={1} style={styles.name}>
                                    {row.name}
                                </Text>
                                <Text variant="caption" weight="medium" tone={stateTone}>
                                    {row.state === "running" ? "Running" : row.state === "failed" ? "Failed" : row.state === "stopped" ? "Stopped" : "Unknown"}
                                </Text>
                            </View>
                            <View style={styles.meta}>
                                <View style={[styles.kindBadge, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                                    <Text variant="micro" mono tone="secondary">
                                        {row.kind}
                                    </Text>
                                </View>
                                {row.user ? (
                                    <Text variant="caption" mono tone="tertiary">
                                        {row.user}
                                    </Text>
                                ) : null}
                            </View>
                            <View style={styles.metrics}>
                                <View style={styles.metric}>
                                    <Text variant="micro" tone="tertiary">
                                        CPU
                                    </Text>
                                    <Text variant="caption" mono>
                                        {formatCores(row.cpu)} ({formatPct(row.cpuServerPct)})
                                    </Text>
                                </View>
                                <View style={styles.metric}>
                                    <Text variant="micro" tone="tertiary">
                                        Memory
                                    </Text>
                                    <Text variant="caption" mono>
                                        {formatBytes(row.mem)} ({formatPct(row.memServerPct)})
                                    </Text>
                                </View>
                            </View>
                            <View style={styles.footer}>
                                {row.required ? onRetire && (
                                    <Button variant="ghost" label="Stop requiring this" onPress={() => confirmRetire(row)} />
                                ) : (
                                    <Text variant="caption" tone="tertiary">
                                        Not required
                                    </Text>
                                )}
                            </View>
                        </Card>
                    );
                })}
            </View>
        </View>
    );
}

const styles = StyleSheet.create({
    skeletons: { gap: space.sm },
    error: { gap: space.sm },
    wrap: { gap: space.sm },
    sorts: { gap: space.xs },
    sortChip: { minHeight: 30, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
    list: { gap: space.sm },
    row: { gap: space.xs },
    rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
    name: { flex: 1, minWidth: 0 },
    meta: { flexDirection: "row", alignItems: "center", gap: space.sm },
    kindBadge: { paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    metrics: { flexDirection: "row", gap: space.md, marginTop: 2 },
    metric: { flex: 1, gap: 1 },
    footer: { marginTop: 2, alignItems: "flex-start" },
});
