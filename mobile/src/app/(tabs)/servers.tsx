import { useFocusEffect, useRouter } from "expo-router";
import { CaretRight, CheckCircle, HardDrives, MagnifyingGlass, Plus } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { getFleet } from "@/core/servers/api";
import { filterAndSortServers, fleetAttention, formatPercent } from "@/core/servers/format";
import type { FleetReply } from "@/core/servers/types";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { DrawerMenuButton } from "@/features/navigation/DrawerMenuButton";
import { AllProjectsView } from "@/features/servers/AllProjectsView";
import { ProjectIcon } from "@/features/servers/ProjectIcon";
import { ServerCard } from "@/features/servers/ServerCard";
import { StatusPill } from "@/features/servers/StatusPill";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Field } from "@/ui/Field";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

type ViewMode = "fleet" | "projects";
type StatusFilter = "all" | "down" | "degraded" | "up" | "unknown";

const ATTENTION_CAP = 5;

const STATUS_FILTERS: { value: StatusFilter; label: string }[] = [
    { value: "all", label: "All" },
    { value: "down", label: "Down" },
    { value: "degraded", label: "Degraded" },
    { value: "up", label: "Up" },
    { value: "unknown", label: "Unknown" },
];

export default function ServersScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const serversVersion = useApp((s) => s.serversVersion);

    const [mode, setMode] = useState<ViewMode>("fleet");
    const [fleet, setFleet] = useState<FleetReply | null>(null);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [search, setSearch] = useState("");
    const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
    const [showAllAttention, setShowAllAttention] = useState(false);

    const load = useCallback(async () => {
        try {
            const reply = await getFleet(request);
            setFleet(reply);
            setError(null);
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setLoading(false);
        }
    }, [request]);

    useFocusEffect(
        useCallback(() => {
            if (mode === "fleet") {
                void load();
            }
        }, [mode, load])
    );

    const prevVersion = useRef(serversVersion);
    useEffect(() => {
        if (prevVersion.current !== serversVersion) {
            prevVersion.current = serversVersion;
            if (mode === "fleet") {
                const id = setTimeout(() => void load(), 0);
                return () => clearTimeout(id);
            }
        }
        return undefined;
    }, [serversVersion, mode, load]);

    const attention = useMemo(() => fleetAttention(fleet), [fleet]);
    const visibleAttention = showAllAttention ? attention : attention.slice(0, ATTENTION_CAP);
    const attentionOverflow = Math.max(0, attention.length - ATTENTION_CAP);
    const filteredServers = useMemo(
        () => filterAndSortServers(fleet?.servers ?? [], search, statusFilter),
        [fleet?.servers, search, statusFilter]
    );

    const { isAdmin } = usePermissions();
    const topSwitcher = (
        <View style={styles.topSwitchWrap}>
            <View style={styles.titleRow}>
                <DrawerMenuButton />
                <Text variant="largeTitle" weight="medium" style={styles.title}>
                    {mode === "fleet" ? "Servers" : "Projects"}
                </Text>
                {isAdmin ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Add server"
                        onPress={() => router.push("/server/new")}
                        style={[styles.addBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                    >
                        <Plus size={20} color={t.text} weight="bold" />
                    </Pressable>
                ) : null}
            </View>
            <ConnectionBanner />
            <SegmentedControl
                label="View"
                options={[
                    { value: "fleet", label: "Fleet" },
                    { value: "projects", label: "All projects" },
                ]}
                value={mode}
                onChange={setMode}
            />
        </View>
    );

    if (mode === "projects") {
        return (
            <Screen padded={false}>
                <AllProjectsView ListTopComponent={topSwitcher} />
            </Screen>
        );
    }

    const totals = fleet?.totals ?? { online: 0, total: 0, projectsDown: 0, hottest: null };
    const hottest = totals.hottest;
    const hottestProject = hottest
        ? fleet?.servers
              .find((s) => s.id === hottest.serverId)
              ?.projects.find((p) => p.id === hottest.projectId)
        : undefined;

    const fleetHeader = (
        <View style={styles.header}>
            {topSwitcher}

            {!loading && (fleet?.servers.length ?? 0) > 0 ? (
                <>
                    <Field
                        label="Search"
                        placeholder="Servers or projects"
                        value={search}
                        onChangeText={setSearch}
                        autoCapitalize="none"
                        autoCorrect={false}
                        returnKeyType="search"
                    />

                    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                        {STATUS_FILTERS.map((opt) => {
                            const selected = statusFilter === opt.value;
                            return (
                                <Pressable
                                    key={opt.value}
                                    accessibilityRole="button"
                                    accessibilityState={{ selected }}
                                    onPress={() => setStatusFilter(opt.value)}
                                    style={[
                                        styles.chip,
                                        {
                                            borderColor: selected ? t.primaryFill : t.line,
                                            backgroundColor: selected ? t.primaryFill : "transparent",
                                        },
                                    ]}
                                >
                                    <Text variant="caption" weight={selected ? "medium" : "regular"} tone={selected ? "onPrimary" : "secondary"}>
                                        {opt.label}
                                    </Text>
                                </Pressable>
                            );
                        })}
                    </ScrollView>

                    {attention.length === 0 ? (
                        <Card style={styles.calmCard}>
                            <CheckCircle size={18} color={t.upText} weight="fill" />
                            <Text variant="caption" weight="medium" tone="up">
                                Everything is running
                            </Text>
                        </Card>
                    ) : (
                        <Card tint="down" style={styles.attentionCard}>
                            <Text variant="caption" weight="medium" tone="down">
                                Needs attention ({attention.length})
                            </Text>
                            {visibleAttention.map((item) => (
                                <Pressable
                                    key={`${item.type}-${item.serverId}-${item.projectId ?? 0}`}
                                    accessibilityRole="button"
                                    onPress={() =>
                                        item.type === "project" && item.projectId
                                            ? router.push({
                                                  pathname: "/server/project",
                                                  params: { serverId: String(item.serverId), projectId: String(item.projectId) },
                                              })
                                            : router.push({ pathname: "/server/[id]", params: { id: String(item.serverId) } })
                                    }
                                    style={[styles.attRow, { borderTopColor: t.line }]}
                                >
                                    <StatusPill status={item.severity} />
                                    {item.type === "project" ? (
                                        <ProjectIcon url={item.iconUrl} name={item.projectName ?? ""} size="sm" />
                                    ) : null}
                                    <View style={styles.attText}>
                                        <Text variant="caption" weight="medium" numberOfLines={1}>
                                            {item.type === "project" ? `${item.projectName} on ${item.serverName}` : item.serverName}
                                        </Text>
                                        {item.reason ? (
                                            <Text variant="micro" tone="secondary" numberOfLines={1}>
                                                {item.reason}
                                            </Text>
                                        ) : null}
                                    </View>
                                    <CaretRight size={16} color={t.textTertiary} />
                                </Pressable>
                            ))}
                            {attentionOverflow > 0 ? (
                                <Button
                                    variant="ghost"
                                    label={showAllAttention ? "Show less" : `Show ${attentionOverflow} more`}
                                    onPress={() => setShowAllAttention((v) => !v)}
                                />
                            ) : null}
                        </Card>
                    )}

                    <View style={styles.tiles}>
                        <Card style={styles.tile}>
                            <Text variant="micro" tone="tertiary" numberOfLines={1}>
                                Servers online
                            </Text>
                            <Text variant="headline" mono weight="medium" tone={totals.online < totals.total ? "down" : "up"}>
                                {totals.online} of {totals.total}
                            </Text>
                        </Card>
                        <Card style={styles.tile}>
                            <Text variant="micro" tone="tertiary" numberOfLines={1}>
                                Projects down
                            </Text>
                            <Text variant="headline" mono weight="medium" tone={totals.projectsDown > 0 ? "down" : "primary"}>
                                {totals.projectsDown}
                            </Text>
                        </Card>
                    </View>

                    {hottest ? (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() =>
                                router.push({
                                    pathname: "/server/project",
                                    params: { serverId: String(hottest.serverId), projectId: String(hottest.projectId) },
                                })
                            }
                        >
                            <Card style={styles.hottestCard}>
                                <ProjectIcon url={hottestProject?.iconUrl} name={hottest.projectName} size="md" />
                                <View style={styles.hottestText}>
                                    <Text variant="micro" tone="tertiary">
                                        Hottest project
                                    </Text>
                                    <Text variant="headline" weight="medium" numberOfLines={1}>
                                        {hottest.projectName}
                                    </Text>
                                    <Text variant="caption" mono tone="secondary">
                                        {formatPercent(hottest.cpuPercent)} CPU on {hottest.serverName}
                                    </Text>
                                </View>
                                <CaretRight size={18} color={t.textTertiary} />
                            </Card>
                        </Pressable>
                    ) : null}
                </>
            ) : null}

            {error ? (
                <View style={styles.errorBox}>
                    <Text variant="caption" tone="down">
                        {error}
                    </Text>
                    <Button variant="secondary" label="Try again" onPress={() => void load()} />
                </View>
            ) : null}
        </View>
    );

    return (
        <Screen padded={false}>
            <FlatList
                data={loading ? [] : filteredServers}
                keyExtractor={(item) => String(item.id)}
                ListHeaderComponent={fleetHeader}
                refreshing={refreshing}
                onRefresh={async () => {
                    setRefreshing(true);
                    await load();
                    setRefreshing(false);
                }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.list}
                renderItem={({ item }) => (
                    <View style={styles.cardWrap}>
                        <ServerCard server={item} />
                    </View>
                )}
                ListEmptyComponent={
                    loading ? (
                        <View style={styles.skeletons}>
                            <Skeleton height={160} />
                            <Skeleton height={160} />
                        </View>
                    ) : (fleet?.servers.length ?? 0) === 0 && !error ? (
                        <EmptyState
                            icon={HardDrives}
                            title="No servers yet"
                            description="Install the lightweight agent on a VPS to track its CPU, memory, disk and projects."
                        >
                            {isAdmin ? <Button label="Add server" onPress={() => router.push("/server/new")} /> : null}
                        </EmptyState>
                    ) : !error ? (
                        <EmptyState icon={MagnifyingGlass} title="Nothing matches" description="No server matches that search or status filter.">
                            <Button
                                variant="secondary"
                                label="Clear filters"
                                onPress={() => {
                                    setSearch("");
                                    setStatusFilter("all");
                                }}
                            />
                        </EmptyState>
                    ) : undefined
                }
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    topSwitchWrap: { paddingTop: space.md, gap: space.md },
    header: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    title: { flex: 1 },
    addBtn: { width: 42, height: 42, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center" },
    chips: { gap: space.xs },
    chip: { minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
    calmCard: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingVertical: space.md },
    attentionCard: { gap: space.xs },
    attRow: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingTop: space.sm, borderTopWidth: StyleSheet.hairlineWidth },
    attText: { flex: 1, minWidth: 0, gap: 1 },
    tiles: { flexDirection: "row", gap: space.sm },
    tile: { flex: 1, padding: space.md, gap: 2 },
    hottestCard: { flexDirection: "row", alignItems: "center", gap: space.md },
    hottestText: { flex: 1, minWidth: 0, gap: 1 },
    errorBox: { gap: space.sm },
    list: { paddingBottom: space.xxl },
    cardWrap: { paddingHorizontal: space.lg, marginBottom: space.md },
    skeletons: { gap: space.md, paddingHorizontal: space.lg },
});
