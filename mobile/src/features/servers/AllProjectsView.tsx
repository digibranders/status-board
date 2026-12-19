import { useFocusEffect, useRouter } from "expo-router";
import { ArrowCounterClockwise, FolderSimple, MagnifyingGlass, WarningCircle } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { listProjects } from "@/core/errors/api";
import type { ErrorProject } from "@/core/errors/types";
import { getFleet, getServerProjects } from "@/core/servers/api";
import { formatBytes, formatCores, shareOfHost } from "@/core/servers/format";
import { buildAllProjects, filterAllProjects, sortAllProjects, type UnifiedProject, type UnifiedProjectKind } from "@/core/servers/projects";
import type { FleetServer, ServerProjectsReply } from "@/core/servers/types";
import { FilterChip } from "@/features/errors/FilterChip";
import { PlatformChip } from "@/features/errors/PlatformChip";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { CountBars } from "@/ui/CountBars";
import { EmptyState } from "@/ui/EmptyState";
import { Field } from "@/ui/Field";
import { OptionSheet } from "@/ui/OptionSheet";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { ProjectIcon } from "./ProjectIcon";
import { Sparkline } from "./Sparkline";
import { StatusPill } from "./StatusPill";

const KIND_FILTERS: { value: UnifiedProjectKind | "all"; label: string }[] = [
    { value: "all", label: "All" },
    { value: "server", label: "Server" },
    { value: "errors", label: "Errors" },
    { value: "uptime", label: "Uptime" },
    { value: "status-page", label: "Pages" },
];

const STATUS_OPTIONS = [
    { value: "all", label: "All statuses" },
    { value: "down", label: "Down" },
    { value: "degraded", label: "Degraded" },
    { value: "up", label: "Up" },
    { value: "maintenance", label: "Maintenance" },
    { value: "unknown", label: "Unknown / Inactive" },
];

const KIND_LABEL: Record<UnifiedProjectKind, string> = {
    server: "Server",
    errors: "Errors",
    uptime: "Uptime",
    "status-page": "Status page",
};

let navNonce = 0;

export function AllProjectsView({ ListTopComponent }: { ListTopComponent?: React.ReactNode }) {
    const { t } = useTheme();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const monitorState = useApp((s) => s.monitorState);
    const uptime24 = useApp((s) => s.uptime24);
    const statusPages = useApp((s) => s.statusPages);
    const errorsVersion = useApp((s) => s.errorsVersion);
    const serversVersion = useApp((s) => s.serversVersion);

    const [fleetServers, setFleetServers] = useState<FleetServer[]>([]);
    const [serverDetails, setServerDetails] = useState<Record<number, ServerProjectsReply>>({});
    const [errorProjects, setErrorProjects] = useState<ErrorProject[]>([]);
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const [search, setSearch] = useState("");
    const [kind, setKind] = useState<UnifiedProjectKind | "all">("all");
    const [statusFilter, setStatusFilter] = useState("all");
    const [serverFilter, setServerFilter] = useState(0);
    const [sheet, setSheet] = useState<"status" | "server" | null>(null);
    const loadGate = useRef(0);

    const load = useCallback(async () => {
        const reqId = ++loadGate.current;
        try {
            const [fleetRes, errRes] = await Promise.allSettled([getFleet(request), listProjects(request)]);
            if (reqId !== loadGate.current) {
                return;
            }
            const nextServers = fleetRes.status === "fulfilled" ? fleetRes.value.servers : [];
            const nextErrors = errRes.status === "fulfilled" ? errRes.value : [];
            setFleetServers(nextServers);
            setErrorProjects(nextErrors);

            if (fleetRes.status === "rejected" && errRes.status === "rejected") {
                setError(messageOf(fleetRes.reason));
            } else {
                setError(null);
            }

            if (nextServers.length > 0) {
                const details = await Promise.allSettled(nextServers.map(async (s) => [s.id, await getServerProjects(request, s.id)] as const));
                if (reqId !== loadGate.current) {
                    return;
                }
                const map: Record<number, ServerProjectsReply> = {};
                for (const res of details) {
                    if (res.status === "fulfilled") {
                        map[res.value[0]] = res.value[1];
                    }
                }
                setServerDetails(map);
            } else {
                setServerDetails({});
            }
        } catch (e) {
            if (reqId === loadGate.current) {
                setError(messageOf(e));
            }
        } finally {
            if (reqId === loadGate.current) {
                setLoading(false);
            }
        }
    }, [request]);

    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    const prevVersions = useRef({ err: errorsVersion, srv: serversVersion });
    useEffect(() => {
        if (prevVersions.current.err !== errorsVersion || prevVersions.current.srv !== serversVersion) {
            prevVersions.current = { err: errorsVersion, srv: serversVersion };
            void load();
        }
    }, [errorsVersion, serversVersion, load]);

    const built = useMemo(
        () =>
            buildAllProjects({
                fleetServers,
                serverDetailsById: serverDetails,
                errorProjects,
                monitorState,
                uptime24,
                statusPages,
            }),
        [fleetServers, serverDetails, errorProjects, monitorState, uptime24, statusPages]
    );

    const visible = useMemo(
        () => sortAllProjects(filterAllProjects(built.projects, { search, kind, serverId: serverFilter, status: statusFilter })),
        [built.projects, search, kind, serverFilter, statusFilter]
    );

    const attentionCount = built.projects.filter((p) => p.status === "down" || p.status === "degraded").length;
    const totalUnresolved = built.projects.reduce((acc, p) => acc + (p.kind === "errors" ? p.unresolved ?? 0 : 0), 0);
    const filtered = kind !== "all" || statusFilter !== "all" || serverFilter > 0 || search.trim() !== "";
    const serverName = built.servers.find((s) => s.id === serverFilter)?.name ?? "All servers";
    const statusName = STATUS_OPTIONS.find((s) => s.value === statusFilter)?.label ?? "All statuses";

    function openItem(item: UnifiedProject) {
        if (item.kind === "server" && item.serverId !== null) {
            router.push({ pathname: "/server/project", params: { serverId: String(item.serverId), projectId: String(item.id) } });
        } else if (item.kind === "errors") {
            router.push({ pathname: "/(tabs)/errors", params: { projectId: String(item.id), nonce: String(++navNonce) } });
        } else if (item.kind === "uptime") {
            router.push({ pathname: "/monitor/[id]", params: { id: String(item.id) } });
        } else if (item.kind === "status-page" && item.slug) {
            router.push({ pathname: "/status-page/[slug]", params: { slug: item.slug } });
        }
    }

    const header = (
        <View style={styles.header}>
            {ListTopComponent}
            <Field
                label="Search"
                placeholder="Projects or servers"
                value={search}
                onChangeText={setSearch}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
            />
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {KIND_FILTERS.map((opt) => {
                    const selected = kind === opt.value;
                    return (
                        <Pressable
                            key={opt.value}
                            accessibilityRole="button"
                            accessibilityState={{ selected }}
                            onPress={() => setKind(opt.value)}
                            style={[styles.kindPill, { borderColor: selected ? t.primaryFill : t.line, backgroundColor: selected ? t.primaryFill : "transparent" }]}
                        >
                            <Text variant="caption" weight={selected ? "medium" : "regular"} tone={selected ? "onPrimary" : "secondary"}>
                                {opt.label}
                            </Text>
                        </Pressable>
                    );
                })}
            </ScrollView>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                <FilterChip group="Status" label={statusName} active={statusFilter !== "all"} onPress={() => setSheet("status")} />
                {built.servers.length > 0 ? (
                    <FilterChip group="Server" label={serverName} active={serverFilter > 0} onPress={() => setSheet("server")} />
                ) : null}
            </ScrollView>
            {!loading && built.projects.length > 0 ? (
                <View style={styles.tiles}>
                    <StatBox label="Projects" value={String(built.projects.length)} />
                    <StatBox label="Attention" value={String(attentionCount)} tone={attentionCount > 0 ? "down" : undefined} />
                    <StatBox label="Unresolved" value={String(totalUnresolved)} tone={totalUnresolved > 0 ? "warn" : undefined} />
                </View>
            ) : null}
            {error ? (
                <Text variant="caption" tone="down">
                    {error}
                </Text>
            ) : null}
        </View>
    );

    return (
        <>
            <FlatList
                data={loading ? [] : visible}
                keyExtractor={(item) => item.key}
                ListHeaderComponent={header}
                refreshing={refreshing}
                onRefresh={async () => {
                    setRefreshing(true);
                    await load();
                    setRefreshing(false);
                }}
                keyboardShouldPersistTaps="handled"
                contentContainerStyle={styles.list}
                renderItem={({ item }) => (
                    <Pressable accessibilityRole="button" onPress={() => openItem(item)} style={styles.itemWrap}>
                        <Card tint={item.status === "down" ? "down" : undefined} style={styles.card}>
                            <View style={styles.cardHead}>
                                {item.kind === "errors" ? (
                                    <PlatformChip id={item.platform ?? "other"} />
                                ) : (
                                    <ProjectIcon url={item.iconUrl} name={item.name} size="md" />
                                )}
                                <View style={styles.titleCol}>
                                    <Text variant="headline" weight="medium" numberOfLines={1}>
                                        {item.name}
                                    </Text>
                                    <View style={styles.subRow}>
                                        <View style={[styles.kindBadge, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                                            <Text variant="micro" tone="secondary">
                                                {KIND_LABEL[item.kind]}
                                            </Text>
                                        </View>
                                        {item.serverName ? (
                                            <Text variant="micro" mono tone="tertiary" numberOfLines={1}>
                                                {item.serverName}
                                            </Text>
                                        ) : item.slug ? (
                                            <Text variant="micro" mono tone="tertiary" numberOfLines={1}>
                                                {item.kind === "status-page" ? `/status/${item.slug}` : item.slug}
                                            </Text>
                                        ) : null}
                                    </View>
                                </View>
                                <StatusPill status={item.status} />
                            </View>

                            {item.reason && item.status !== "up" ? (
                                <Text variant="caption" tone={item.status === "down" ? "down" : "warn"} numberOfLines={2}>
                                    {item.reason}
                                </Text>
                            ) : null}

                            {item.kind === "server" && item.metricsAvailable ? (
                                <>
                                    {(item.spark?.length ?? 0) > 0 ? <Sparkline points={item.spark!} height={24} /> : null}
                                    <View style={styles.metaGrid}>
                                        <Metric label="CPU" value={formatCores(item.cpu)} />
                                        <Metric label="Memory" value={formatBytes(item.mem)} />
                                        <Metric label="Share" value={`${Math.round(shareOfHost(item.cpu, item.hostCpu))}%`} />
                                    </View>
                                    {(item.restarts24h ?? 0) > 0 || (item.oom24h ?? 0) > 0 ? (
                                        <View style={styles.alertBadges}>
                                            {(item.restarts24h ?? 0) > 0 ? (
                                                <View style={[styles.badge, { backgroundColor: t.warnTint }]}>
                                                    <ArrowCounterClockwise size={11} color={t.warnText} />
                                                    <Text variant="micro" mono tone="warn">
                                                        {item.restarts24h} restarts
                                                    </Text>
                                                </View>
                                            ) : null}
                                            {(item.oom24h ?? 0) > 0 ? (
                                                <View style={[styles.badge, { backgroundColor: t.downTint }]}>
                                                    <WarningCircle size={11} color={t.downText} weight="fill" />
                                                    <Text variant="micro" mono tone="down">
                                                        {item.oom24h} OOM
                                                    </Text>
                                                </View>
                                            ) : null}
                                        </View>
                                    ) : null}
                                </>
                            ) : item.kind === "errors" ? (
                                <View style={styles.errorMeta}>
                                    {(item.spark?.length ?? 0) > 0 ? <CountBars values={item.spark!} height={18} /> : null}
                                    <Text variant="caption" mono tone="secondary">
                                        {item.unresolved ?? 0} unresolved · {item.events ?? 0} events
                                    </Text>
                                </View>
                            ) : item.kind === "uptime" ? (
                                <Text variant="caption" mono tone="secondary">
                                    {item.isGroup
                                        ? `${item.childUpCount ?? 0}/${item.childCount ?? 0} checks up`
                                        : item.uptime24h !== null && item.uptime24h !== undefined
                                          ? `${item.uptime24h}% 24h uptime`
                                          : item.monitorType ?? "Monitor"}
                                </Text>
                            ) : item.description ? (
                                <Text variant="caption" tone="secondary" numberOfLines={2}>
                                    {item.description}
                                </Text>
                            ) : null}
                        </Card>
                    </Pressable>
                )}
                ListEmptyComponent={
                    loading ? (
                        <View style={styles.skeletons}>
                            <Skeleton height={110} />
                            <Skeleton height={110} />
                            <Skeleton height={110} />
                        </View>
                    ) : built.projects.length === 0 ? (
                        <EmptyState icon={FolderSimple} title="No projects yet" description="Add a server, error project, monitor, or status page to see it here.">
                            <Button label="Add server" onPress={() => router.push("/server/new")} />
                        </EmptyState>
                    ) : (
                        <EmptyState icon={MagnifyingGlass} title="Nothing matches" description="No projects match the current search or filters.">
                            {filtered ? (
                                <Button
                                    variant="secondary"
                                    label="Clear filters"
                                    onPress={() => {
                                        setSearch("");
                                        setKind("all");
                                        setStatusFilter("all");
                                        setServerFilter(0);
                                    }}
                                />
                            ) : null}
                        </EmptyState>
                    )
                }
            />

            <OptionSheet
                visible={sheet === "status"}
                title="Filter by status"
                options={STATUS_OPTIONS}
                value={statusFilter}
                onSelect={setStatusFilter}
                onClose={() => setSheet(null)}
            />
            <OptionSheet
                visible={sheet === "server"}
                title="Filter by server"
                options={[{ value: 0, label: "All servers" }, ...built.servers.map((s) => ({ value: s.id, label: s.name }))]}
                value={serverFilter}
                onSelect={setServerFilter}
                onClose={() => setSheet(null)}
            />
        </>
    );
}

function StatBox({ label, value, tone }: { label: string; value: string; tone?: "down" | "warn" }) {
    return (
        <Card style={styles.tile}>
            <Text variant="micro" tone="tertiary" numberOfLines={1}>
                {label}
            </Text>
            <Text variant="headline" weight="medium" mono tone={tone ?? "primary"}>
                {value}
            </Text>
        </Card>
    );
}

function Metric({ label, value }: { label: string; value: string }) {
    return (
        <View style={styles.metric}>
            <Text variant="micro" tone="tertiary">
                {label}
            </Text>
            <Text variant="caption" mono weight="medium">
                {value}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.lg, paddingBottom: space.md, gap: space.md },
    chips: { gap: space.xs },
    kindPill: { minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
    tiles: { flexDirection: "row", gap: space.sm },
    tile: { flex: 1, padding: space.md, gap: 2 },
    list: { paddingBottom: space.xxl },
    skeletons: { gap: space.sm, paddingHorizontal: space.lg },
    itemWrap: { paddingHorizontal: space.lg, marginBottom: space.md },
    card: { gap: space.sm },
    cardHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
    titleCol: { flex: 1, minWidth: 0, gap: 3 },
    subRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
    kindBadge: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    metaGrid: { flexDirection: "row", gap: space.md },
    metric: { flex: 1, gap: 1 },
    alertBadges: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 2, borderRadius: radius.pill },
    errorMeta: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
});
