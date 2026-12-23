import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { ArrowCircleUp, FolderSimple, HardDrives, ListBullets, Plus, Warning } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, Modal, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import {
    deleteServer,
    getServer,
    getServerProjects,
    getServerSeries,
    getServerStacked,
    renameServer,
    rotateServerToken,
} from "@/core/servers/api";
import {
    formatBytes,
    formatCores,
    formatServerDuration,
    groupSoftware,
    sortProjects,
    unixAgo,
} from "@/core/servers/format";
import type {
    SeriesPoint,
    ServerDetail,
    ServerProjectsReply,
    ServerStackedReply,
    TimeRange,
} from "@/core/servers/types";
import { CodeBlock } from "@/features/errors/CodeBlock";
import { GithubConnection } from "@/features/runners/GithubConnection";
import { Findings } from "@/features/servers/Findings";
import { ProjectCard } from "@/features/servers/ProjectCard";
import { RangePicker } from "@/features/servers/RangePicker";
import { RulesEditorModal } from "@/features/servers/RulesEditorModal";
import { ShareLine } from "@/features/servers/ShareLine";
import { Sparkline } from "@/features/servers/Sparkline";
import { StackedAreaChart } from "@/features/servers/StackedAreaChart";
import { StatusPill } from "@/features/servers/StatusPill";
import { UsageAreaChart } from "@/features/servers/UsageAreaChart";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

type TabKey = "overview" | "projects" | "software" | "settings";

export default function ServerDetailScreen() {
    const { isAdmin } = usePermissions();
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow();
    const request = useApp((s) => s.request);
    const serversVersion = useApp((s) => s.serversVersion);
    const lastChangedServerId = useApp((s) => s.lastChangedServerId);

    const { id, tab: paramTab } = useLocalSearchParams<{ id: string; tab?: string }>();
    const serverId = Number(id);
    const validId = Number.isInteger(serverId) && serverId > 0;

    const [pickedTab, setTab] = useState<TabKey>(paramTab === "projects" ? "projects" : "overview");
    const [range, setRange] = useState<TimeRange>("24h");
    const [server, setServer] = useState<ServerDetail | null>(null);
    // A runner machine runs jobs for repos, it hosts no projects to group
    const isRunner = server?.runnerName != null;
    const tab = isRunner && pickedTab === "projects" ? "overview" : pickedTab;
    const [pageLoading, setPageLoading] = useState(true);
    const [pageError, setPageError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    const [stackedCpu, setStackedCpu] = useState<{ loading: boolean; error: string; data: ServerStackedReply | null }>({
        loading: true,
        error: "",
        data: null,
    });
    const [stackedMem, setStackedMem] = useState<{ loading: boolean; error: string; data: ServerStackedReply | null }>({
        loading: true,
        error: "",
        data: null,
    });
    const [hostSeries, setHostSeries] = useState<{ loading: boolean; error: string; points: SeriesPoint[] }>({
        loading: true,
        error: "",
        points: [],
    });
    const [projectsState, setProjectsState] = useState<{ loading: boolean; error: string; reply: ServerProjectsReply | null }>({
        loading: true,
        error: "",
        reply: null,
    });

    const [createProjectOpen, setCreateProjectOpen] = useState(false);
    const [renameInput, setRenameInput] = useState("");
    const [renameDirty, setRenameDirty] = useState(false);
    const [renaming, setRenaming] = useState(false);
    const [renameMsg, setRenameMsg] = useState<string | null>(null);
    const overviewReqRef = useRef(0);
    const projectsReqRef = useRef(0);

    const [rotatedToken, setRotatedToken] = useState<string | null>(null);
    const [rotating, setRotating] = useState(false);
    const [deleteOpen, setDeleteOpen] = useState(false);
    const [deleteConfirm, setDeleteConfirm] = useState("");
    const [deleting, setDeleting] = useState(false);
    const [settingsError, setSettingsError] = useState<string | null>(null);

    const loadServer = useCallback(async () => {
        if (!validId) {
            return;
        }
        try {
            const srv = await getServer(request, serverId);
            setServer(srv);
            if (!renameDirty) {
                setRenameInput(srv.name);
            }
            setPageError(null);
        } catch (e) {
            setPageError(messageOf(e));
        } finally {
            setPageLoading(false);
        }
    }, [request, serverId, validId, renameDirty]);

    const loadOverview = useCallback(async () => {
        if (!validId) {
            return;
        }
        const reqId = ++overviewReqRef.current;
        setStackedCpu((s) => ({ ...s, loading: s.data === null, error: "" }));
        setStackedMem((s) => ({ ...s, loading: s.data === null, error: "" }));
        setHostSeries((s) => ({ ...s, loading: s.points.length === 0, error: "" }));

        const [cpuRes, memRes, hostRes] = await Promise.allSettled([
            getServerStacked(request, serverId, { range, metric: "cpu", by: "project" }),
            getServerStacked(request, serverId, { range, metric: "mem", by: "project" }),
            getServerSeries(request, serverId, { scope: 0, range }),
        ]);
        if (reqId !== overviewReqRef.current) {
            return;
        }

        setStackedCpu(
            cpuRes.status === "fulfilled"
                ? { loading: false, error: "", data: cpuRes.value }
                : { loading: false, error: messageOf(cpuRes.reason), data: null }
        );
        setStackedMem(
            memRes.status === "fulfilled"
                ? { loading: false, error: "", data: memRes.value }
                : { loading: false, error: messageOf(memRes.reason), data: null }
        );
        setHostSeries(
            hostRes.status === "fulfilled"
                ? { loading: false, error: "", points: hostRes.value.points }
                : { loading: false, error: messageOf(hostRes.reason), points: [] }
        );
    }, [request, serverId, validId, range]);

    const loadProjects = useCallback(async () => {
        if (!validId) {
            return;
        }
        const reqId = ++projectsReqRef.current;
        setProjectsState((s) => ({ ...s, loading: s.reply === null, error: "" }));
        try {
            const reply = await getServerProjects(request, serverId);
            if (reqId === projectsReqRef.current) {
                setProjectsState({ loading: false, error: "", reply });
            }
        } catch (e) {
            if (reqId === projectsReqRef.current) {
                setProjectsState({ loading: false, error: messageOf(e), reply: null });
            }
        }
    }, [request, serverId, validId]);

    const refreshAll = useCallback(async () => {
        await Promise.all([loadServer(), loadOverview(), loadProjects()]);
    }, [loadServer, loadOverview, loadProjects]);

    useFocusEffect(
        useCallback(() => {
            void refreshAll();
        }, [refreshAll])
    );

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

    const diskPoints = useMemo(
        () =>
            hostSeries.points.map((pt) => {
                const valid = Number.isFinite(pt.diskUsed) && Number.isFinite(pt.diskTotal) && (pt.diskTotal ?? 0) > 0;
                return {
                    ts: pt.ts,
                    value: valid ? Math.max(0, Math.min(100, ((pt.diskUsed ?? 0) / (pt.diskTotal ?? 1)) * 100)) : null,
                };
            }),
        [hostSeries.points]
    );

    const networkPoints = useMemo(
        () =>
            hostSeries.points.map((pt) => {
                const rx = Number.isFinite(pt.netRx) ? pt.netRx : null;
                const tx = Number.isFinite(pt.netTx) ? pt.netTx : null;
                return { ts: pt.ts, value: rx === null && tx === null ? null : (rx ?? 0) + (tx ?? 0) };
            }),
        [hostSeries.points]
    );

    const loadPoints = useMemo(
        () => hostSeries.points.map((pt) => ({ ts: pt.ts, value: Number.isFinite(pt.load1) ? pt.load1 : null })),
        [hostSeries.points]
    );

    const sortedProjects = useMemo(
        () => sortProjects(projectsState.reply?.projects ?? [], projectsState.reply?.hostCpu ?? 0),
        [projectsState.reply]
    );

    const software = useMemo(() => groupSoftware(server?.software ?? []), [server?.software]);

    async function handleRename() {
        const trimmed = renameInput.trim();
        if (!trimmed || !server || trimmed === server.name) {
            return;
        }
        setRenaming(true);
        setRenameMsg(null);
        setSettingsError(null);
        try {
            await renameServer(request, serverId, trimmed);
            setServer((s) => (s ? { ...s, name: trimmed } : s));
            setRenameDirty(false);
            setRenameMsg("Server renamed.");
        } catch (e) {
            setSettingsError(messageOf(e));
        } finally {
            setRenaming(false);
        }
    }

    function confirmRotateToken() {
        Alert.alert(
            "Rotate agent token?",
            "The current token stops working immediately. Update the agent configuration on your server with the new token.",
            [
                { text: "Cancel", style: "cancel" },
                {
                    text: "Rotate token",
                    style: "destructive",
                    onPress: () => {
                        setRotating(true);
                        setSettingsError(null);
                        void rotateServerToken(request, serverId)
                            .then((token) => setRotatedToken(token))
                            .catch((e: unknown) => setSettingsError(messageOf(e)))
                            .finally(() => setRotating(false));
                    },
                },
            ]
        );
    }

    async function handleDelete() {
        if (!server || deleteConfirm.trim() !== server.name) {
            return;
        }
        setDeleting(true);
        setSettingsError(null);
        try {
            await deleteServer(request, serverId);
            setDeleteOpen(false);
            router.back();
        } catch (e) {
            setSettingsError(messageOf(e));
            setDeleting(false);
        }
    }

    if (pageLoading) {
        return (
            <Screen edges={["top", "bottom"]}>
                <Header title="Server" />
                <View style={styles.skeletons}>
                    <Skeleton height={80} />
                    <Skeleton height={180} />
                    <Skeleton height={180} />
                </View>
            </Screen>
        );
    }

    if (pageError || !server) {
        return (
            <Screen edges={["top", "bottom"]}>
                <Header title="Server" />
                <EmptyState icon={HardDrives} title="Failed to load server" description={pageError ?? "Server not found"}>
                    <Button label="Try again" variant="secondary" onPress={() => void refreshAll()} />
                </EmptyState>
            </Screen>
        );
    }

    const facts = server.facts ?? {};
    const hasUpdate = Boolean(server.agentVersion && server.latestAgentVersion && server.agentVersion !== server.latestAgentVersion);
    const unassigned = projectsState.reply?.unassigned;
    const cpuCount = facts.cpu_count;
    const loadCaption =
        typeof cpuCount === "number" && cpuCount > 0
            ? `1.0 equals one fully busy core (${cpuCount} ${cpuCount === 1 ? "core" : "cores"} on this server).`
            : "1.0 equals one fully busy processor core.";

    const systemRows: { label: string; value: string; badge?: string }[] = [];
    if (facts.os) {
        systemRows.push({ label: "OS", value: facts.os });
    }
    if (facts.kernel) {
        systemRows.push({ label: "Kernel", value: facts.kernel });
    }
    if (facts.arch) {
        systemRows.push({ label: "Architecture", value: facts.arch });
    }
    if (typeof facts.cpu_count === "number") {
        systemRows.push({ label: "CPU cores", value: String(facts.cpu_count) });
    }
    if (typeof facts.mem_total === "number") {
        systemRows.push({ label: "Memory", value: formatBytes(facts.mem_total) });
    }
    if (server.agentVersion) {
        systemRows.push({ label: "Agent", value: server.agentVersion, badge: hasUpdate ? "Update available" : undefined });
    }

    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header title={server.name} />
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
                <Card tint={server.status === "down" ? "down" : undefined} style={styles.summaryCard}>
                    <View style={styles.summaryTop}>
                        <StatusPill status={server.status} />
                        {server.lastSeen ? (
                            <Text variant="caption" mono tone="tertiary">
                                Last seen {unixAgo(server.lastSeen, now)}
                            </Text>
                        ) : null}
                    </View>
                    <View style={styles.factsMeta}>
                        {facts.os ? (
                            <Text variant="caption" mono tone="secondary">
                                {facts.os}
                            </Text>
                        ) : null}
                        {typeof facts.uptime_s === "number" ? (
                            <Text variant="caption" mono tone="secondary">
                                Up {formatServerDuration(facts.uptime_s)}
                            </Text>
                        ) : null}
                        {server.agentVersion ? (
                            <Text variant="caption" mono tone="secondary">
                                Agent {server.agentVersion}
                            </Text>
                        ) : null}
                    </View>
                    {hasUpdate || facts.reboot_required ? (
                        <View style={styles.badges}>
                            {hasUpdate ? (
                                <View style={[styles.badge, { backgroundColor: t.warnTint }]}>
                                    <ArrowCircleUp size={13} color={t.warnText} />
                                    <Text variant="micro" weight="medium" tone="warn">
                                        Agent update available
                                    </Text>
                                </View>
                            ) : null}
                            {facts.reboot_required ? (
                                <View style={[styles.badge, { backgroundColor: t.warnTint }]}>
                                    <Warning size={13} color={t.warnText} weight="fill" />
                                    <Text variant="micro" weight="medium" tone="warn">
                                        Reboot required
                                    </Text>
                                </View>
                            ) : null}
                        </View>
                    ) : null}
                </Card>

                <SegmentedControl
                    label="Server section"
                    options={[
                        { value: "overview", label: "Overview" },
                        ...(isRunner ? [] : [{ value: "projects" as const, label: "Projects" }]),
                        { value: "software", label: "Software" },
                        ...(isAdmin ? [{ value: "settings" as const, label: "Settings" }] : []),
                    ]}
                    value={tab}
                    onChange={setTab}
                />

                {tab === "overview" ? (
                    <View style={styles.section}>
                        {isAdmin && isRunner ? <GithubConnection serverId={serverId} /> : null}
                        <Findings serverId={serverId} />
                        <RangePicker value={range} onChange={setRange} />

                        <Text variant="caption" weight="medium" tone="secondary">
                            Who is using this server
                        </Text>
                        <StackedAreaChart
                            title="CPU"
                            caption="Each coloured area is one project. The dashed line is the whole server."
                            series={stackedCpu.data?.series ?? []}
                            host={stackedCpu.data?.host ?? []}
                            capacity={stackedCpu.data?.capacity}
                            metric="cpu"
                            loading={stackedCpu.loading}
                            error={stackedCpu.error}
                            onRetry={() => void loadOverview()}
                        />
                        <StackedAreaChart
                            title="Memory"
                            caption="Memory in use by each project. The dashed line is the whole server."
                            series={stackedMem.data?.series ?? []}
                            host={stackedMem.data?.host ?? []}
                            capacity={stackedMem.data?.capacity}
                            metric="mem"
                            loading={stackedMem.loading}
                            error={stackedMem.error}
                            onRetry={() => void loadOverview()}
                        />

                        <Text variant="caption" weight="medium" tone="secondary">
                            Host resources
                        </Text>
                        <UsageAreaChart
                            title="Disk used"
                            caption="How full the server's disk is. Above 80% needs attention."
                            points={diskPoints}
                            unit="percent"
                            max={100}
                            loading={hostSeries.loading}
                            error={hostSeries.error}
                            onRetry={() => void loadOverview()}
                        />
                        <UsageAreaChart
                            title="Network in and out"
                            caption="Data the whole server sends and receives per second."
                            points={networkPoints}
                            unit="rate"
                            loading={hostSeries.loading}
                            error={hostSeries.error}
                            onRetry={() => void loadOverview()}
                        />
                        <UsageAreaChart
                            title="Load (1m)"
                            caption={loadCaption}
                            points={loadPoints}
                            unit="number"
                            loading={hostSeries.loading}
                            error={hostSeries.error}
                            onRetry={() => void loadOverview()}
                        />
                    </View>
                ) : null}

                {tab === "projects" ? (
                    <View style={styles.section}>
                        {isAdmin ? (
                            <Button
                                variant="secondary"
                                label="Add project"
                                icon={<Plus size={18} color={t.text} />}
                                onPress={() => setCreateProjectOpen(true)}
                            />
                        ) : null}

                        {projectsState.loading ? (
                            <Skeleton height={160} />
                        ) : projectsState.error ? (
                            <Card style={styles.errCard}>
                                <Text variant="caption" tone="down">
                                    {projectsState.error}
                                </Text>
                                <Button variant="secondary" label="Try again" onPress={() => void loadProjects()} />
                            </Card>
                        ) : sortedProjects.length === 0 ? (
                            <EmptyState
                                icon={FolderSimple}
                                title="No projects yet"
                                description="Group workloads into projects to track status, restarts and resource share."
                            >
                                {isAdmin ? <Button label="Create a project from these" onPress={() => setCreateProjectOpen(true)} /> : null}
                            </EmptyState>
                        ) : (
                            <>
                                {sortedProjects.map((project) => (
                                    <ProjectCard key={project.id} project={project} serverId={server.id} />
                                ))}
                                {unassigned ? (
                                    <Card style={styles.unassigned}>
                                        <View style={styles.unassignedHead}>
                                            <Text variant="headline" weight="medium">
                                                Unassigned
                                            </Text>
                                            <Text variant="caption" mono tone="secondary">
                                                {unassigned.workloadCount} {unassigned.workloadCount === 1 ? "workload" : "workloads"}
                                            </Text>
                                        </View>
                                        {unassigned.spark.length > 0 ? <Sparkline points={unassigned.spark} height={28} /> : null}
                                        <View style={styles.unassignedStats}>
                                            <View style={styles.unassignedStat}>
                                                <Text variant="micro" tone="tertiary">
                                                    CPU
                                                </Text>
                                                <ShareLine
                                                    value={formatCores(unassigned.cpu)}
                                                    serverPct={unassigned.cpuServerPct}
                                                    usedPct={unassigned.cpuUsedPct}
                                                />
                                            </View>
                                            <View style={styles.unassignedStat}>
                                                <Text variant="micro" tone="tertiary">
                                                    Memory
                                                </Text>
                                                <ShareLine
                                                    value={formatBytes(unassigned.mem)}
                                                    serverPct={unassigned.memServerPct}
                                                    usedPct={unassigned.memUsedPct}
                                                />
                                            </View>
                                        </View>
                                        {isAdmin ? <Button variant="secondary" label="Create a project from these" onPress={() => setCreateProjectOpen(true)} /> : null}
                                    </Card>
                                ) : null}
                            </>
                        )}
                    </View>
                ) : null}

                {tab === "software" ? (
                    <View style={styles.section}>
                        {systemRows.length === 0 && software.runtimes.length === 0 && software.containers.length === 0 ? (
                            <EmptyState
                                icon={ListBullets}
                                title="No software information yet"
                                description="The agent sends installed runtimes, packages and container images after its first check."
                            />
                        ) : (
                            <>
                                {systemRows.length > 0 ? (
                                    <View style={styles.swGroup}>
                                        <Text variant="caption" tone="secondary">
                                            System
                                        </Text>
                                        <Card style={styles.swCard}>
                                            {systemRows.map((row) => (
                                                <View key={row.label} style={[styles.swRow, { borderBottomColor: t.line }]}>
                                                    <Text tone="secondary">{row.label}</Text>
                                                    <View style={styles.swRight}>
                                                        <Text mono variant="caption" numberOfLines={1}>
                                                            {row.value}
                                                        </Text>
                                                        {row.badge ? (
                                                            <Text variant="micro" tone="warn">
                                                                {row.badge}
                                                            </Text>
                                                        ) : null}
                                                    </View>
                                                </View>
                                            ))}
                                        </Card>
                                    </View>
                                ) : null}

                                {software.runtimes.length > 0 ? (
                                    <View style={styles.swGroup}>
                                        <Text variant="caption" tone="secondary">
                                            Runtimes
                                        </Text>
                                        <Card style={styles.swCard}>
                                            {software.runtimes.map((item, idx) => (
                                                <View key={`${item.name}-${idx}`} style={[styles.swRow, { borderBottomColor: t.line }]}>
                                                    <Text mono variant="caption" numberOfLines={1} style={styles.swName}>
                                                        {item.name}
                                                    </Text>
                                                    <Text mono variant="caption" tone="secondary">
                                                        {item.version || "-"}
                                                    </Text>
                                                </View>
                                            ))}
                                        </Card>
                                    </View>
                                ) : null}

                                {software.containers.length > 0 ? (
                                    <View style={styles.swGroup}>
                                        <Text variant="caption" tone="secondary">
                                            Containers
                                        </Text>
                                        <Card style={styles.swCard}>
                                            {software.containers.map((item, idx) => (
                                                <View key={`${item.name}-${idx}`} style={[styles.swRow, { borderBottomColor: t.line }]}>
                                                    <Text mono variant="caption" numberOfLines={1} style={styles.swName}>
                                                        {item.name}
                                                    </Text>
                                                    <Text mono variant="caption" tone="secondary">
                                                        {item.version || "-"}
                                                    </Text>
                                                </View>
                                            ))}
                                        </Card>
                                    </View>
                                ) : null}
                            </>
                        )}
                    </View>
                ) : null}

                {tab === "settings" && isAdmin ? (
                    <View style={styles.section}>
                        <Card style={styles.settingCard}>
                            <Text variant="headline" weight="medium">
                                Rename server
                            </Text>
                            <Field
                                label="Server name"
                                value={renameInput}
                                onChangeText={(val) => {
                                    setRenameInput(val);
                                    setRenameDirty(true);
                                    setRenameMsg(null);
                                }}
                                maxLength={100}
                            />
                            {renameMsg ? (
                                <Text variant="caption" tone="up">
                                    {renameMsg}
                                </Text>
                            ) : null}
                            <Button
                                label="Save name"
                                loading={renaming}
                                disabled={!renameInput.trim() || renameInput.trim() === server.name}
                                onPress={() => void handleRename()}
                            />
                        </Card>

                        <Card style={styles.settingCard}>
                            <Text variant="headline" weight="medium">
                                Rotate agent token
                            </Text>
                            <Text variant="caption" tone="secondary">
                                Replaces the current token. Update `/etc/statusboard-agent/env` on the server after rotating.
                            </Text>
                            {rotatedToken ? <CodeBlock title="New agent token (shown once)" code={rotatedToken} /> : null}
                            <Button variant="danger" label="Rotate token" loading={rotating} onPress={confirmRotateToken} />
                        </Card>

                        <Card style={styles.settingCard}>
                            <Text variant="headline" weight="medium" tone="down">
                                Danger zone
                            </Text>
                            <Text variant="caption" tone="secondary">
                                Deletes this server, all its projects, and all metric history.
                            </Text>
                            <Button
                                variant="danger"
                                label="Delete server"
                                onPress={() => {
                                    setDeleteConfirm("");
                                    setDeleteOpen(true);
                                }}
                            />
                        </Card>

                        {settingsError ? (
                            <Text variant="caption" tone="down">
                                {settingsError}
                            </Text>
                        ) : null}
                    </View>
                ) : null}
            </ScrollView>

            <RulesEditorModal
                visible={createProjectOpen}
                serverId={server.id}
                project={null}
                onClose={() => setCreateProjectOpen(false)}
                onSaved={() => void refreshAll()}
            />

            <Modal visible={deleteOpen} transparent animationType="fade" onRequestClose={() => setDeleteOpen(false)}>
                <View style={styles.modalBackdrop}>
                    <SafeAreaView style={[styles.modalCard, { backgroundColor: t.surface, borderColor: t.line }]}>
                        <Text variant="title" weight="medium">
                            Delete {server.name}?
                        </Text>
                        <Text variant="caption" tone="secondary">
                            Type the server name to permanently delete it and all its history.
                        </Text>
                        <Field
                            label="Server name"
                            placeholder={server.name}
                            value={deleteConfirm}
                            onChangeText={setDeleteConfirm}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        <View style={styles.modalBtns}>
                            <Button variant="secondary" label="Cancel" disabled={deleting} onPress={() => setDeleteOpen(false)} style={styles.modalBtn} />
                            <Button
                                variant="danger"
                                label="Delete"
                                loading={deleting}
                                disabled={deleteConfirm.trim() !== server.name}
                                onPress={() => void handleDelete()}
                                style={styles.modalBtn}
                            />
                        </View>
                    </SafeAreaView>
                </View>
            </Modal>
        </Screen>
    );
}

const styles = StyleSheet.create({
    scroll: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
    skeletons: { gap: space.md },
    summaryCard: { gap: space.sm },
    summaryTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
    factsMeta: { flexDirection: "row", flexWrap: "wrap", gap: space.md },
    badges: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
    section: { gap: space.md },
    errCard: { gap: space.sm },
    unassigned: { gap: space.md },
    unassignedHead: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    unassignedStats: { flexDirection: "row", gap: space.md },
    unassignedStat: { flex: 1, gap: 2 },
    swGroup: { gap: space.xs },
    swCard: { paddingVertical: 0 },
    swRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 48, borderBottomWidth: StyleSheet.hairlineWidth },
    swName: { flex: 1 },
    swRight: { alignItems: "flex-end", gap: 2 },
    settingCard: { gap: space.md },
    modalBackdrop: { flex: 1, backgroundColor: "rgba(0,0,0,0.6)", justifyContent: "center", padding: space.lg },
    modalCard: { borderRadius: radius.card, borderWidth: 1, padding: space.lg, gap: space.md },
    modalBtns: { flexDirection: "row", gap: space.sm },
    modalBtn: { flex: 1 },
});
