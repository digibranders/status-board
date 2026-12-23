import { useLocalSearchParams, useRouter } from "expo-router";
import { FolderSimple } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getRepo } from "@/core/runners/api";
import { percentText, runDuration } from "@/core/runners/format";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { DayBars } from "@/features/runners/DayBars";
import { JobRowItem } from "@/features/runners/JobRowItem";
import { JobRunRow, RowGroup } from "@/features/runners/RunRow";
import { Pending, Section } from "@/features/runners/Section";
import { useLiveLoad } from "@/features/runners/useLiveLoad";
import { Button } from "@/ui/Button";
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
];

/** What one repo used of the runner. */
export default function RunnerRepoScreen() {
    const router = useRouter();
    const request = useApp((s) => s.request);
    const { repo } = useLocalSearchParams<{ repo: string }>();
    const [days, setDays] = useState(30);
    const load = useLiveLoad(useCallback(() => getRepo(request, repo, days), [request, repo, days]));
    const report = load.data;

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content} onRefresh={load.reload} refreshing={load.refreshing}>
            <Header title="Repo" />
            <ConnectionBanner />
            <Text variant="title" weight="medium" accessibilityRole="header">
                {repo}
            </Text>
            <SegmentedControl label="Period" options={PERIODS} value={days} onChange={setDays} />

            {!report && load.error === "Repo not found" ? (
                <EmptyState icon={FolderSimple} title="Repo not found" description="No job of this repo ran on your runners." />
            ) : !report ? (
                <Pending load={load} heights={[88, 88, 160]} />
            ) : (
                <>
                    {load.error ? <LoadFailed error={load.error} busy={load.refreshing} onRetry={load.reload} /> : null}
                    <View style={styles.tiles}>
                        <StatTile label="Runner time" value={runDuration(report.seconds)} hint={`${percentText(report.share)} of all repos`} />
                        <StatTile label="Jobs" value={String(report.runs)} />
                    </View>
                    <View style={styles.tiles}>
                        <StatTile label="Usual duration" value={runDuration(report.usualSeconds)} />
                        <StatTile label="Failure rate" value={percentText(report.failedShare)} />
                    </View>
                    {report.days.length > 0 ? <DayBars days={report.days} /> : null}
                    {report.jobs.length > 0 ? (
                        <Section title="Jobs" note="With the usual duration of each">
                            <RowGroup>
                                {report.jobs.map((job) => (
                                    <JobRowItem key={`${job.workflowName}/${job.jobName}`} job={job} showRepo={false} />
                                ))}
                            </RowGroup>
                        </Section>
                    ) : null}
                    {report.recent.length > 0 ? (
                        <Section title="Recent jobs">
                            <RowGroup>
                                {report.recent.map((run) => (
                                    <JobRunRow key={run.id} run={run} />
                                ))}
                            </RowGroup>
                        </Section>
                    ) : null}
                    <Button variant="secondary" label="All runs of this repo" onPress={() => router.push({ pathname: "/runners", params: { repo } })} />
                </>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.lg },
    tiles: { flexDirection: "row", gap: space.md },
});
