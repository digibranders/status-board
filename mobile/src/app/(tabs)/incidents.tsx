import { useFocusEffect, useRouter, type Href } from "expo-router";
import { CheckCircle, MagnifyingGlass } from "phosphor-react-native";
import { useCallback, useEffect, useRef, useState } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useApp, usePermissions, useRest } from "@/core/app/useApp";
import type { IncidentItem, IncidentState } from "@/core/api/mobileRest";
import { messageOf } from "@/core/errors";
import { incidentHeadline, searchIncidents } from "@/core/incidents";
import { incidentRoute } from "@/core/push/actions";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { createLatestGate } from "@/features/errors/logic";
import { OnCallLine } from "@/features/incidents/OnCallLine";
import { DrawerMenuButton } from "@/features/navigation/DrawerMenuButton";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Field } from "@/ui/Field";
import { formatDuration, parseServerTime, timeAgo } from "@/ui/format";
import { Screen } from "@/ui/Screen";
import { SegmentedControl, type Option } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

const PAGE_SIZE = 50;
const SEARCH_DELAY_MS = 250;

const FILTERS: Option<IncidentState>[] = [
    { value: "all", label: "All" },
    { value: "open", label: "Ongoing" },
    { value: "resolved", label: "Resolved" },
];

export default function IncidentsScreen() {
    const rest = useRest();
    const request = useApp((s) => s.request);
    const outagesVersion = useApp((s) => s.outagesVersion);
    const [searchText, setSearchText] = useState("");
    const [search, setSearch] = useState("");
    const [nextBefore, setNextBefore] = useState<string | null>(null);
    const [loadingMore, setLoadingMore] = useState(false);
    const [gate] = useState(createLatestGate);
    const [filter, setFilter] = useState<IncidentState>("all");
    const [items, setItems] = useState<IncidentItem[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(searchText.trim()), SEARCH_DELAY_MS);
        return () => clearTimeout(timer);
    }, [searchText]);

    const fetchPage = useCallback(
        async (before?: string) => {
            if (search) {
                return searchIncidents(request, { state: filter, search, before, limit: PAGE_SIZE });
            }
            return rest ? rest.listIncidents({ state: filter, before, limit: PAGE_SIZE }) : null;
        },
        [rest, request, filter, search]
    );

    const load = useCallback(async () => {
        const id = gate.next();
        try {
            const page = await fetchPage();
            if (page && gate.isLatest(id)) {
                setError(null);
                setItems(page.incidents);
                setNextBefore(page.nextBefore);
            }
        } catch (e) {
            if (gate.isLatest(id)) {
                setError(messageOf(e));
            }
        }
    }, [fetchPage, gate]);

    async function loadMore() {
        if (!nextBefore || loadingMore) {
            return;
        }
        const id = gate.next();
        setLoadingMore(true);
        try {
            const page = await fetchPage(nextBefore);
            if (page && gate.isLatest(id)) {
                setItems((current) => [...(current ?? []), ...page.incidents]);
                setNextBefore(page.nextBefore);
            }
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setLoadingMore(false);
        }
    }

    const loadedVersion = useRef(outagesVersion);
    useEffect(() => {
        if (loadedVersion.current !== outagesVersion) {
            loadedVersion.current = outagesVersion;
            void load();
        }
    }, [outagesVersion, load]);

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
            <OnCallLine />
            <Field
                label="Search"
                placeholder="Monitor or cause"
                value={searchText}
                onChangeText={setSearchText}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                maxLength={200}
            />
            <SegmentedControl label="Filter incidents" options={FILTERS} value={filter} onChange={setFilter} />
            {error ? (
                <Text tone="down" variant="caption">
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
                    ) : error ? undefined : search || filter !== "all" ? (
                        <EmptyState icon={MagnifyingGlass} title="Nothing matches" description="Change the search or the filter to see more." />
                    ) : (
                        <EmptyState icon={CheckCircle} title="No incidents yet" description="When a monitor goes down it appears here with the cause and how long it lasted." />
                    )
                }
                ListFooterComponent={
                    nextBefore ? <Button variant="secondary" label="Load more" loading={loadingMore} onPress={() => void loadMore()} style={styles.more} /> : undefined
                }
                keyboardShouldPersistTaps="handled"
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
    const slow = item.kind === "slow";
    const openTone = slow ? "warn" : "down";
    const start = parseServerTime(item.startedAt);
    const end = parseServerTime(item.resolvedAt) ?? now;
    const duration = start ? formatDuration((end - start) / 1000) : "";

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.monitorName}, ${incidentHeadline(item, duration)}`}
            onPress={() => router.navigate(incidentRoute(item.incidentKey) as Href)}
            style={[styles.row, { borderBottomColor: t.line, backgroundColor: !open ? "transparent" : slow ? t.warnTint : t.downTint }]}
        >
            <View style={styles.rowTop}>
                <Text variant="headline" weight="medium" numberOfLines={1} style={styles.rowName}>
                    {item.monitorName}
                </Text>
                <Text variant="caption" mono tone={open ? openTone : "secondary"}>
                    {duration}
                </Text>
            </View>
            <Text variant="caption" mono tone={open ? openTone : "tertiary"} numberOfLines={2}>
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
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.md },
    titleRow: { flexDirection: "row", alignItems: "center", gap: space.md },
    title: { flex: 1 },
    more: { margin: space.lg },
    list: { paddingBottom: space.xxl },
    skeletons: { gap: space.sm, paddingHorizontal: space.lg },
    row: { gap: 4, paddingVertical: space.md, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    rowTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    rowName: { flex: 1 },
    ack: { marginTop: space.sm },
});
