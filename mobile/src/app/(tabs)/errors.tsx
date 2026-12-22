import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { Bug, FolderSimple, MagnifyingGlass } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Alert, BackHandler, FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { listIssues, listProjects, setIssueFields, updateIssues } from "@/core/errors/api";
import type { ErrorProject, IgnoreUntil, Issue, IssueAction } from "@/core/errors/types";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { DrawerMenuButton } from "@/features/navigation/DrawerMenuButton";
import { FilterChip } from "@/ui/FilterChip";
import { IssueRow } from "@/features/errors/IssueRow";
import {
    createLatestGate,
    DEFAULT_FILTER,
    HOURS_OPTIONS,
    issuesOfView,
    listFilter,
    sameFilter,
    SORT_OPTIONS,
    STATUS_OPTIONS,
    VIEW_OPTIONS,
    type ListFilterState,
} from "@/features/errors/logic";
import { useSavedViews } from "@/features/errors/SavedViews";
import { TriageSheets, type TriageSheet } from "@/features/errors/TriageSheets";
import { useErrorPeople } from "@/features/errors/useErrorPeople";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Field } from "@/ui/Field";
import { OptionSheet } from "@/ui/OptionSheet";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

type Sheet = "project" | "environment" | "hours" | "sort" | "assignee" | null;

const SEARCH_DELAY_MS = 250;

export default function ErrorsScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const { projectId: paramProjectId, nonce: paramNonce } = useLocalSearchParams<{ projectId?: string; nonce?: string }>();
    const now = useNow();
    const request = useApp((s) => s.request);
    const errorsVersion = useApp((s) => s.errorsVersion);

    const parsedProjectId = paramProjectId && /^\d+$/.test(paramProjectId) ? Number(paramProjectId) : 0;
    const paramKey = parsedProjectId > 0 ? `${parsedProjectId}:${paramNonce ?? ""}` : "";
    const [lastParamKey, setLastParamKey] = useState(paramKey);
    const [filter, setFilter] = useState<ListFilterState>(() => ({ ...DEFAULT_FILTER, projectId: parsedProjectId }));
    if (paramKey !== lastParamKey) {
        setLastParamKey(paramKey);
        if (parsedProjectId > 0) {
            setFilter((f) => ({ ...f, projectId: parsedProjectId }));
        }
    }
    const [searchText, setSearchText] = useState("");
    const [search, setSearch] = useState("");
    const [sheet, setSheet] = useState<Sheet>(null);
    const [triageSheet, setTriageSheet] = useState<TriageSheet>(null);
    const [loaded, setLoaded] = useState<Issue[] | null>(null);
    const [environments, setEnvironments] = useState<string[]>([]);
    const [projects, setProjects] = useState<ErrorProject[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    const [selected, setSelected] = useState<number[]>([]);
    const [busy, setBusy] = useState(false);
    const [gate] = useState(createLatestGate);

    useEffect(() => {
        const timer = setTimeout(() => setSearch(searchText), SEARCH_DELAY_MS);
        return () => clearTimeout(timer);
    }, [searchText]);

    const { canEdit, isAdmin } = usePermissions();
    const query = useMemo(() => listFilter({ ...filter, search }), [filter, search]);

    const load = useCallback(async () => {
        const id = gate.next();
        try {
            const [result, projectList] = await Promise.all([listIssues(request, query), listProjects(request)]);
            if (!gate.isLatest(id)) {
                return;
            }
            setError(null);
            setLoaded(result.issues);
            setEnvironments(result.environments);
            setProjects(projectList);
            // An issue that left the list must not stay selected and be acted on unseen
            const shown = issuesOfView(result.issues, filter.view);
            setSelected((current) => current.filter((issueId) => shown.some((issue) => issue.id === issueId)));
        } catch (e) {
            if (gate.isLatest(id)) {
                setError(messageOf(e));
            }
        }
    }, [request, query, filter.view, gate]);

    // Reload on a filter change and on coming back to the tab, for example after an issue was resolved on its screen
    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    // And when the server reports a new event
    const loadedVersion = useRef(errorsVersion);
    useEffect(() => {
        if (loadedVersion.current !== errorsVersion) {
            loadedVersion.current = errorsVersion;
            void load();
        }
    }, [errorsVersion, load]);

    // Android back leaves select mode first
    useFocusEffect(
        useCallback(() => {
            if (selected.length === 0) {
                return undefined;
            }
            const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
                setSelected([]);
                return true;
            });
            return () => subscription.remove();
        }, [selected.length])
    );

    async function refresh() {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    }

    function toggle(id: number) {
        setSelected((current) => (current.includes(id) ? current.filter((existing) => existing !== id) : [...current, id]));
    }

    async function run(work: () => Promise<void>) {
        setBusy(true);
        try {
            await work();
            setSelected([]);
            await load();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    const bulk = (action: IssueAction, until?: IgnoreUntil) => run(() => updateIssues(request, selected, action, until));

    function confirmDelete() {
        const count = selected.length;
        Alert.alert(`Delete ${count} ${count === 1 ? "issue" : "issues"}?`, "The issues and their events are deleted. A new occurrence opens a new issue.", [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: () => void bulk("delete") },
        ]);
    }

    // Null on a server without triage, which then shows none of it
    const people = useErrorPeople();
    const personName = (id: string | null | undefined) => people?.find((person) => person.id === id)?.name;
    const savedViews = useSavedViews({ ...filter, search: searchText.trim() }, (next) => {
        setFilter(next);
        setSelected([]);
        setSearchText(next.search);
        setSearch(next.search);
    });
    const issues = useMemo(() => (loaded ? issuesOfView(loaded, filter.view) : null), [loaded, filter.view]);

    const selecting = selected.length > 0;
    const projectName = projects?.find((project) => project.id === filter.projectId)?.name ?? "All projects";
    const hoursLabel = HOURS_OPTIONS.find((option) => option.value === filter.hours)?.label ?? "Any time";
    const sortLabel = SORT_OPTIONS.find((option) => option.value === filter.sort)?.label ?? "Last seen";
    const filtered = !sameFilter({ ...filter, search: search.trim(), sort: DEFAULT_FILTER.sort }, DEFAULT_FILTER);

    // The selection must never hold an issue that the chosen view hides
    function selectView(view: ListFilterState["view"]) {
        setFilter((f) => ({ ...f, view }));
        setSelected([]);
    }

    const header = (
        <View style={styles.header}>
            <View style={styles.titleRow}>
                <DrawerMenuButton />
                <Text variant="largeTitle" weight="medium" style={styles.title}>
                    Errors
                </Text>
                <Pressable accessibilityRole="button" accessibilityLabel="Projects" hitSlop={8} onPress={() => router.push("/error-project")} style={styles.action}>
                    <FolderSimple size={24} color={t.text} />
                </Pressable>
            </View>
            <ConnectionBanner />
            <Field
                label="Search"
                placeholder="Title or location"
                value={searchText}
                onChangeText={setSearchText}
                autoCapitalize="none"
                autoCorrect={false}
                returnKeyType="search"
                maxLength={200}
            />
            <SegmentedControl label="Status" options={STATUS_OPTIONS} value={filter.status} onChange={(status) => setFilter((f) => ({ ...f, status }))} />
            {people ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    {VIEW_OPTIONS.map(({ value, label }) => (
                        <FilterChip key={value} label={label} active={filter.view === value} onPress={() => selectView(value)} />
                    ))}
                </ScrollView>
            ) : null}
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                {people ? savedViews.chip : null}
                {filter.release ? <FilterChip label={`Release ${filter.release}, clear`} active onPress={() => setFilter((f) => ({ ...f, release: "" }))} /> : null}
                <FilterChip group="Project" label={projectName} active={filter.projectId !== 0} onPress={() => setSheet("project")} />
                <FilterChip group="Environment" label={filter.environment || "All environments"} active={filter.environment !== ""} onPress={() => setSheet("environment")} />
                {people ? (
                    <FilterChip group="Assignee" label={personName(filter.assigneeId) ?? "Any assignee"} active={filter.assigneeId !== ""} onPress={() => setSheet("assignee")} />
                ) : null}
                <FilterChip group="Time range" label={hoursLabel} active={filter.hours !== 0} onPress={() => setSheet("hours")} />
                <FilterChip group="Sort" label={sortLabel} active={filter.sort !== "lastSeen"} onPress={() => setSheet("sort")} />
            </ScrollView>
            {savedViews.form}
            {error ? (
                <View style={styles.errorBox}>
                    <Text tone="down" variant="caption">
                        {error}
                    </Text>
                    <Button label="Retry" variant="secondary" onPress={() => void load()} />
                </View>
            ) : null}
        </View>
    );

    const empty =
        issues === null ? (
            error ? undefined : (
                <View style={styles.skeletons}>
                    <Skeleton height={120} />
                    <Skeleton height={120} />
                    <Skeleton height={120} />
                </View>
            )
        ) : projects !== null && projects.length === 0 ? (
            <EmptyState icon={Bug} title="No error projects yet" description="Create a project, add its address to your app, and errors show up here.">
                {isAdmin ? <Button label="Add project" onPress={() => router.push("/error-project/new")} /> : null}
            </EmptyState>
        ) : (
            <EmptyState
                icon={filtered ? MagnifyingGlass : Bug}
                title={filtered ? "No matching issues" : "No open issues"}
                description={filtered ? "Change the search or the filters to see more." : "New errors from your apps appear here."}
            >
                {filtered ? <Button label="Clear filters" variant="secondary" onPress={() => { setFilter(DEFAULT_FILTER); setSearchText(""); }} /> : null}
            </EmptyState>
        );

    return (
        <Screen padded={false}>
            {selecting ? (
                <View style={[styles.bar, { borderBottomColor: t.line, backgroundColor: t.bg }]}>
                    <Text variant="headline" weight="medium">
                        {selected.length} selected
                    </Text>
                    <View style={styles.barActions}>
                        <Button label="Resolve" variant="secondary" loading={busy} onPress={() => void bulk("resolved")} style={styles.barButton} />
                        <Button label="Ignore" variant="secondary" disabled={busy} onPress={() => (people ? setTriageSheet("ignore") : void bulk("ignored"))} style={styles.barButton} />
                        <Button label="Reopen" variant="secondary" disabled={busy} onPress={() => void bulk("unresolved")} style={styles.barButton} />
                        {people ? (
                            <>
                                <Button label="Assign" variant="secondary" disabled={busy} onPress={() => setTriageSheet("assignee")} style={styles.barButton} />
                                <Button label="Priority" variant="secondary" disabled={busy} onPress={() => setTriageSheet("priority")} style={styles.barButton} />
                            </>
                        ) : null}
                        <Button label="Delete" variant="danger" disabled={busy} onPress={confirmDelete} style={styles.barButton} />
                        <Button label="Cancel" variant="ghost" disabled={busy} onPress={() => setSelected([])} style={styles.barButton} />
                    </View>
                </View>
            ) : null}
            <FlatList
                data={issues ?? []}
                keyExtractor={(issue) => String(issue.id)}
                extraData={[selected, people]}
                ListHeaderComponent={header}
                ListEmptyComponent={empty}
                refreshing={refreshing}
                onRefresh={() => void refresh()}
                keyboardShouldPersistTaps="handled"
                renderItem={({ item }) => (
                    <IssueRow
                        issue={item}
                        now={now}
                        assignee={personName(item.assigneeId)}
                        selecting={selecting}
                        selected={selected.includes(item.id)}
                        onPress={() => (selecting ? toggle(item.id) : router.push({ pathname: "/error/[id]", params: { id: String(item.id) } }))}
                        onLongPress={canEdit ? () => toggle(item.id) : undefined}
                    />
                )}
                contentContainerStyle={styles.list}
            />
            {savedViews.sheet}
            <TriageSheets
                open={triageSheet}
                people={people ?? []}
                onFields={(fields) => void run(() => setIssueFields(request, selected, fields))}
                onIgnore={(until) => void bulk("ignored", until)}
                onClose={() => setTriageSheet(null)}
            />
            <OptionSheet
                visible={sheet === "assignee"}
                title="Assignee"
                options={[{ value: "", label: "Any assignee" }, ...(people ?? []).map((person) => ({ value: person.id, label: person.name }))]}
                value={filter.assigneeId}
                onSelect={(assigneeId) => setFilter((f) => ({ ...f, assigneeId }))}
                onClose={() => setSheet(null)}
            />
            <OptionSheet
                visible={sheet === "project"}
                title="Project"
                options={[{ value: 0, label: "All projects" }, ...(projects ?? []).map((project) => ({ value: project.id, label: project.name }))]}
                value={filter.projectId}
                onSelect={(projectId) => setFilter((f) => ({ ...f, projectId }))}
                onClose={() => setSheet(null)}
            />
            <OptionSheet
                visible={sheet === "environment"}
                title="Environment"
                options={[{ value: "", label: "All environments" }, ...environments.map((name) => ({ value: name, label: name }))]}
                value={filter.environment}
                onSelect={(environment) => setFilter((f) => ({ ...f, environment }))}
                onClose={() => setSheet(null)}
            />
            <OptionSheet visible={sheet === "hours"} title="Time range" options={HOURS_OPTIONS} value={filter.hours} onSelect={(hours) => setFilter((f) => ({ ...f, hours }))} onClose={() => setSheet(null)} />
            <OptionSheet visible={sheet === "sort"} title="Sort by" options={SORT_OPTIONS} value={filter.sort} onSelect={(sort) => setFilter((f) => ({ ...f, sort }))} onClose={() => setSheet(null)} />
        </Screen>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.md },
    titleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    title: { flex: 1 },
    action: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    chips: { gap: space.sm, paddingRight: space.lg },
    errorBox: { gap: space.sm },
    skeletons: { gap: space.sm, paddingHorizontal: space.lg },
    list: { paddingBottom: space.xxl },
    bar: { paddingHorizontal: space.lg, paddingVertical: space.md, gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
    barActions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    barButton: { flexGrow: 1, minWidth: 96 },
});
