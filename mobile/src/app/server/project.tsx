import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Bug, PencilSimple, Plus, Pulse, Trash, X } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import {
    deleteServerProject,
    getServer,
    getServerProjectEvents,
    getServerSeries,
    getServerStacked,
    retireServerWorkload,
} from "@/core/servers/api";
import {
    appName,
    filterByApp,
    formatBytes,
    formatCores,
    summarisePoints,
    unixAgo,
} from "@/core/servers/format";
import type {
    SeriesPoint,
    ServerAppSummary,
    ServerProjectEventsReply,
    ServerStackedReply,
    TimeRange,
} from "@/core/servers/types";
import { AppEditorModal } from "@/features/servers/AppEditorModal";
import { AppRow } from "@/features/servers/AppRow";
import { EventTimeline } from "@/features/servers/EventTimeline";
import { ProjectIcon } from "@/features/servers/ProjectIcon";
import { RangePicker } from "@/features/servers/RangePicker";
import { RulesEditorModal } from "@/features/servers/RulesEditorModal";
import { ShareLine } from "@/features/servers/ShareLine";
import { StackedAreaChart } from "@/features/servers/StackedAreaChart";
import { StatusPill } from "@/features/servers/StatusPill";
import { UsageAreaChart } from "@/features/servers/UsageAreaChart";
import { WorkloadList } from "@/features/servers/WorkloadList";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

let navNonce = 0;

function sumNullable(a: number | null | undefined, b: number | null | undefined): number | null {
    const first = Number.isFinite(a) ? (a as number) : null;
    const second = Number.isFinite(b) ? (b as number) : null;
    if (first === null && second === null) {
        return null;
    }
    return (first ?? 0) + (second ?? 0);
}

export default function ServerProjectScreen() {
    const { isAdmin } = usePermissions();
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow();
    const request = useApp((s) => s.request);
    const serversVersion = useApp((s) => s.serversVersion);
    const lastChangedServerId = useApp((s) => s.lastChangedServerId);

    const { serverId: sParam, projectId: pParam } = useLocalSearchParams<{ serverId: string; projectId: string }>();
    const serverId = Number(sParam);
    const projectId = Number(pParam);
    const validIds = Number.isInteger(serverId) && serverId > 0 && Number.isInteger(projectId) && projectId > 0;

    const [range, setRange] = useState<TimeRange>("24h");
    const [serverName, setServerName] = useState("");
    const [eventsReply, setEventsReply] = useState<ServerProjectEventsReply | null>(null);
    const [points, setPoints] = useState<SeriesPoint[]>([]);
    const [seriesLoading, setSeriesLoading] = useState(true);
    const [seriesError, setSeriesError] = useState("");
    const hasPointsRef = useRef(false);
    const [stackedAppCpu, setStackedAppCpu] = useState<{ loading: boolean; error: string; data: ServerStackedReply | null }>({
        loading: false,
        error: "",
        data: null,
    });
    const [stackedAppMem, setStackedAppMem] = useState<{ loading: boolean; error: string; data: ServerStackedReply | null }>({
        loading: false,
        error: "",
        data: null,
    });

    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const [activeAppFilter, setActiveAppFilter] = useState<number | "other" | null>(null);
    const [rulesOpen, setRulesOpen] = useState(false);
    const [appModalOpen, setAppModalOpen] = useState(false);
    const [editingApp, setEditingApp] = useState<ServerAppSummary | null>(null);
    const chartsReqRef = useRef(0);
    const appStackedReqRef = useRef(0);

    const loadDetails = useCallback(async () => {
        if (!validIds) {
            return;
        }
        try {
            const [evRes, srvRes] = await Promise.allSettled([
                getServerProjectEvents(request, serverId, projectId),
                getServer(request, serverId),
            ]);
            if (evRes.status === "fulfilled") {
                setEventsReply(evRes.value);
                setError(null);
            } else {
                setError(messageOf(evRes.reason));
            }
            if (srvRes.status === "fulfilled") {
                setServerName(srvRes.value.name);
            }
        } finally {
            setLoading(false);
        }
    }, [request, serverId, projectId, validIds]);

    const loadCharts = useCallback(async () => {
        if (!validIds) {
            return;
        }
        const reqId = ++chartsReqRef.current;
        if (!hasPointsRef.current) {
            setSeriesLoading(true);
        }
        setSeriesError("");
        try {
            const res = await getServerSeries(request, serverId, { scope: projectId, range });
            if (reqId === chartsReqRef.current) {
                hasPointsRef.current = res.points.length > 0;
                setPoints(res.points);
            }
        } catch (e) {
            if (reqId === chartsReqRef.current) {
                setSeriesError(messageOf(e));
            }
        } finally {
            if (reqId === chartsReqRef.current) {
                setSeriesLoading(false);
            }
        }
    }, [request, serverId, projectId, range, validIds]);

    const hasApps = (eventsReply?.apps.length ?? 0) > 0;

    const loadAppStacked = useCallback(async () => {
        if (!validIds || !hasApps) {
            return;
        }
        const reqId = ++appStackedReqRef.current;
        setStackedAppCpu((s) => ({ ...s, loading: s.data === null, error: "" }));
        setStackedAppMem((s) => ({ ...s, loading: s.data === null, error: "" }));
        const [cpuRes, memRes] = await Promise.allSettled([
            getServerStacked(request, serverId, { range, metric: "cpu", by: "app", projectId }),
            getServerStacked(request, serverId, { range, metric: "mem", by: "app", projectId }),
        ]);
        if (reqId !== appStackedReqRef.current) {
            return;
        }
        setStackedAppCpu(
            cpuRes.status === "fulfilled"
                ? { loading: false, error: "", data: cpuRes.value }
                : { loading: false, error: messageOf(cpuRes.reason), data: null }
        );
        setStackedAppMem(
            memRes.status === "fulfilled"
                ? { loading: false, error: "", data: memRes.value }
                : { loading: false, error: messageOf(memRes.reason), data: null }
        );
    }, [request, serverId, projectId, range, validIds, hasApps]);

    const refreshAll = useCallback(async () => {
        await Promise.all([loadDetails(), loadCharts()]);
    }, [loadDetails, loadCharts]);

    useFocusEffect(
        useCallback(() => {
            void refreshAll();
        }, [refreshAll])
    );

    useEffect(() => {
        if (hasApps) {
            const timer = setTimeout(() => void loadAppStacked(), 0);
            return () => clearTimeout(timer);
        }
        return undefined;
    }, [hasApps, loadAppStacked]);

    const prevVersion = useRef(serversVersion);
    useEffect(() => {
        if (prevVersion.current !== serversVersion) {
            prevVersion.current = serversVersion;
            if (lastChangedServerId == null || String(lastChangedServerId) === String(serverId)) {
                const timer = setTimeout(() => void refreshAll(), 0);
                return () => clearTimeout(timer);
            }
        }
        return undefined;
    }, [serversVersion, lastChangedServerId, serverId, refreshAll]);

    const cpuPoints = useMemo(() => points.map((p) => ({ ts: p.ts, value: Number.isFinite(p.cpu) ? p.cpu : null })), [points]);
    const memPoints = useMemo(() => points.map((p) => ({ ts: p.ts, value: Number.isFinite(p.mem) ? p.mem : null })), [points]);
    const ioPoints = useMemo(() => points.map((p) => ({ ts: p.ts, value: sumNullable(p.ioRead, p.ioWrite) })), [points]);
    const netPoints = useMemo(() => points.map((p) => ({ ts: p.ts, value: sumNullable(p.netRx, p.netTx) })), [points]);

    const project = eventsReply?.project;
    const apps = useMemo(() => eventsReply?.apps ?? [], [eventsReply?.apps]);
    const other = eventsReply?.other ?? null;
    const appNamesMap = useMemo(() => Object.fromEntries(apps.map((a) => [a.id, a.name])), [apps]);
    const filteredEvents = useMemo(() => filterByApp(eventsReply?.events ?? [], activeAppFilter), [eventsReply?.events, activeAppFilter]);
    const filteredWorkloads = useMemo(() => filterByApp(eventsReply?.workloads ?? [], activeAppFilter), [eventsReply?.workloads, activeAppFilter]);

    const projectCpuVal = Number.isFinite(project?.cpu) ? project?.cpu : summarisePoints(cpuPoints)?.latest ?? null;
    const projectMemVal = Number.isFinite(project?.mem) ? project?.mem : summarisePoints(memPoints)?.latest ?? null;

    function confirmDelete() {
        if (!project) {
            return;
        }
        Alert.alert(
            `Delete ${project.name}?`,
            "Deletes the project, its rules, and its linked monitor. Workloads keep running and become unassigned.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Delete",
                    style: "destructive",
                    onPress: () => {
                        void deleteServerProject(request, serverId, projectId)
                            .then(() => router.back())
                            .catch((e: unknown) => setError(messageOf(e)));
                    },
                },
            ]
        );
    }

    function handleRetire(key: string) {
        void retireServerWorkload(request, serverId, key)
            .then(() => loadDetails())
            .catch((e: unknown) => setError(messageOf(e)));
    }

    if (loading) {
        return (
            <Screen edges={["top", "bottom"]}>
                <Header title="Project" />
                <View style={styles.skeletons}>
                    <Skeleton height={100} />
                    <Skeleton height={160} />
                    <Skeleton height={160} />
                </View>
            </Screen>
        );
    }

    if (error || !project) {
        return (
            <Screen edges={["top", "bottom"]}>
                <Header title="Project" />
                <EmptyState icon={Pulse} title="Failed to load project" description={error ?? "Project not found"}>
                    <Button label="Try again" variant="secondary" onPress={() => void refreshAll()} />
                </EmptyState>
            </Screen>
        );
    }

    const activeFilterLabel = activeAppFilter === "other" ? "Other" : activeAppFilter !== null ? appName(apps, activeAppFilter) : "";

    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header title={project.name} />
            <ScrollView
                contentContainerStyle={styles.scroll}
                refreshControl={
                    <RefreshControl
                        refreshing={refreshing}
                        onRefresh={async () => {
                            setRefreshing(true);
                            await refreshAll();
                            setRefreshing(false);
                        }}
                    />
                }
            >
                <Card tint={project.status === "down" ? "down" : undefined} style={styles.heroCard}>
                    <View style={styles.heroTop}>
                        <ProjectIcon url={project.iconUrl} name={project.name} size="lg" />
                        <View style={styles.heroTitle}>
                            <Text variant="title" weight="medium" numberOfLines={1}>
                                {project.name}
                            </Text>
                            {serverName ? (
                                <Pressable
                                    accessibilityRole="button"
                                    onPress={() => router.push({ pathname: "/server/[id]", params: { id: String(serverId) } })}
                                >
                                    <Text variant="caption" tone="accent">
                                        {serverName}
                                    </Text>
                                </Pressable>
                            ) : null}
                        </View>
                        <StatusPill status={project.status} />
                    </View>

                    {project.reason ? (
                        <Text variant="caption" tone={project.status === "down" ? "down" : "warn"}>
                            {project.reason}
                        </Text>
                    ) : null}
                    {project.since ? (
                        <Text variant="caption" mono tone="tertiary">
                            Since {unixAgo(project.since, now)}
                        </Text>
                    ) : null}

                    <View style={styles.shareGrid}>
                        <View style={styles.shareCol}>
                            <Text variant="micro" tone="tertiary">
                                CPU
                            </Text>
                            <ShareLine value={formatCores(projectCpuVal)} serverPct={project.cpuServerPct} usedPct={project.cpuUsedPct} />
                        </View>
                        <View style={styles.shareCol}>
                            <Text variant="micro" tone="tertiary">
                                Memory
                            </Text>
                            <ShareLine value={formatBytes(projectMemVal)} serverPct={project.memServerPct} usedPct={project.memUsedPct} />
                        </View>
                    </View>

                    <View style={styles.linkRow}>
                        {project.monitorId ? (
                            <Button
                                variant="secondary"
                                label="Uptime monitor"
                                icon={<Pulse size={16} color={t.text} />}
                                onPress={() => router.push({ pathname: "/monitor/[id]", params: { id: String(project.monitorId) } })}
                                style={styles.linkBtn}
                            />
                        ) : null}
                        {project.errorProjectId ? (
                            <Button
                                variant="secondary"
                                label={project.errorProjectName || "Error issues"}
                                icon={<Bug size={16} color={t.text} />}
                                onPress={() =>
                                    router.push({
                                        pathname: "/(tabs)/errors",
                                        params: { projectId: String(project.errorProjectId), nonce: String(++navNonce) },
                                    })
                                }
                                style={styles.linkBtn}
                            />
                        ) : null}
                    </View>

                    {isAdmin ? (
                        <View style={styles.linkRow}>
                            <Button
                                variant="secondary"
                                label="Edit rules"
                                icon={<PencilSimple size={16} color={t.text} />}
                                onPress={() => setRulesOpen(true)}
                                style={styles.linkBtn}
                            />
                            <Button
                                variant="danger"
                                label="Delete"
                                icon={<Trash size={16} color={t.downText} />}
                                onPress={confirmDelete}
                                style={styles.linkBtn}
                            />
                        </View>
                    ) : null}
                </Card>

                <RangePicker value={range} onChange={setRange} />

                <UsageAreaChart
                    title="CPU"
                    caption="Processor time this project uses. 1 core is one fully busy processor core."
                    points={cpuPoints}
                    unit="cores"
                    loading={seriesLoading}
                    error={seriesError}
                    onRetry={() => void loadCharts()}
                />
                <UsageAreaChart
                    title="Memory"
                    caption="Memory this project is holding right now."
                    points={memPoints}
                    unit="bytes"
                    loading={seriesLoading}
                    error={seriesError}
                    onRetry={() => void loadCharts()}
                />
                <UsageAreaChart
                    title="Disk I/O"
                    caption="Data this project reads from and writes to disk per second."
                    points={ioPoints}
                    unit="rate"
                    loading={seriesLoading}
                    error={seriesError}
                    onRetry={() => void loadCharts()}
                />
                <UsageAreaChart
                    title="Network in and out"
                    caption="Data this project sends and receives per second."
                    points={netPoints}
                    unit="rate"
                    emptyText="Network per project is not recorded on this server"
                    loading={seriesLoading}
                    error={seriesError}
                    onRetry={() => void loadCharts()}
                />

                <View style={styles.sectionHead}>
                    <Text variant="headline" weight="medium">
                        Apps
                    </Text>
                    {isAdmin ? (
                        <Button
                            variant="secondary"
                            label="Add app"
                            icon={<Plus size={15} color={t.text} />}
                            onPress={() => {
                                setEditingApp(null);
                                setAppModalOpen(true);
                            }}
                        />
                    ) : null}
                </View>

                {apps.length === 0 ? (
                    <Card style={styles.emptyApps}>
                        <Text variant="caption" tone="secondary">
                            Split this project into apps (e.g. Web, API, Worker) to inspect each service on its own.
                        </Text>
                    </Card>
                ) : (
                    <View style={styles.appsList}>
                        {apps.map((app) => (
                            <AppRow
                                key={app.id}
                                app={app}
                                selectable
                                selected={activeAppFilter === app.id}
                                onSelect={(id) => setActiveAppFilter((curr) => (curr === id ? null : id))}
                                onEdit={isAdmin ? (target) => {
                                    setEditingApp(target);
                                    setAppModalOpen(true);
                                } : undefined}
                            />
                        ))}
                        {other ? (
                            <Pressable
                                accessibilityRole="button"
                                accessibilityState={{ selected: activeAppFilter === "other" }}
                                onPress={() => setActiveAppFilter((curr) => (curr === "other" ? null : "other"))}
                            >
                                <Card
                                    style={[
                                        styles.otherCard,
                                        activeAppFilter === "other" ? { borderColor: t.accent, backgroundColor: `${t.accent}14` } : undefined,
                                    ]}
                                >
                                    <View style={styles.otherTop}>
                                        <Text variant="headline" weight="medium">
                                            Other
                                        </Text>
                                        <Text variant="caption" mono tone="secondary">
                                            {other.workloadCount} {other.workloadCount === 1 ? "workload" : "workloads"}
                                        </Text>
                                    </View>
                                    <View style={styles.shareGrid}>
                                        <View style={styles.shareCol}>
                                            <Text variant="micro" tone="tertiary">
                                                CPU
                                            </Text>
                                            <ShareLine value={formatCores(other.cpu)} serverPct={other.cpuServerPct} usedPct={other.cpuUsedPct} />
                                        </View>
                                        <View style={styles.shareCol}>
                                            <Text variant="micro" tone="tertiary">
                                                Memory
                                            </Text>
                                            <ShareLine value={formatBytes(other.mem)} serverPct={other.memServerPct} usedPct={other.memUsedPct} />
                                        </View>
                                    </View>
                                </Card>
                            </Pressable>
                        ) : null}
                    </View>
                )}

                {hasApps ? (
                    <View style={styles.section}>
                        <Text variant="headline" weight="medium">
                            Resources by app
                        </Text>
                        <StackedAreaChart
                            title="CPU"
                            caption="Each coloured area is one app. The dashed line is the project total."
                            series={stackedAppCpu.data?.series ?? []}
                            host={stackedAppCpu.data?.host ?? []}
                            capacity={stackedAppCpu.data?.capacity}
                            hostLabel="Project total"
                            metric="cpu"
                            loading={stackedAppCpu.loading}
                            error={stackedAppCpu.error}
                            onRetry={() => void loadAppStacked()}
                        />
                        <StackedAreaChart
                            title="Memory"
                            caption="Memory in use by each app. The dashed line is the project total."
                            series={stackedAppMem.data?.series ?? []}
                            host={stackedAppMem.data?.host ?? []}
                            capacity={stackedAppMem.data?.capacity}
                            hostLabel="Project total"
                            metric="mem"
                            loading={stackedAppMem.loading}
                            error={stackedAppMem.error}
                            onRetry={() => void loadAppStacked()}
                        />
                    </View>
                ) : null}

                {activeAppFilter !== null ? (
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => setActiveAppFilter(null)}
                        style={[styles.filterChip, { backgroundColor: `${t.accent}22`, borderColor: t.accent }]}
                    >
                        <Text variant="caption" weight="medium" tone="accent">
                            Showing: {activeFilterLabel}
                        </Text>
                        <X size={14} color={t.accent} />
                    </Pressable>
                ) : null}

                <Text variant="headline" weight="medium">
                    Events
                </Text>
                <EventTimeline events={filteredEvents} appNames={appNamesMap} onRetry={() => void loadDetails()} />

                <Text variant="headline" weight="medium">
                    Workloads
                </Text>
                <WorkloadList workloads={filteredWorkloads} onRetire={isAdmin ? handleRetire : undefined} onRetry={() => void loadDetails()} />
            </ScrollView>

            <RulesEditorModal
                visible={rulesOpen}
                serverId={serverId}
                project={project}
                hasApps={hasApps}
                onClose={() => setRulesOpen(false)}
                onSaved={() => void refreshAll()}
            />

            <AppEditorModal
                visible={appModalOpen}
                serverId={serverId}
                projectId={projectId}
                app={editingApp}
                apps={apps}
                onClose={() => setAppModalOpen(false)}
                onSaved={() => void refreshAll()}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
    skeletons: { gap: space.md },
    heroCard: { gap: space.md },
    heroTop: { flexDirection: "row", alignItems: "center", gap: space.md },
    heroTitle: { flex: 1, minWidth: 0, gap: 2 },
    shareGrid: { flexDirection: "row", gap: space.md },
    shareCol: { flex: 1, minWidth: 0, gap: 2 },
    linkRow: { flexDirection: "row", gap: space.sm },
    linkBtn: { flex: 1 },
    sectionHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    section: { gap: space.md },
    emptyApps: { padding: space.md },
    appsList: { gap: space.sm },
    otherCard: { gap: space.sm },
    otherTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    filterChip: {
        alignSelf: "flex-start",
        flexDirection: "row",
        alignItems: "center",
        gap: space.xs,
        paddingHorizontal: space.md,
        paddingVertical: 6,
        borderRadius: radius.pill,
        borderWidth: 1,
    },
});
