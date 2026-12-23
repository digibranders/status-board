import { useRouter } from "expo-router";
import { ChartBar } from "phosphor-react-native";
import { useCallback, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getCapacity, getJobs, getRepos } from "@/core/runners/api";
import { foldHours, percentOf, percentText, plural, runDuration } from "@/core/runners/format";
import type { CapacityReport, JobRow, ReposReport, RunFilters } from "@/core/runners/types";
import { EmptyState } from "@/ui/EmptyState";
import { FilterChip } from "@/ui/FilterChip";
import { Button } from "@/ui/Button";
import { LoadFailed } from "@/ui/LoadFailed";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { StatTile } from "@/ui/StatTile";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { BusyGrid, WEEKDAYS } from "./BusyGrid";
import { JobRowItem } from "./JobRowItem";
import { Meter } from "./Meter";
import { RowGroup } from "./RunRow";
import { Pending } from "./Section";
import { useLiveLoad } from "./useLiveLoad";

const PERIODS = [
    { value: 7, label: "7 days" },
    { value: 30, label: "30 days" },
];

const KINDS = [
    { value: "repos", label: "Repos" },
    { value: "workflows", label: "Workflows" },
    { value: "capacity", label: "Capacity" },
] as const;

type Report = { kind: "repos"; data: ReposReport } | { kind: "workflows"; data: JobRow[] } | { kind: "capacity"; data: CapacityReport };

/** Who uses the runner, which jobs take the time, and how full the week is. */
export function Usage({ top, onShowRuns }: { top: ReactNode; onShowRuns: (filters: Partial<RunFilters>) => void }) {
    const request = useApp((s) => s.request);
    const [kind, setKind] = useState<Report["kind"]>("repos");
    const [days, setDays] = useState(7);

    const report = useLiveLoad(
        useCallback(async (): Promise<Report> => {
            switch (kind) {
                case "repos":
                    return { kind, data: await getRepos(request, days) };
                case "workflows":
                    return { kind, data: await getJobs(request, days) };
                case "capacity":
                    return { kind, data: await getCapacity(request, days) };
            }
        }, [request, kind, days])
    );

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content} onRefresh={report.reload} refreshing={report.refreshing}>
            {top}
            <View>
                <View style={styles.chips}>
                    {KINDS.map(({ value, label }) => (
                        <FilterChip key={value} label={label} active={kind === value} onPress={() => setKind(value)} />
                    ))}
                </View>
                <SegmentedControl label="Period" options={PERIODS} value={days} onChange={setDays} />
            </View>
            {report.data ? (
                <>
                    {report.error ? <LoadFailed error={report.error} busy={report.refreshing} onRetry={report.reload} /> : null}
                    <Body report={report.data} days={days} onShowRuns={onShowRuns} />
                </>
            ) : (
                <Pending load={report} heights={[88, 88, 88]} />
            )}
        </Screen>
    );
}

function Body({ report, days, onShowRuns }: { report: Report; days: number; onShowRuns: (filters: Partial<RunFilters>) => void }) {
    const empty = report.kind === "repos" ? report.data.repos.length === 0 : report.kind === "workflows" ? report.data.length === 0 : report.data.totalRuns === 0;
    if (empty) {
        return <EmptyState icon={ChartBar} title="No jobs in this period" description="Jobs that end on the runner show up here." />;
    }
    switch (report.kind) {
        case "repos":
            return <Repos report={report.data} />;
        case "workflows":
            return (
                <>
                    <Text tone="secondary">{plural(report.data.length, "job", "jobs")}, longest first, with the usual duration</Text>
                    <RowGroup>
                        {report.data.map((job) => (
                            <JobRowItem key={`${job.repo}/${job.workflowName}/${job.jobName}`} job={job} />
                        ))}
                    </RowGroup>
                </>
            );
        case "capacity":
            return <Capacity report={report.data} days={days} onShowRuns={onShowRuns} />;
    }
}

function Repos({ report }: { report: ReposReport }) {
    const router = useRouter();
    return (
        <>
            <Text tone="secondary">
                {plural(report.totalRuns, "job", "jobs")}, {runDuration(report.totalSeconds)} of runner time
            </Text>
            <RowGroup>
                {report.repos.map((row) => {
                    const facts = [runDuration(row.seconds), plural(row.runs, "job", "jobs"), `usual ${runDuration(row.usualSeconds)}`, `${percentText(row.failedShare)} failed`].join(", ");
                    return (
                        <Pressable
                            key={row.repo}
                            accessibilityRole="button"
                            accessibilityLabel={`${row.repo}, ${percentText(row.share)} of the runner time, ${facts}${row.heavy ? ", high memory" : ""}`}
                            onPress={() => router.push({ pathname: "/runners/repo", params: { repo: row.repo } })}
                            style={({ pressed }) => [styles.repo, pressed ? styles.pressed : null]}
                        >
                            <View style={styles.repoHead}>
                                <Text weight="medium" numberOfLines={2} style={styles.grow}>
                                    {row.repo}
                                </Text>
                                <Text mono weight="medium">
                                    {percentText(row.share)}
                                </Text>
                            </View>
                            <Meter percent={row.share} />
                            <Text variant="caption" tone="secondary">
                                {facts}
                            </Text>
                            {row.heavy ? (
                                <Text variant="caption" weight="medium" tone="warn">
                                    High memory
                                </Text>
                            ) : null}
                        </Pressable>
                    );
                })}
            </RowGroup>
        </>
    );
}

function Capacity({ report, days, onShowRuns }: { report: CapacityReport; days: number; onShowRuns: (filters: Partial<RunFilters>) => void }) {
    const week = foldHours(report.hours);
    return (
        <>
            <View style={styles.tiles}>
                <StatTile
                    label="Runner busy"
                    value={percentText(percentOf(report.busySeconds, report.windowSeconds))}
                    hint={`${runDuration(report.busySeconds)} of ${days} days${report.machines > 1 ? ` on ${report.machines} machines` : ""}`}
                />
                <StatTile
                    label="Busiest hour"
                    value={week.peak ? `${WEEKDAYS[week.peak.day]} ${String(week.peak.hour).padStart(2, "0")}:00` : "-"}
                    hint={week.peak ? `${runDuration(week.peak.busySeconds)} of jobs` : undefined}
                />
            </View>
            <View style={styles.tiles}>
                <StatTile
                    label="Waited over 2 minutes"
                    value={String(report.waitedCount)}
                    hint={report.waitedCount > 0 ? `longest ${runDuration(report.longestWaitSeconds)}` : `of ${plural(report.totalRuns, "job", "jobs")}`}
                />
            </View>
            {report.waitedCount > 0 ? <Button variant="secondary" label="Show jobs that waited" onPress={() => onShowRuns({ view: "jobs", flag: "waited" })} /> : null}
            <BusyGrid week={week} />
        </>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.lg },
    chips: { flexDirection: "row", flexWrap: "wrap", columnGap: space.sm },
    tiles: { flexDirection: "row", gap: space.md },
    repo: { gap: space.sm, paddingVertical: space.md },
    repoHead: { flexDirection: "row", gap: space.md },
    grow: { flex: 1, minWidth: 0 },
    pressed: { opacity: 0.6 },
});
