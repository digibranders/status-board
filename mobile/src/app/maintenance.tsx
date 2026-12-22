import { useFocusEffect } from "expo-router";
import { Clock, Pause, PencilSimple, Play, Plus, Trash, Wrench } from "phosphor-react-native";
import { useCallback, useMemo, useState } from "react";
import { Alert, FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import {
    deleteMaintenance,
    fetchMaintenanceMonitorIds,
    pauseMaintenance,
    refreshMaintenanceList,
    resumeMaintenance,
} from "@/core/maintenance/api";
import type { MaintenanceStatus, MaintenanceSummary } from "@/core/maintenance/types";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { MaintenanceFormModal } from "@/features/maintenance/MaintenanceFormModal";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

type Filter = "all" | "active" | "scheduled" | "paused";

const FILTERS: { value: Filter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "active", label: "Active" },
    { value: "scheduled", label: "Scheduled" },
    { value: "paused", label: "Paused / Ended" },
];

const STRATEGY_LABEL: Record<string, string> = {
    manual: "Always active (manual)",
    single: "Single window",
    "recurring-interval": "Recurring interval",
    "recurring-weekday": "Weekly recurring",
    "recurring-day-of-month": "Monthly recurring",
    cron: "Cron schedule",
};

function statusLabel(status: MaintenanceStatus): string {
    switch (status) {
        case "under-maintenance":
            return "Active now";
        case "scheduled":
            return "Scheduled";
        case "inactive":
            return "Paused";
        case "ended":
            return "Ended";
        default:
            return "Unknown";
    }
}

function formatScheduleDetail(item: MaintenanceSummary): string {
    if (item.strategy === "cron" && item.cron) {
        return `${item.cron} · ${item.durationMinutes} min`;
    }
    const slot = item.timeslotList?.[0];
    if (slot) {
        return `${slot.startDate} → ${slot.endDate}`;
    }
    if (Array.isArray(item.dateRange) && item.dateRange[0] && item.dateRange[1]) {
        return `${item.dateRange[0]} → ${item.dateRange[1]}`;
    }
    return item.timezone || "Server timezone";
}

export default function MaintenanceScreen() {
    const { t } = useTheme();
    const request = useApp((s) => s.request);
    const maintenances = useApp((s) => s.maintenances);

    const [filter, setFilter] = useState<Filter>("all");
    const [refreshing, setRefreshing] = useState(false);
    const [busyId, setBusyId] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [modalOpen, setModalOpen] = useState(false);
    const [editing, setEditing] = useState<MaintenanceSummary | null>(null);
    const [editingMonitors, setEditingMonitors] = useState<number[]>([]);

    const load = useCallback(async () => {
        try {
            await refreshMaintenanceList(request);
            setError(null);
        } catch (e) {
            setError(messageOf(e));
        }
    }, [request]);

    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    const counts = useMemo(() => {
        const activeNow = maintenances.filter((m) => m.status === "under-maintenance").length;
        const scheduled = maintenances.filter((m) => m.status === "scheduled").length;
        return { total: maintenances.length, activeNow, scheduled };
    }, [maintenances]);

    const visible = useMemo(() => {
        return maintenances.filter((item) => {
            if (filter === "active") {
                return item.status === "under-maintenance";
            }
            if (filter === "scheduled") {
                return item.status === "scheduled";
            }
            if (filter === "paused") {
                return item.status === "inactive" || item.status === "ended";
            }
            return true;
        });
    }, [filter, maintenances]);

    async function refresh() {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    }

    const { canEdit } = usePermissions();

    function openCreate() {
        setEditing(null);
        setEditingMonitors([]);
        setModalOpen(true);
    }

    async function openEdit(item: MaintenanceSummary) {
        setBusyId(item.id);
        setError(null);
        try {
            const ids = await fetchMaintenanceMonitorIds(request, item.id);
            setEditing(item);
            setEditingMonitors(ids);
            setModalOpen(true);
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusyId(null);
        }
    }

    async function togglePause(item: MaintenanceSummary) {
        setBusyId(item.id);
        setError(null);
        try {
            if (item.active) {
                await pauseMaintenance(request, item.id);
            } else {
                await resumeMaintenance(request, item.id);
            }
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusyId(null);
        }
    }

    function confirmDelete(item: MaintenanceSummary) {
        Alert.alert("Delete maintenance?", `"${item.title}" will be permanently removed.`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    setBusyId(item.id);
                    void deleteMaintenance(request, item.id)
                        .catch((e: unknown) => setError(messageOf(e)))
                        .finally(() => setBusyId(null));
                },
            },
        ]);
    }

    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header
                title="Maintenance"
                left="menu"
                right={canEdit ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Create maintenance window"
                        hitSlop={8}
                        onPress={openCreate}
                        style={[styles.addBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                    >
                        <Plus size={19} color={t.text} weight="bold" />
                    </Pressable>
                ) : undefined}
            />

            <FlatList
                data={visible}
                keyExtractor={(item) => String(item.id)}
                refreshing={refreshing}
                onRefresh={() => void refresh()}
                contentContainerStyle={styles.list}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <ConnectionBanner />
                        {maintenances.length > 0 ? (
                            <View style={styles.tiles}>
                                <Card style={styles.tile}>
                                    <Text variant="micro" tone="tertiary">
                                        Windows
                                    </Text>
                                    <Text variant="headline" weight="medium" mono>
                                        {counts.total}
                                    </Text>
                                </Card>
                                <Card style={styles.tile}>
                                    <Text variant="micro" tone="tertiary">
                                        Active now
                                    </Text>
                                    <Text variant="headline" weight="medium" mono tone={counts.activeNow > 0 ? "warn" : "primary"}>
                                        {counts.activeNow}
                                    </Text>
                                </Card>
                                <Card style={styles.tile}>
                                    <Text variant="micro" tone="tertiary">
                                        Scheduled
                                    </Text>
                                    <Text variant="headline" weight="medium" mono tone={counts.scheduled > 0 ? "up" : "primary"}>
                                        {counts.scheduled}
                                    </Text>
                                </Card>
                            </View>
                        ) : null}

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                            {FILTERS.map((f) => {
                                const selected = filter === f.value;
                                return (
                                    <Pressable
                                        key={f.value}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected }}
                                        onPress={() => setFilter(f.value)}
                                        style={[
                                            styles.chip,
                                            {
                                                borderColor: selected ? t.primaryFill : t.line,
                                                backgroundColor: selected ? t.primaryFill : "transparent",
                                            },
                                        ]}
                                    >
                                        <Text variant="caption" weight={selected ? "medium" : "regular"} tone={selected ? "onPrimary" : "secondary"}>
                                            {f.label}
                                        </Text>
                                    </Pressable>
                                );
                            })}
                        </ScrollView>

                        {error ? (
                            <Text variant="caption" tone="down">
                                {error}
                            </Text>
                        ) : null}
                    </View>
                }
                renderItem={({ item }) => {
                    const isBusy = busyId === item.id;
                    const badgeBg =
                        item.status === "under-maintenance"
                            ? t.warnTint
                            : item.status === "scheduled"
                              ? t.surfaceHigh
                              : t.bg;
                    const badgeColor =
                        item.status === "under-maintenance"
                            ? t.warnText
                            : item.status === "scheduled"
                              ? t.upText
                              : t.textSecondary;

                    return (
                        <View style={styles.cardWrap}>
                            <Card style={styles.card}>
                                <View style={styles.cardHead}>
                                    <View style={styles.headText}>
                                        <Text variant="headline" weight="medium" numberOfLines={2}>
                                            {item.title}
                                        </Text>
                                        <Text variant="caption" tone="tertiary">
                                            {STRATEGY_LABEL[item.strategy] ?? item.strategy}
                                        </Text>
                                    </View>
                                    <View style={[styles.statusBadge, { backgroundColor: badgeBg, borderColor: t.line }]}>
                                        <Text variant="micro" weight="medium" style={{ color: badgeColor }}>
                                            {statusLabel(item.status)}
                                        </Text>
                                    </View>
                                </View>

                                {item.description ? (
                                    <Text variant="caption" tone="secondary" numberOfLines={3}>
                                        {item.description}
                                    </Text>
                                ) : null}

                                <View style={styles.metaRow}>
                                    <Clock size={14} color={t.textTertiary} />
                                    <Text variant="caption" mono tone="secondary" style={styles.metaText} numberOfLines={2}>
                                        {formatScheduleDetail(item)}
                                    </Text>
                                </View>

                                {canEdit ? (
                                    <View style={[styles.actions, { borderTopColor: t.line }]}>
                                        <Pressable
                                            accessibilityRole="button"
                                            disabled={isBusy}
                                            onPress={() => void togglePause(item)}
                                            style={styles.actionBtn}
                                        >
                                            {item.active ? <Pause size={16} color={t.warnText} /> : <Play size={16} color={t.upText} />}
                                            <Text variant="caption" weight="medium" style={{ color: item.active ? t.warnText : t.upText }}>
                                                {item.active ? "Pause" : "Resume"}
                                            </Text>
                                        </Pressable>
                                        <Pressable
                                            accessibilityRole="button"
                                            disabled={isBusy}
                                            onPress={() => void openEdit(item)}
                                            style={styles.actionBtn}
                                        >
                                            <PencilSimple size={16} color={t.textSecondary} />
                                            <Text variant="caption" weight="medium" tone="secondary">
                                                Edit
                                            </Text>
                                        </Pressable>
                                        <Pressable
                                            accessibilityRole="button"
                                            disabled={isBusy}
                                            onPress={() => confirmDelete(item)}
                                            style={styles.actionBtn}
                                        >
                                            <Trash size={16} color={t.downText} />
                                            <Text variant="caption" weight="medium" style={{ color: t.downText }}>
                                                Delete
                                            </Text>
                                        </Pressable>
                                    </View>
                                ) : null}
                            </Card>
                        </View>
                    );
                }}
                ListEmptyComponent={
                    maintenances.length === 0 ? (
                        <EmptyState
                            icon={Wrench}
                            title="No maintenance windows"
                            description="Schedule planned downtime so alerts and status pages stay accurate while you upgrade."
                        >
                            {canEdit ? <Button label="Schedule maintenance" onPress={openCreate} /> : null}
                        </EmptyState>
                    ) : (
                        <EmptyState icon={Wrench} title="Nothing in this filter" description="Switch filter tabs above to view other windows." />
                    )
                }
            />

            <MaintenanceFormModal
                visible={modalOpen}
                editing={editing}
                initialMonitorIds={editingMonitors}
                onClose={() => setModalOpen(false)}
                onSaved={() => {
                    setModalOpen(false);
                    void load();
                }}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    addBtn: {
        width: 36,
        height: 36,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    list: { paddingBottom: space.xxl },
    header: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.md, gap: space.md },
    tiles: { flexDirection: "row", gap: space.sm },
    tile: { flex: 1, padding: space.md, gap: 2 },
    chips: { gap: space.sm },
    chip: { minHeight: 32, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.pill, justifyContent: "center" },
    cardWrap: { paddingHorizontal: space.lg, marginBottom: space.md },
    card: { gap: space.sm },
    cardHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.sm },
    headText: { flex: 1, minWidth: 0, gap: 2 },
    statusBadge: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    metaRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
    metaText: { flex: 1 },
    actions: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        gap: space.sm,
    },
    actionBtn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: 34,
    },
});
