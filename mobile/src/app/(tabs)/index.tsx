import { useRouter } from "expo-router";
import { Plus, Pulse } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { latestState, summarize } from "@/core/store/monitorState";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { MonitorRow } from "@/features/MonitorRow";
import { DrawerMenuButton } from "@/features/navigation/DrawerMenuButton";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { describeSummary } from "@/ui/format";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { useNow } from "@/ui/useNow";
import { radius, space } from "@/ui/tokens";

type Filter = "all" | "down" | "up" | "paused";

export default function MonitorsScreen() {
    const router = useRouter();
    const { t } = useTheme();
    const monitorState = useApp((s) => s.monitorState);
    const uptime = useApp((s) => s.uptime24);
    const connectionState = useApp((s) => s.connectionState);
    const { canEdit } = usePermissions();
    const [filter, setFilter] = useState<Filter>("all");
    const now = useNow();

    const summary = useMemo(() => summarize(monitorState), [monitorState]);
    const text = describeSummary(summary);

    const ids = useMemo(() => {
        const rank = { down: 0, pending: 1, unknown: 1, maintenance: 2, up: 3, paused: 4 } as const;
        return Object.values(monitorState.monitors)
            .map((m) => ({ id: m.id, name: m.name, health: latestState(monitorState, m.id) }))
            .filter((m) => filter === "all" || m.health === filter)
            .sort((a, b) => rank[a.health] - rank[b.health] || a.name.localeCompare(b.name))
            .map((m) => m.id);
    }, [monitorState, filter]);

    const chips: { value: Filter; label: string }[] = [
        { value: "all", label: `All ${summary.total}` },
        { value: "down", label: `Down ${summary.down}` },
        { value: "up", label: `Up ${summary.up}` },
        { value: "paused", label: `Paused ${summary.paused}` },
    ];

    const loading = summary.total === 0 && (connectionState === "connecting" || connectionState === "offline");

    const header = (
        <View style={styles.header}>
            <View style={styles.titleRow}>
                <DrawerMenuButton />
                <Text variant="largeTitle" weight="medium" style={styles.title}>
                    Monitors
                </Text>
            </View>
            <ConnectionBanner />
            <Card tint={summary.kind === "oneDown" || summary.kind === "someDown" ? "down" : undefined}>
                <Text variant="title" weight="medium" tone={summary.down > 0 ? "down" : "primary"}>
                    {text.headline}
                </Text>
                <Text variant="caption" tone="secondary" style={styles.detail}>
                    {text.detail}
                </Text>
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {chips.map((chip) => {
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
                </ScrollView>
            </Card>
        </View>
    );

    return (
        <Screen padded={false}>
            <FlatList
                data={ids}
                extraData={now}
                keyExtractor={(id) => String(id)}
                ListHeaderComponent={header}
                renderItem={({ item }) => <MonitorRow state={monitorState} id={item} uptime={uptime[item]} now={now} />}
                ListEmptyComponent={
                    loading ? (
                        <View style={styles.skeletons}>
                            <Skeleton height={56} />
                            <Skeleton height={56} />
                            <Skeleton height={56} />
                        </View>
                    ) : summary.total === 0 ? (
                        <EmptyState icon={Pulse} title="Watch your first site" description="Add a monitor and Statusboard checks it around the clock.">
                            {canEdit ? <Button label="Add monitor" onPress={() => router.push("/monitor/new")} /> : null}
                        </EmptyState>
                    ) : (
                        <EmptyState icon={Pulse} title="Nothing matches" description="No monitors in this state right now.">
                            <Button variant="secondary" label="Clear filters" onPress={() => setFilter("all")} />
                        </EmptyState>
                    )
                }
                contentContainerStyle={styles.list}
            />
            {canEdit ? (
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Add monitor"
                    onPress={() => router.push("/monitor/new")}
                    style={[styles.fab, { backgroundColor: t.primaryFill }]}
                >
                    <Plus size={24} color={t.primaryLabel} weight="bold" />
                </Pressable>
            ) : null}
        </Screen>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md },
    titleRow: { flexDirection: "row", alignItems: "center", gap: space.md, marginBottom: space.md },
    title: { flex: 1 },
    detail: { marginTop: 2 },
    chips: { gap: space.sm, paddingTop: space.md },
    chip: { minHeight: 32, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.pill, alignItems: "center", justifyContent: "center" },
    list: { paddingBottom: 96 },
    skeletons: { gap: space.sm, paddingHorizontal: space.lg },
    fab: { position: "absolute", right: space.lg, bottom: space.lg, width: 56, height: 56, borderRadius: radius.card, alignItems: "center", justifyContent: "center" },
});
