import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowCounterClockwise, Bug, CheckCircle, CircleIcon, EyeSlash, Info, MagnifyingGlass, type Icon } from "phosphor-react-native";
import { useEffect, useState } from "react";
import { Alert, Linking, Share, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { ApiError } from "@/core/api/socketClient";
import { messageOf } from "@/core/errors";
import { addNote, getIssue, setIssueFields, updateIssues } from "@/core/errors/api";
import { fixPrompt, issueMarkdown } from "@/core/errors/shared";
import type { IgnoreUntil, IssueAction, IssueDetail, IssueStatus } from "@/core/errors/types";
import { highlights, newestFirst, shortRelease } from "@/core/errors/view";
import { ActivityLog, Breadcrumbs, Pairs, TagBars } from "@/features/errors/Details";
import { contextGroups, levelTone, PRIORITY_OPTIONS, returnText, statusLabel } from "@/features/errors/logic";
import { Section } from "@/features/errors/Section";
import { StackTrace } from "@/features/errors/StackTrace";
import { TriageSheets, type TriageSheet } from "@/features/errors/TriageSheets";
import { useErrorPeople } from "@/features/errors/useErrorPeople";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { CountBars } from "@/ui/CountBars";
import { EmptyState } from "@/ui/EmptyState";
import { FilterChip } from "@/ui/FilterChip";
import { parseServerTime, timeAgo } from "@/ui/format";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

type Load = { kind: "loading" } | { kind: "missing" } | { kind: "failed"; message: string } | { kind: "ready"; detail: IssueDetail };

const STATUS_ICON: Record<IssueStatus, Icon> = { unresolved: CircleIcon, resolved: CheckCircle, ignored: EyeSlash };

export default function IssueScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow();
    const { canEdit } = usePermissions();
    const request = useApp((s) => s.request);
    const errorsVersion = useApp((s) => s.errorsVersion);
    const { id } = useLocalSearchParams<{ id: string }>();
    const issueId = Number(id);
    const validId = Number.isInteger(issueId) && issueId > 0;

    const [load, setLoad] = useState<Load>(validId ? { kind: "loading" } : { kind: "missing" });
    // The stored event on show: null is the newest
    const [eventRowId, setEventRowId] = useState<number | null>(null);
    const [reloads, setReloads] = useState(0);
    const [busy, setBusy] = useState(false);
    const [sheet, setSheet] = useState<TriageSheet>(null);
    const people = useErrorPeople();
    const [problem, setProblem] = useState<string | null>(null);

    useEffect(() => {
        if (!validId) {
            return undefined;
        }
        let active = true;
        getIssue(request, issueId, eventRowId)
            .then((detail) => active && setLoad({ kind: "ready", detail }))
            // The server refuses an id that is deleted or not the user's. Anything else is a connection problem.
            .catch((e: unknown) => active && setLoad(e instanceof ApiError && e.code === "server" ? { kind: "missing" } : { kind: "failed", message: messageOf(e) }));
        return () => {
            active = false;
        };
    }, [request, issueId, validId, eventRowId, errorsVersion, reloads]);

    async function run(work: () => Promise<void>, after = () => setReloads((n) => n + 1)) {
        setBusy(true);
        setProblem(null);
        try {
            await work();
            after();
        } catch (e) {
            setProblem(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    const act = (action: IssueAction, until?: IgnoreUntil) =>
        run(() => updateIssues(request, [issueId], action, until), action === "delete" ? () => router.back() : undefined);

    function confirmDelete() {
        Alert.alert("Delete this issue?", "The issue and its events are deleted. A new occurrence opens a new issue.", [
            { text: "Cancel", style: "cancel" },
            { text: "Delete", style: "destructive", onPress: () => void act("delete") },
        ]);
    }

    async function share(message: string) {
        try {
            await Share.share({ message });
        } catch (e) {
            setProblem(messageOf(e));
        }
    }

    if (load.kind !== "ready") {
        return (
            <Screen>
                <Header title="Issue" />
                {load.kind === "loading" ? (
                    <View style={styles.skeletons}>
                        <Skeleton height={28} width="70%" />
                        <Skeleton height={20} />
                        <Skeleton height={140} />
                    </View>
                ) : load.kind === "missing" ? (
                    <EmptyState icon={MagnifyingGlass} title="Issue not found" description="It may have been deleted.">
                        <Button label="Back to errors" variant="secondary" onPress={() => router.back()} />
                    </EmptyState>
                ) : (
                    <EmptyState icon={Bug} title="Could not load the issue" description={load.message}>
                        <Button
                            label="Retry"
                            variant="secondary"
                            onPress={() => {
                                setLoad({ kind: "loading" });
                                setReloads((n) => n + 1);
                            }}
                        />
                    </EmptyState>
                )}
            </Screen>
        );
    }

    const { detail } = load;
    const { issue, event } = detail;
    const tone = levelTone(issue.level);
    const StatusIcon = issue.regressed ? ArrowCounterClockwise : STATUS_ICON[issue.status];
    const exceptions = event ? newestFirst(event.exceptions) : [];
    const facts = event ? highlights(event) : [];
    const groups = event ? contextGroups(event) : [];
    const comesBack = returnText(issue, (time) => new Date(parseServerTime(time) ?? 0).toLocaleString());
    const triaged = issue.priority !== undefined;
    const assignee = people?.find((person) => person.id === issue.assigneeId)?.name ?? (issue.assigneeId ? "Someone" : "Nobody");
    const priority = PRIORITY_OPTIONS.find(({ value }) => value === issue.priority)?.label ?? "";
    const feedback = detail.feedback ?? [];
    const nav = [
        { label: "First", target: detail.firstId },
        { label: "Older", target: detail.olderId },
        { label: "Newer", target: detail.newerId },
        { label: "Latest", target: detail.latestId },
    ];

    return (
        <Screen scroll>
            <Header title="Issue" />
            <Text variant="caption" tone="tertiary">
                {issue.projectName}
            </Text>
            <Text variant="title" weight="medium" selectable style={styles.type}>
                {issue.type}
            </Text>
            <Text tone="secondary" selectable>
                {issue.value}
            </Text>
            <View style={styles.facts}>
                <Text variant="caption" weight="medium" tone={tone}>
                    {issue.level.charAt(0).toUpperCase() + issue.level.slice(1)}
                </Text>
                {issue.handled ? null : (
                    <Text variant="caption" weight="medium" tone="down">
                        Unhandled
                    </Text>
                )}
                <View style={styles.status}>
                    <StatusIcon size={16} color={t.textSecondary} weight={issue.status === "resolved" ? "fill" : "regular"} />
                    <Text variant="caption" weight="medium" tone="secondary">
                        {statusLabel(issue)}
                    </Text>
                </View>
            </View>
            {comesBack ? (
                <Text variant="caption" tone="secondary">
                    {comesBack}
                </Text>
            ) : null}
            {issue.culprit ? (
                <Text variant="caption" mono tone="tertiary" selectable>
                    {issue.culprit}
                </Text>
            ) : null}
            {problem ? (
                <Text tone="down" variant="caption" style={styles.problem}>
                    {problem}
                </Text>
            ) : null}

            {triaged && canEdit && people ? (
                <View style={styles.triage}>
                    <FilterChip group="Assignee" label={issue.assigneeId ? assignee : "Assign to"} active={Boolean(issue.assigneeId)} onPress={() => setSheet("assignee")} />
                    <FilterChip group="Priority" label={`${priority} priority`} active={issue.priority === "high"} onPress={() => setSheet("priority")} />
                </View>
            ) : triaged ? (
                <Text variant="caption" tone="secondary" style={styles.problem}>
                    {priority} priority, assigned to {assignee.toLowerCase() === "nobody" ? "nobody" : assignee}
                </Text>
            ) : null}
            {issue.stage === "pr" ? (
                <Card style={styles.ready}>
                    <Text weight="medium" tone="up">
                        Fix ready
                    </Text>
                    {/^https:\/\//.test(issue.prUrl ?? "") ? (
                        <Button label="Open pull request" onPress={() => void Linking.openURL(issue.prUrl ?? "").catch((e: unknown) => setProblem(messageOf(e)))} />
                    ) : null}
                </Card>
            ) : null}

            <View style={styles.actions}>
                {canEdit && issue.status !== "resolved" ? <Button label="Resolve" loading={busy} onPress={() => void act("resolved")} style={styles.action} /> : null}
                {canEdit && issue.status !== "unresolved" ? <Button label="Reopen" variant="secondary" disabled={busy} onPress={() => void act("unresolved")} style={styles.action} /> : null}
                {canEdit && issue.status !== "ignored" ? <Button label="Ignore" variant="secondary" disabled={busy} onPress={() => (triaged ? setSheet("ignore") : void act("ignored"))} style={styles.action} /> : null}
                <Button label="Share fix prompt" variant="secondary" disabled={!event} onPress={() => void share(fixPrompt(issue, event))} style={styles.action} />
                <Button label="Share as Markdown" variant="secondary" disabled={!event} onPress={() => void share(issueMarkdown(issue, event))} style={styles.action} />
                {canEdit ? <Button label="Delete" variant="danger" disabled={busy} onPress={confirmDelete} style={styles.action} /> : null}
            </View>

            <Card style={styles.counts}>
                <View style={styles.count}>
                    <Text variant="caption" tone="secondary">
                        Events
                    </Text>
                    <Text variant="title" mono weight="medium">
                        {issue.count}
                    </Text>
                </View>
                <View style={styles.count}>
                    <Text variant="caption" tone="secondary">
                        Users
                    </Text>
                    <Text variant="title" mono weight="medium">
                        {issue.users}
                    </Text>
                </View>
            </Card>
            <View style={styles.seen}>
                <View style={styles.seenItem}>
                    <Text variant="caption" tone="tertiary">
                        Last seen
                    </Text>
                    <Text>{timeAgo(issue.lastSeen, now)}</Text>
                    {issue.lastRelease ? (
                        <Text variant="caption" tone="secondary" numberOfLines={1}>
                            in release {shortRelease(issue.lastRelease)}
                        </Text>
                    ) : null}
                </View>
                <View style={styles.seenItem}>
                    <Text variant="caption" tone="tertiary">
                        First seen
                    </Text>
                    <Text>{timeAgo(issue.firstSeen, now)}</Text>
                    {issue.firstRelease ? (
                        <Text variant="caption" tone="secondary" numberOfLines={1}>
                            in release {shortRelease(issue.firstRelease)}
                        </Text>
                    ) : null}
                </View>
            </View>

            <Section title="Events in the last 30 days">
                <CountBars values={detail.daily} height={48} barWidth={6} />
                <View style={styles.axis}>
                    <Text variant="caption" tone="tertiary">
                        30 days ago
                    </Text>
                    <Text variant="caption" tone="tertiary">
                        Today
                    </Text>
                </View>
            </Section>

            {event === null ? (
                <EmptyState icon={Info} title="No stored events" description="The stored events of this issue have expired." />
            ) : (
                <>
                    <Section title={`Event ${event.eventId.slice(0, 8)}`}>
                        <Text variant="caption" tone="secondary">
                            Received {timeAgo(event.receivedAt, now)}
                        </Text>
                        <View style={styles.nav}>
                            {nav.map(({ label, target }) => (
                                <Button key={label} label={label} variant="secondary" disabled={target === null} onPress={() => setEventRowId(target)} style={styles.navButton} />
                            ))}
                        </View>
                    </Section>

                    {facts.length > 0 ? (
                        <Section title="Highlights">
                            <Pairs pairs={facts.map((fact) => ({ name: fact.label, value: fact.value }))} />
                        </Section>
                    ) : null}

                    {exceptions.map((exception, index) => (
                        <Section key={`${event.eventId}-${index}`} title={index === 0 ? "Stack trace" : "Caused by"}>
                            <Text weight="medium" selectable>
                                {exception.type}
                            </Text>
                            <Text tone="secondary" selectable>
                                {exception.value}
                            </Text>
                            {exception.frames.length > 0 ? <StackTrace key={event.eventId} frames={exception.frames} /> : null}
                        </Section>
                    ))}

                    {event.message && exceptions.length === 0 ? (
                        <Section title="Message">
                            <Text selectable>{event.message}</Text>
                        </Section>
                    ) : null}

                    {event.breadcrumbs.length > 0 ? (
                        <Section title="Breadcrumbs">
                            <Breadcrumbs crumbs={event.breadcrumbs} />
                        </Section>
                    ) : null}

                    {groups.map((group) => (
                        <Section key={group.title} title={group.title}>
                            <Pairs pairs={group.pairs} mono />
                        </Section>
                    ))}
                </>
            )}

            {detail.tags.length > 0 ? (
                <Section title="Tags">
                    <TagBars tags={detail.tags} />
                </Section>
            ) : null}

            {feedback.length > 0 ? (
                <Section title="What users wrote">
                    {feedback.map((item) => (
                        <View key={item.id} style={styles.feedback}>
                            <View style={styles.axis}>
                                <Text variant="caption" weight="medium">
                                    {item.name || item.email || "Anonymous"}
                                </Text>
                                <Text variant="caption" tone="tertiary">
                                    {timeAgo(item.time, now)}
                                </Text>
                            </View>
                            <Text selectable>{item.message}</Text>
                        </View>
                    ))}
                </Section>
            ) : null}

            <Section title="Activity">
                <ActivityLog
                    activity={detail.activity}
                    now={now}
                    onAdd={
                        canEdit
                            ? async (text) => {
                                  await addNote(request, issueId, text);
                                  setReloads((n) => n + 1);
                              }
                            : undefined
                    }
                />
            </Section>
            <TriageSheets
                open={sheet}
                people={people ?? []}
                assigneeId={issue.assigneeId ?? null}
                priority={issue.priority}
                onFields={(fields) => void run(() => setIssueFields(request, [issueId], fields))}
                onIgnore={(until) => void act("ignored", until)}
                onClose={() => setSheet(null)}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    skeletons: { gap: space.md, paddingTop: space.md },
    type: { marginTop: space.xs },
    facts: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.md, marginTop: space.md },
    status: { flexDirection: "row", alignItems: "center", gap: space.xs },
    problem: { marginTop: space.sm },
    triage: { flexDirection: "row", flexWrap: "wrap", columnGap: space.sm, marginTop: space.sm },
    ready: { gap: space.md, marginTop: space.md },
    feedback: { gap: 2 },
    actions: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.lg },
    action: { flexGrow: 1, minWidth: 140 },
    counts: { flexDirection: "row", gap: space.xl, marginTop: space.lg, borderRadius: radius.card },
    count: { flex: 1, gap: 2 },
    seen: { flexDirection: "row", gap: space.lg, marginTop: space.lg },
    seenItem: { flex: 1, gap: 2 },
    axis: { flexDirection: "row", justifyContent: "space-between" },
    nav: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    navButton: { flexGrow: 1, minWidth: 120 },
});
