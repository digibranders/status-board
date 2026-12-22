import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Bug, DotsThree, FolderSimple, Globe, HardDrives, Pulse } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { listProjects } from "@/core/errors/api";
import type { ErrorProject } from "@/core/errors/types";
import { getFleet, getProjectBrands, getServerProjects, setProjectBrands } from "@/core/servers/api";
import {
    buildBrands,
    buildServices,
    emptyBrandConfig,
    UNGROUPED_ID,
    type BrandConfig,
    type BrandServiceRow,
} from "@/core/servers/brands";
import { formatBytes, formatCores, formatPct } from "@/core/servers/format";
import { buildAllProjects, type UnifiedProject, type UnifiedProjectKind } from "@/core/servers/projects";
import type { FleetServer, ServerProjectsReply } from "@/core/servers/types";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { ProjectIcon } from "@/features/servers/ProjectIcon";
import { StatusPill } from "@/features/servers/StatusPill";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { OptionSheet } from "@/ui/OptionSheet";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

type DetailTab = "services" | "monitors" | "errors" | "servers" | "pages";

const TABS: { value: DetailTab; label: string }[] = [
    { value: "services", label: "Services" },
    { value: "monitors", label: "Monitors" },
    { value: "errors", label: "Errors" },
    { value: "servers", label: "Servers" },
    { value: "pages", label: "Pages" },
];

const TAB_TO_KIND: Record<Exclude<DetailTab, "services">, UnifiedProjectKind> = {
    monitors: "uptime",
    errors: "errors",
    servers: "server",
    pages: "status-page",
};

let navNonce = 0;

export default function BrandDetailScreen() {
    const { isAdmin } = usePermissions();
    const { id } = useLocalSearchParams<{ id: string }>();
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
    const [brandConfig, setBrandConfig] = useState<BrandConfig>(emptyBrandConfig());
    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [tab, setTab] = useState<DetailTab>("services");

    const [moveRow, setMoveRow] = useState<BrandServiceRow | null>(null);
    const [newBrandRow, setNewBrandRow] = useState<BrandServiceRow | null>(null);
    const [newBrandName, setNewBrandName] = useState("");
    const [savingBrand, setSavingBrand] = useState(false);

    const loadGate = useRef(0);
    const hasLoaded = useRef(false);

    const load = useCallback(async () => {
        const attempt = ++loadGate.current;
        const [fleetRes, errRes, cfgRes] = await Promise.allSettled([
            getFleet(request),
            listProjects(request),
            getProjectBrands(request),
        ]);
        if (attempt !== loadGate.current) {
            return;
        }

        if (fleetRes.status === "fulfilled") {
            setFleetServers(fleetRes.value.servers);
            const detailResults = await Promise.allSettled(
                fleetRes.value.servers.map(async (srv) => ({ id: srv.id, reply: await getServerProjects(request, srv.id) }))
            );
            if (attempt !== loadGate.current) {
                return;
            }
            const next: Record<number, ServerProjectsReply> = {};
            for (const res of detailResults) {
                if (res.status === "fulfilled") {
                    next[res.value.id] = res.value.reply;
                }
            }
            setServerDetails(next);
        }
        if (errRes.status === "fulfilled") {
            setErrorProjects(errRes.value);
        }
        if (cfgRes.status === "fulfilled") {
            setBrandConfig(cfgRes.value);
        }

        if (fleetRes.status === "rejected" && errRes.status === "rejected") {
            setError(messageOf(fleetRes.reason));
        } else {
            setError(null);
        }
        hasLoaded.current = true;
        setLoading(false);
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
            if (hasLoaded.current) {
                void load();
            }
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

    const brandResult = useMemo(() => buildBrands(built.projects, brandConfig), [built.projects, brandConfig]);

    const brand = useMemo(() => {
        if (id === UNGROUPED_ID) {
            return brandResult.ungrouped;
        }
        return brandResult.brands.find((b) => b.id === id) ?? null;
    }, [brandResult, id]);

    const otherBrands = useMemo(
        () => brandResult.brands.filter((b) => b.id !== brand?.id),
        [brand?.id, brandResult.brands]
    );

    const services = useMemo(() => buildServices(brand), [brand]);

    const serverUseLabel = useMemo(() => {
        if (!brand) {
            return "—";
        }
        const serverItems = brand.items.filter((i) => i.kind === "server" && i.metricsAvailable);
        if (serverItems.length === 0) {
            return "—";
        }
        const totalCpu = serverItems.reduce((sum, i) => sum + (i.cpu ?? 0), 0);
        const totalMem = serverItems.reduce((sum, i) => sum + (i.mem ?? 0), 0);
        if (totalCpu > 0) {
            return formatCores(totalCpu);
        }
        return totalMem > 0 ? formatBytes(totalMem) : "—";
    }, [brand]);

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

    async function assignRowToBrand(row: BrandServiceRow, targetName: string) {
        const prev = brandConfig;
        const nextAssignments = { ...brandConfig.assignments };
        for (const it of row.items) {
            nextAssignments[it.key] = targetName;
        }
        const next: BrandConfig = { ...brandConfig, assignments: nextAssignments };
        setBrandConfig(next);
        try {
            const saved = await setProjectBrands(request, next);
            setBrandConfig(saved);
        } catch (e) {
            setBrandConfig(prev);
            setError(messageOf(e));
        }
    }

    async function resetRowAssignment(row: BrandServiceRow) {
        const prev = brandConfig;
        const nextAssignments = { ...brandConfig.assignments };
        for (const it of row.items) {
            delete nextAssignments[it.key];
        }
        const next: BrandConfig = { ...brandConfig, assignments: nextAssignments };
        setBrandConfig(next);
        try {
            const saved = await setProjectBrands(request, next);
            setBrandConfig(saved);
        } catch (e) {
            setBrandConfig(prev);
            setError(messageOf(e));
        }
    }

    async function submitNewBrand() {
        const trimmed = newBrandName.trim();
        if (!trimmed || !newBrandRow) {
            return;
        }
        setSavingBrand(true);
        await assignRowToBrand(newBrandRow, trimmed);
        setSavingBrand(false);
        setNewBrandRow(null);
        setNewBrandName("");
    }

    const moveOptions = useMemo(() => {
        if (!moveRow) {
            return [];
        }
        const hasExplicit = moveRow.items.some((it) => Object.prototype.hasOwnProperty.call(brandConfig.assignments, it.key));
        const opts: { value: string; label: string }[] = otherBrands.map((b) => ({
            value: `brand:${b.name}`,
            label: `Move to ${b.name}`,
        }));
        opts.push({ value: "new", label: "Move to new project..." });
        if (brand?.id !== UNGROUPED_ID) {
            opts.push({ value: "ungroup", label: "Remove from group (Ungrouped)" });
        }
        if (hasExplicit) {
            opts.push({ value: "reset", label: "Reset to automatic grouping" });
        }
        return opts;
    }, [brand?.id, brandConfig.assignments, moveRow, otherBrands]);

    function handleMoveChoice(choice: string) {
        if (!moveRow) {
            return;
        }
        const target = moveRow;
        setMoveRow(null);
        if (choice === "new") {
            setNewBrandName("");
            setNewBrandRow(target);
        } else if (choice === "ungroup") {
            void assignRowToBrand(target, "");
        } else if (choice === "reset") {
            void resetRowAssignment(target);
        } else if (choice.startsWith("brand:")) {
            void assignRowToBrand(target, choice.slice(6));
        }
    }

    if (loading && !brand) {
        return (
            <Screen padded={false} edges={["top", "bottom"]}>
                <Header title="Project" />
                <View style={styles.skeletons}>
                    <Skeleton height={110} />
                    <Skeleton height={72} />
                    <Skeleton height={140} />
                </View>
            </Screen>
        );
    }

    if (!brand) {
        return (
            <Screen padded={false} edges={["top", "bottom"]}>
                <Header title="Project" />
                <EmptyState icon={FolderSimple} title="Project not found" description="No matching services were found for this project.">
                    <Button label="Back to projects" onPress={() => router.back()} />
                </EmptyState>
            </Screen>
        );
    }

    const kindItems = tab === "services" ? [] : brand.items.filter((i) => i.kind === TAB_TO_KIND[tab]);
    const listData: (BrandServiceRow | UnifiedProject)[] = tab === "services" ? services : kindItems;

    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header title={brand.name} />

            <FlatList
                data={listData}
                keyExtractor={(entry) => entry.key}
                refreshing={refreshing}
                onRefresh={async () => {
                    setRefreshing(true);
                    await load();
                    setRefreshing(false);
                }}
                contentContainerStyle={styles.list}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <ConnectionBanner />
                        <Card tint={brand.downCount > 0 ? "down" : undefined} style={styles.heroCard}>
                            <View style={styles.heroTop}>
                                <ProjectIcon url={brand.iconUrl} name={brand.name} size="lg" />
                                <View style={styles.heroText}>
                                    <Text variant="title" weight="medium" numberOfLines={1}>
                                        {brand.name}
                                    </Text>
                                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                                        {services.length === 1 ? "1 service" : `${services.length} services`}
                                        {brand.serverNames.length > 0 ? ` · ${brand.serverNames.join(", ")}` : ""}
                                    </Text>
                                </View>
                                <StatusPill status={brand.status} />
                            </View>
                        </Card>

                        <View style={styles.tiles}>
                            <Card style={styles.tile}>
                                <Text variant="micro" tone="tertiary">
                                    Services
                                </Text>
                                <Text variant="headline" weight="medium" mono>
                                    {services.length}
                                </Text>
                            </Card>
                            <Card style={styles.tile}>
                                <Text variant="micro" tone="tertiary">
                                    Attention
                                </Text>
                                <Text
                                    variant="headline"
                                    weight="medium"
                                    mono
                                    tone={brand.downCount > 0 ? "down" : brand.attentionCount > 0 ? "warn" : "primary"}
                                >
                                    {brand.attentionCount}
                                </Text>
                            </Card>
                            <Card style={styles.tile}>
                                <Text variant="micro" tone="tertiary">
                                    Unresolved
                                </Text>
                                <Text variant="headline" weight="medium" mono tone={brand.unresolved > 0 ? "warn" : "primary"}>
                                    {brand.unresolved}
                                </Text>
                            </Card>
                            <Card style={styles.tile}>
                                <Text variant="micro" tone="tertiary">
                                    Server use
                                </Text>
                                <Text variant="headline" weight="medium" mono>
                                    {serverUseLabel}
                                </Text>
                            </Card>
                        </View>

                        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                            {TABS.map((opt) => {
                                const selected = tab === opt.value;
                                return (
                                    <Pressable
                                        key={opt.value}
                                        accessibilityRole="button"
                                        accessibilityState={{ selected }}
                                        onPress={() => setTab(opt.value)}
                                        style={[
                                            styles.tabPill,
                                            {
                                                borderColor: selected ? t.primaryFill : t.line,
                                                backgroundColor: selected ? t.primaryFill : "transparent",
                                            },
                                        ]}
                                    >
                                        <Text
                                            variant="caption"
                                            weight={selected ? "medium" : "regular"}
                                            tone={selected ? "onPrimary" : "secondary"}
                                        >
                                            {opt.label}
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
                    if ("items" in item) {
                        const row = item;
                        const primary = row.uptime ?? row.errors ?? row.server ?? row.statusPage;
                        return (
                            <View style={styles.itemWrap}>
                                <Card tint={row.status === "down" ? "down" : undefined} style={styles.card}>
                                    <View style={styles.cardHead}>
                                        <Pressable
                                            accessibilityRole="button"
                                            onPress={() => primary && openItem(primary)}
                                            style={styles.serviceTitleWrap}
                                        >
                                            <Text variant="headline" weight="medium" numberOfLines={1}>
                                                {row.name}
                                            </Text>
                                            {primary?.reason && row.status !== "up" ? (
                                                <Text variant="caption" tone={row.status === "down" ? "down" : "warn"} numberOfLines={1}>
                                                    {primary.reason}
                                                </Text>
                                            ) : null}
                                        </Pressable>
                                        <StatusPill status={row.status} />
                                        {isAdmin ? (
                                            <Pressable
                                                accessibilityRole="button"
                                                accessibilityLabel={`Move ${row.name}`}
                                                hitSlop={8}
                                                onPress={() => setMoveRow(row)}
                                                style={[styles.moveBtn, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                                            >
                                                <DotsThree size={18} color={t.textSecondary} weight="bold" />
                                            </Pressable>
                                        ) : null}
                                    </View>

                                    <View style={styles.serviceFacts}>
                                        {row.uptime ? (
                                            <Pressable
                                                accessibilityRole="button"
                                                onPress={() => openItem(row.uptime!)}
                                                style={[styles.linkPill, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                                            >
                                                <Pulse size={13} color={t.accent} />
                                                <Text variant="caption" mono>
                                                    {row.uptime.uptime24h !== null && row.uptime.uptime24h !== undefined
                                                        ? `${row.uptime.uptime24h}%`
                                                        : row.uptime.monitorType ?? "Monitor"}
                                                </Text>
                                            </Pressable>
                                        ) : null}
                                        {row.errors ? (
                                            <Pressable
                                                accessibilityRole="button"
                                                onPress={() => openItem(row.errors!)}
                                                style={[
                                                    styles.linkPill,
                                                    {
                                                        borderColor: t.line,
                                                        backgroundColor: (row.errors.unresolved ?? 0) > 0 ? t.warnTint : t.surfaceHigh,
                                                    },
                                                ]}
                                            >
                                                <Bug size={13} color={(row.errors.unresolved ?? 0) > 0 ? t.warnText : t.textSecondary} />
                                                <Text variant="caption" mono tone={(row.errors.unresolved ?? 0) > 0 ? "warn" : "secondary"}>
                                                    {row.errors.unresolved ?? 0} unresolved
                                                </Text>
                                            </Pressable>
                                        ) : null}
                                        {row.server ? (
                                            <Pressable
                                                accessibilityRole="button"
                                                onPress={() => openItem(row.server!)}
                                                style={[styles.linkPill, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                                            >
                                                <HardDrives size={13} color={t.textSecondary} />
                                                <Text variant="caption" mono tone="secondary">
                                                    {row.server.metricsAvailable
                                                        ? `${formatCores(row.server.cpu)} · ${formatPct(
                                                              row.server.hostCpu ? ((row.server.cpu ?? 0) / row.server.hostCpu) * 100 : null
                                                          )}`
                                                        : row.server.serverName || "Server"}
                                                </Text>
                                            </Pressable>
                                        ) : null}
                                        {row.statusPage ? (
                                            <Pressable
                                                accessibilityRole="button"
                                                onPress={() => openItem(row.statusPage!)}
                                                style={[styles.linkPill, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                                            >
                                                <Globe size={13} color={t.textSecondary} />
                                                <Text variant="caption" mono tone="secondary">
                                                    /{row.statusPage.slug}
                                                </Text>
                                            </Pressable>
                                        ) : null}
                                    </View>
                                </Card>
                            </View>
                        );
                    }

                    const unified = item;
                    return (
                        <Pressable accessibilityRole="button" onPress={() => openItem(unified)} style={styles.itemWrap}>
                            <Card tint={unified.status === "down" ? "down" : undefined} style={styles.card}>
                                <View style={styles.cardHead}>
                                    <View style={styles.serviceTitleWrap}>
                                        <Text variant="headline" weight="medium" numberOfLines={1}>
                                            {unified.name}
                                        </Text>
                                        <Text variant="caption" tone="tertiary" mono numberOfLines={1}>
                                            {unified.kind === "server"
                                                ? `${unified.serverName} · ${formatCores(unified.cpu)} · ${formatBytes(unified.mem)}`
                                                : unified.kind === "errors"
                                                  ? `${unified.unresolved ?? 0} unresolved · ${unified.events ?? 0} events`
                                                  : unified.kind === "uptime"
                                                    ? unified.uptime24h !== null && unified.uptime24h !== undefined
                                                        ? `${unified.uptime24h}% 24h uptime`
                                                        : unified.monitorType ?? "Monitor"
                                                    : `/status/${unified.slug}`}
                                        </Text>
                                    </View>
                                    <StatusPill status={unified.status} />
                                </View>
                            </Card>
                        </Pressable>
                    );
                }}
                ListEmptyComponent={
                    <EmptyState icon={FolderSimple} title="Nothing in this category" description="No resources of this type belong to this project yet." />
                }
            />

            <OptionSheet
                visible={moveRow !== null}
                title={moveRow ? `Organize ${moveRow.name}` : "Organize service"}
                options={moveOptions}
                value=""
                onSelect={handleMoveChoice}
                onClose={() => setMoveRow(null)}
            />

            <Modal visible={newBrandRow !== null} transparent animationType="fade" onRequestClose={() => setNewBrandRow(null)} statusBarTranslucent>
                <View style={styles.modalBackdrop}>
                    <SafeAreaView style={[styles.modalCard, { backgroundColor: t.surface, borderColor: t.line }]} edges={["bottom"]}>
                        <Text variant="headline" weight="medium">
                            Move to new project group
                        </Text>
                        <Text variant="caption" tone="secondary">
                            {newBrandRow ? `Services with this group name will appear together alongside ${newBrandRow.name}.` : ""}
                        </Text>
                        <Field
                            label="Project group name"
                            placeholder="e.g. Acme Cloud"
                            value={newBrandName}
                            onChangeText={setNewBrandName}
                            maxLength={60}
                            autoFocus
                        />
                        <View style={styles.modalActions}>
                            <View style={styles.modalBtn}>
                                <Button variant="secondary" label="Cancel" onPress={() => setNewBrandRow(null)} />
                            </View>
                            <View style={styles.modalBtn}>
                                <Button
                                    label="Save"
                                    onPress={() => void submitNewBrand()}
                                    loading={savingBrand}
                                    disabled={!newBrandName.trim()}
                                />
                            </View>
                        </View>
                    </SafeAreaView>
                </View>
            </Modal>
        </Screen>
    );
}

const styles = StyleSheet.create({
    skeletons: { padding: space.lg, gap: space.md },
    list: { paddingBottom: space.xxl },
    header: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.md, gap: space.md },
    heroCard: { gap: space.sm },
    heroTop: { flexDirection: "row", alignItems: "center", gap: space.md },
    heroText: { flex: 1, minWidth: 0, gap: 2 },
    tiles: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    tile: { flexGrow: 1, flexBasis: "46%", padding: space.md, gap: 2 },
    chips: { gap: space.xs },
    tabPill: { minHeight: 32, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
    itemWrap: { paddingHorizontal: space.lg, marginBottom: space.md },
    card: { gap: space.sm },
    cardHead: { flexDirection: "row", alignItems: "center", gap: space.sm },
    serviceTitleWrap: { flex: 1, minWidth: 0, gap: 2 },
    moveBtn: { width: 32, height: 32, borderRadius: radius.control, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center" },
    serviceFacts: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    linkPill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        paddingHorizontal: 9,
        paddingVertical: 5,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
    },
    modalBackdrop: { flex: 1, justifyContent: "center", padding: space.lg, backgroundColor: "rgba(0,0,0,0.6)" },
    modalCard: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.lg, gap: space.md },
    modalActions: { flexDirection: "row", gap: space.sm },
    modalBtn: { flex: 1 },
});
