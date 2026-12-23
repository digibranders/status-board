import { useLocalSearchParams, useRouter } from "expo-router";
import { MagnifyingGlass } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getWorkflow } from "@/core/runners/api";
import { percentText, plural, runDuration, SLOW_FACTOR, slowerText } from "@/core/runners/format";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { JobRunRow, RowGroup } from "@/features/runners/RunRow";
import { RunTrend } from "@/features/runners/RunTrend";
import { Pending, Section } from "@/features/runners/Section";
import { useLiveLoad } from "@/features/runners/useLiveLoad";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { LoadFailed } from "@/ui/LoadFailed";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { StatTile } from "@/ui/StatTile";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

const PERIODS = [
    { value: 7, label: "7 days" },
    { value: 30, label: "30 days" },
    { value: 90, label: "90 days" },
];

/** One job over time: how long it usually takes, whether that grew, and which step did it. */
export default function RunnerWorkflowScreen() {
    const router = useRouter();
    const request = useApp((s) => s.request);
    const { repo, workflow = "", job } = useLocalSearchParams<{ repo: string; workflow?: string; job: string }>();
    const [days, setDays] = useState(30);
    const load = useLiveLoad(useCallback(() => getWorkflow(request, { repo, workflowName: workflow, jobName: job }, days), [request, repo, workflow, job, days]));
    const report = load.data;

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content} onRefresh={load.reload} refreshing={load.refreshing}>
            <Header title="Job" />
            <ConnectionBanner />
            <View>
                <Text variant="title" weight="medium" accessibilityRole="header">
                    {job}
                </Text>
                {workflow ? (
                    <Text variant="caption" tone="secondary">
                        Workflow {workflow}
                    </Text>
                ) : null}
                <Pressable
                    accessibilityRole="link"
                    accessibilityLabel={`Open the repo ${repo}`}
                    onPress={() => router.push({ pathname: "/runners/repo", params: { repo } })}
                    style={styles.repo}
                >
                    <Text tone="accent">{repo}</Text>
                </Pressable>
            </View>
            <SegmentedControl label="Period" options={PERIODS} value={days} onChange={setDays} />

            {!report && load.error === "Workflow not found" ? (
                <EmptyState icon={MagnifyingGlass} title="Job not found" description="This job has not run on your runners." />
            ) : !report ? (
                <Pending load={load} heights={[88, 88, 220]} />
            ) : (
                <>
                    {load.error ? <LoadFailed error={load.error} busy={load.refreshing} onRetry={load.reload} /> : null}
                    {report.slower ? (
                        <Card tint="warn" style={styles.slower}>
                            <Text weight="medium" tone="warn">
                                Got slower, {report.slower.value.toFixed(1)}x
                            </Text>
                            <Text>{slowerText(report.slower.detail)}</Text>
                        </Card>
                    ) : null}
                    <View style={styles.tiles}>
                        <StatTile label="Usual duration" value={runDuration(report.usualSeconds)} />
                        <StatTile label="Worst" value={runDuration(report.worstSeconds)} />
                    </View>
                    <View style={styles.tiles}>
                        <StatTile label="Runs" value={String(report.runs)} />
                        <StatTile label="Failure rate" value={percentText(report.failedShare)} hint={`${report.failed} of ${plural(report.runs, "run", "runs")}`} />
                    </View>

                    {report.points.length > 0 ? (
                        <RunTrend points={report.points} from={report.from} to={report.to} usualSeconds={report.usualSeconds} />
                    ) : (
                        <Text tone="secondary">No runs in this period.</Text>
                    )}
                    {report.points.length < report.runs ? (
                        <Text variant="caption" tone="secondary">
                            The chart shows the newest {report.points.length} of {report.runs} runs.
                        </Text>
                    ) : null}

                    {report.steps.length > 0 ? (
                        <Section
                            title="Steps, biggest change first"
                            note={
                                report.slower
                                    ? "Typical time over the last 4 passed runs, compared with up to 20 runs before them."
                                    : "Usual time over the latest 20 passed runs, compared with the 20 before."
                            }
                        >
                            <RowGroup>
                                {report.steps.map((step) => {
                                    const slow = step.growth !== null && step.growth >= SLOW_FACTOR;
                                    return (
                                        <View key={step.name} accessible style={styles.step}>
                                            <Text style={styles.name}>{step.name}</Text>
                                            <View style={styles.numbers}>
                                                <Text variant="caption" mono weight="medium">
                                                    {runDuration(step.usualSeconds)}
                                                </Text>
                                                {step.growth !== null ? (
                                                    <Text variant="micro" mono tone={slow ? "warn" : "secondary"}>
                                                        {step.growth.toFixed(1)}x, was {runDuration(step.earlierSeconds)}
                                                    </Text>
                                                ) : null}
                                            </View>
                                        </View>
                                    );
                                })}
                            </RowGroup>
                        </Section>
                    ) : null}

                    {report.recent.length > 0 ? (
                        <Section title="Recent runs">
                            <RowGroup>
                                {report.recent.map((run) => (
                                    <JobRunRow key={run.id} run={run} />
                                ))}
                            </RowGroup>
                        </Section>
                    ) : null}
                </>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.lg },
    repo: { minHeight: 44, justifyContent: "center", alignSelf: "flex-start" },
    tiles: { flexDirection: "row", gap: space.md },
    slower: { gap: space.xs },
    step: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md },
    name: { flex: 1, minWidth: 0 },
    numbers: { alignItems: "flex-end" },
});
