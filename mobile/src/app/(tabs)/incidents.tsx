import { useFocusEffect, useRouter, type Href } from "expo-router";
import { CheckCircle } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { usePermissions, useRest } from "@/core/app/useApp";
import type { IncidentItem, IncidentState } from "@/core/api/mobileRest";
import { messageOf } from "@/core/errors";
import { incidentRoute } from "@/core/push/actions";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { DrawerMenuButton } from "@/features/navigation/DrawerMenuButton";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { formatDuration, parseServerTime, timeAgo } from "@/ui/format";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

const FILTERS: { value: IncidentState; label: string }[] = [
    { value: "all", label: "All" },
    { value: "open", label: "Open" },
    { value: "resolved", label: "Resolved" },
];

export default function IncidentsScreen() {
    const rest = useRest();
    const { t } = useTheme();
    const [filter, setFilter] = useState<IncidentState>("all");
    const [items, setItems] = useState<IncidentItem[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const load = useCallback(async () => {
        if (!rest) {
            return;
        }
        try {
            setError(null);
            setItems((await rest.listIncidents({ state: filter, limit: 50 })).incidents);
        } catch (e) {
            setError(messageOf(e));
        }
    }, [rest, filter]);

    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    async function acknowledge(item: IncidentItem) {
        try {
            const state = await rest?.acknowledge(item.incidentKey);
            if (state) {
                setItems((current) => current?.map((i) => (i.incidentKey === item.incidentKey ? { ...i, ackedAt: state.ackedAt, ackedBy: state.ackedBy } : i)) ?? null);
            }
        } catch (e) {
            setError(messageOf(e));
        }
    }

    const header = (
        <View style={styles.header}>
            <View style={styles.titleRow}>
                <DrawerMenuButton />
                <Text variant="largeTitle" weight="medium" style={styles.title}>
                    Incidents
                </Text>
            </View>
            <ConnectionBanner />
            <View style={styles.chips}>
                {FILTERS.map((chip) => {
                    const selected = filter === chip.value;
                    return (
                        <Pressable
                            key={chip.value}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => setFilter(chip.value)}
                            style={[styles.chip, { borderColor: selected ? t.primaryFill : t.line, backgroundColor: selected ? t.primaryFill : "transparent" }]}
                        >
                            <Text variant="caption" weight={selected ? "medium" : "regular"} tone={selected ? "onPrimary" : "secondary"}>
                                {chip.label}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>
            {error ? (
                <Text tone="down" variant="caption" style={styles.error}>
                    {error}
                </Text>
            ) : null}
        </View>
    );

    return (
        <Screen padded={false}>
            <FlatList
                data={items ?? []}
                keyExtractor={(item) => item.incidentKey}
                ListHeaderComponent={header}
                refreshing={refreshing}
                onRefresh={async () => {
                    setRefreshing(true);
                    await load();
                    setRefreshing(false);
                }}
                renderItem={({ item }) => <IncidentRow item={item} onAcknowledge={() => void acknowledge(item)} />}
                ListEmptyComponent={
                    items === null && !error ? (
                        <View style={styles.skeletons}>
                            <Skeleton height={72} />
                            <Skeleton height={72} />
                        </View>
                    ) : (
                        <EmptyState icon={CheckCircle} title="No outages" description="When a monitor goes down it appears here with the cause and how long it lasted." />
                    )
                }
                contentContainerStyle={styles.list}
            />
        </Screen>
    );
}

function IncidentRow({ item, onAcknowledge }: { item: IncidentItem; onAcknowledge: () => void }) {
    const { t } = useTheme();
    const router = useRouter();
    const { canRespond } = usePermissions();
    const now = useNow();
    const open = item.resolvedAt === null;
    const start = parseServerTime(item.startedAt);
    const end = parseServerTime(item.resolvedAt) ?? now;
    const duration = start ? formatDuration((end - start) / 1000) : "";

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.monitorName}, ${open ? "open" : "resolved"}`}
            onPress={() => router.navigate(incidentRoute(item.incidentKey) as Href)}
            style={[styles.row, { borderBottomColor: t.line, backgroundColor: open ? t.downTint : "transparent" }]}
        >
            <View style={styles.rowTop}>
                <Text variant="headline" weight="medium" numberOfLines={1} style={styles.rowName}>
                    {item.monitorName}
                </Text>
                <Text variant="caption" mono tone={open ? "down" : "secondary"}>
                    {duration}
                </Text>
            </View>
            <Text variant="caption" mono tone={open ? "down" : "tertiary"} numberOfLines={2}>
                {item.cause || "No message"}
            </Text>
            <Text variant="caption" tone="tertiary">
                {open ? `Started ${timeAgo(item.startedAt)}` : `Resolved ${timeAgo(item.resolvedAt)}`}
                {item.ackedAt ? ", acknowledged" : ""}
            </Text>
            {open && !item.ackedAt && canRespond ? <Button label="Acknowledge" onPress={onAcknowledge} style={styles.ack} /> : null}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md },
    titleRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginBottom: space.md },
    title: { flex: 1 },
    chips: { flexDirection: "row", gap: space.sm },
    chip: { minHeight: 32, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
    error: { marginTop: space.sm },
    list: { paddingBottom: space.xxl },
    skeletons: { gap: space.sm, paddingHorizontal: space.lg },
    row: { gap: 4, paddingVertical: space.md, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    rowName: { flex: 1 },
    ack: { marginTop: space.sm },
});
