import { useLocalSearchParams, useRouter } from "expo-router";
import { ArrowSquareOut, MagnifyingGlass } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { Linking, ScrollView, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getRun, getRunLive } from "@/core/runners/api";
import { avgCores, eventLabel, githubLink, isGoing, LOOKS, lookOf, mergeJobs, mergeSteps, percentOf, percentText, plural, runDuration, slowRatio } from "@/core/runners/format";
import type { LiveRun, RunDetail, RunJob } from "@/core/runners/types";
import { formatBytes } from "@/core/servers/format";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { RunIcon } from "@/features/runners/RunIcon";
import { RunSteps } from "@/features/runners/RunSteps";
import { Pending, Section } from "@/features/runners/Section";
import { useLiveLoad } from "@/features/runners/useLiveLoad";
import { UsageAreaChart } from "@/features/servers/UsageAreaChart";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { CountBars } from "@/ui/CountBars";
import { EmptyState } from "@/ui/EmptyState";
import { FilterChip } from "@/ui/FilterChip";
import { formatClock, formatDay } from "@/ui/format";
import { Header } from "@/ui/Header";
import { LoadFailed } from "@/ui/LoadFailed";
import { Screen } from "@/ui/Screen";
import { StatTile } from "@/ui/StatTile";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

const LIVE_MS = 5_000;
/** Every question counts against GitHub's limit, so wait longer after one that failed */
const LIVE_RETRY_MS = 30_000;
const NOT_FOUND = "Run not found";

const open = (url: string) => void Linking.openURL(url).catch(() => undefined);

/** One run: its jobs, and for the chosen job the numbers, the steps with their log, and the machine's load. */
export default function RunScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const params = useLocalSearchParams<{ id: string }>();
    const [jobId, setJobId] = useState(Number(params.id));

    const detail = useLiveLoad(useCallback(() => getRun(request, jobId), [request, jobId]));
    const live = useLiveLoad(
        useCallback(() => getRunLive(request, jobId), [request, jobId]),
        (data, error) => {
            if (detail.error === NOT_FOUND || !isGoing(detail.data?.run ?? { status: "in_progress" }, data)) {
                return null;
            }
            return error ? LIVE_RETRY_MS : data?.connected ? LIVE_MS : null;
        }
    );

    // Another job of the same run keeps the title and the list of jobs while it loads
    const [workflow, setWorkflow] = useState<RunDetail["workflow"] | null>(null);
    const [storedJobs, setStoredJobs] = useState<RunJob[]>([]);
    const [liveJobs, setLiveJobs] = useState<RunJob[]>([]);
    if (detail.data && detail.data.workflow !== workflow) {
        setWorkflow(detail.data.workflow);
        setStoredJobs(detail.data.jobs);
    }
    if (live.data && live.data.jobs.length > 0 && live.data.jobs !== liveJobs) {
        setLiveJobs(live.data.jobs);
    }
    const jobs = mergeJobs(storedJobs, liveJobs);
    const run = detail.data?.run;
    const link = githubLink(run?.htmlUrl);
    const started = workflow?.startedAt ?? workflow?.queuedAt ?? null;
    const event = eventLabel(workflow?.event ?? null);

    function reload() {
        detail.reload();
        live.reload();
    }

    // Also when it was there before: a waiting job that another runner takes is removed
    if (detail.error === NOT_FOUND) {
        return (
            <Screen edges={["top", "bottom"]}>
                <Header title="Run" />
                <EmptyState icon={MagnifyingGlass} title="Run not found" description="Another runner may have taken this job, or its machine was removed.">
                    <Button label="Back to runs" onPress={() => router.back()} />
                </EmptyState>
            </Screen>
        );
    }

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content} onRefresh={reload} refreshing={detail.refreshing}>
            <Header title="Run" />
            <ConnectionBanner />

            {workflow ? (
                <View style={styles.title}>
                    <Text variant="title" weight="medium" accessibilityRole="header">
                        {workflow.title || workflow.workflowName || run?.jobName || "Run"}
                    </Text>
                    <View style={styles.result}>
                        <RunIcon look={lookOf(workflow)} size={18} />
                        <Text weight="medium">{LOOKS[lookOf(workflow)].label}</Text>
                        {started !== null ? (
                            <Text variant="caption" mono tone="secondary">
                                {formatDay(new Date(started * 1000).toISOString())}, {formatClock(started * 1000)}
                            </Text>
                        ) : null}
                    </View>
                    <Text variant="caption" tone="secondary">
                        {[workflow.repo, [workflow.workflowName, workflow.number ? `#${workflow.number}` : ""].filter(Boolean).join(" ")].filter(Boolean).join(", ")}
                    </Text>
                    <Text variant="caption" tone="secondary">
                        {[event && workflow.actor ? `${event} by ${workflow.actor}` : event, workflow.branch ? `branch ${workflow.branch}` : ""].filter(Boolean).join(", ")}
                    </Text>
                </View>
            ) : null}

            {jobs.length > 1 ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.jobs}>
                    {jobs.map((job, index) =>
                        job.id === null ? null : (
                            <FilterChip
                                key={job.id}
                                icon={<RunIcon look={lookOf(job)} size={16} />}
                                label={job.jobName || `Job ${index + 1}`}
                                accessibilityLabel={`${job.jobName || `Job ${index + 1}`}, ${LOOKS[lookOf(job)].label}`}
                                active={job.id === jobId}
                                onPress={() => setJobId(job.id!)}
                            />
                        )
                    )}
                </ScrollView>
            ) : null}
            {jobs.some((job) => job.id === null) ? (
                <Text variant="caption" tone="secondary">
                    Ran on another runner:{" "}
                    {jobs
                        .filter((job) => job.id === null)
                        .map((job) => `${job.jobName} (${LOOKS[lookOf(job)].label.toLowerCase()})`)
                        .join(", ")}
                </Text>
            ) : null}

            {run && detail.error ? <LoadFailed error={detail.error} busy={detail.refreshing} onRetry={reload} /> : null}
            {run ? (
                <Job key={run.id} run={run} job={jobs.find((job) => job.id === run.id)} live={live} />
            ) : (
                <Pending load={detail} heights={[88, 88, 240]} />
            )}

            {link ? <Button variant="secondary" icon={<ArrowSquareOut size={18} color={t.text} />} label="Open on GitHub" onPress={() => open(link)} /> : null}
            {workflow?.prNumber ? (
                <Button variant="ghost" label={`Open pull request ${workflow.prNumber}`} onPress={() => open(`https://github.com/${workflow.repo}/pull/${workflow.prNumber}`)} />
            ) : null}
        </Screen>
    );
}

/** Why there is little to see of a job, or null for one that ended with its numbers. */
function noteOf(run: RunDetail["run"]): string | null {
    if (run.stale) {
        return "GitHub never reported the end of this run.";
    }
    if (run.status === "queued") {
        return "Waiting for a runner.";
    }
    if (run.status === "completed" && run.startedAt === null) {
        return "This run never started.";
    }
    return null;
}

function Job({
    run,
    job,
    live: { data: live, error: liveError, refreshing, reload },
}: {
    run: RunDetail["run"];
    /** The job by GitHub's word when it is known */
    job: RunJob | undefined;
    live: { data: LiveRun | null; error: string | null; refreshing: boolean; reload: () => void };
}) {
    const router = useRouter();
    const ended = (job ?? run).status === "completed";
    const now = Math.floor(useNow(ended ? 60_000 : 1000) / 1000);
    const going = run.status === "in_progress" && !run.stale && !ended && run.startedAt !== null;
    const seconds = going ? Math.max(0, now - run.startedAt!) : run.durationSeconds;
    const ratio = slowRatio(run);
    const cores = avgCores(run.cpuSeconds, run.durationSeconds);
    const note = noteOf(run);
    // GitHub's answer is from before the end: its steps still run, and it has no log yet
    const behind = run.status === "completed" && live?.jobs.some(({ id, status }) => id === run.id && status !== "completed");
    const samples = run.startedAt === null ? [] : run.samples;
    const emptyText = run.metricsFinal ? "The agent sent nothing during this run." : "Resource numbers arrive within a minute.";
    const past = run.history.map((entry) => entry.durationSeconds ?? 0);

    return (
        <>
            <Section title={run.jobName} note={run.startedAt === null ? undefined : `On ${run.serverName}`}>
                {note ? <Text tone="secondary">{note}</Text> : null}
                {run.startedAt === null ? null : (
                    <>
                        <View style={styles.tiles}>
                            <StatTile
                                label={going ? "Running for" : "Duration"}
                                value={runDuration(seconds)}
                                hint={ratio ? `${ratio} the usual ${runDuration(run.usualSeconds)}` : run.usualSeconds === null ? undefined : `usual ${runDuration(run.usualSeconds)}`}
                            />
                            <StatTile label="Waited" value={runDuration(run.waitSeconds)} hint={run.waited ? "over 2 minutes" : undefined} />
                        </View>
                        <View style={styles.tiles}>
                            <StatTile label="CPU time" value={runDuration(run.cpuSeconds)} hint={cores === null ? undefined : `avg ${cores.toFixed(1)}${run.cpuCount ? ` of ${run.cpuCount}` : ""} cores`} />
                            <StatTile
                                label="Peak memory"
                                value={run.memPeak === null ? "-" : formatBytes(run.memPeak)}
                                hint={run.memTotal === null ? undefined : `${percentText(percentOf(run.memPeak, run.memTotal))} of ${formatBytes(run.memTotal)}${run.heavy ? ", high" : ""}`}
                            />
                        </View>
                    </>
                )}
            </Section>

            {liveError ? (
                <Card tint="warn" style={styles.history}>
                    <Text variant="caption" tone="warn">
                        {ended ? "Logs" : "Live steps"} are not available: {liveError}
                    </Text>
                    <Button variant="secondary" label="Try again" loading={refreshing} onPress={reload} />
                </Card>
            ) : null}
            <RunSteps jobId={run.id} serverId={run.serverId} steps={mergeSteps(run.steps, behind ? [] : (live?.steps ?? []), now)} connected={behind ? null : (live?.connected ?? null)} ended={ended} />

            {samples.length > 0 || (ended && run.startedAt !== null) ? (
                <Section title="Machine load during the run">
                    <UsageAreaChart title="CPU" points={samples.map(([ts, cpu]) => ({ ts, value: percentOf(cpu, (run.cpuCount ?? 0) * 1000) }))} unit="percent" max={100} emptyText={emptyText} />
                    <UsageAreaChart title="Memory" points={samples.map(([ts, , mem]) => ({ ts, value: percentOf(mem, run.memTotal) }))} unit="percent" max={100} emptyText={emptyText} />
                </Section>
            ) : null}

            <Section title="This job over time">
                <Card style={styles.history}>
                    {past.length > 1 ? (
                        <>
                            <CountBars values={past} height={48} barWidth={12} />
                            <Text variant="caption" tone="secondary">
                                Duration of the last {plural(past.length, "run", "runs")}, oldest first. Longest {runDuration(Math.max(...past))}.
                            </Text>
                        </>
                    ) : null}
                    <Button
                        variant="secondary"
                        label="Trend of this job"
                        onPress={() => router.push({ pathname: "/runners/workflow", params: { repo: run.repo, workflow: run.workflowName, job: run.jobName } })}
                    />
                </Card>
            </Section>
        </>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.lg },
    title: { gap: space.xs },
    result: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm },
    jobs: { gap: space.sm },
    tiles: { flexDirection: "row", gap: space.md },
    history: { gap: space.md },
});
