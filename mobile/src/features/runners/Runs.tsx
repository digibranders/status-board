import { ListBullets } from "phosphor-react-native";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getRunPage } from "@/core/runners/api";
import type { CiRun, ResultFilter, RunFilters, RunFlag, WorkflowRun } from "@/core/runners/types";
import { groupEventsByDay } from "@/core/servers/format";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { FilterChip } from "@/ui/FilterChip";
import { LoadFailed } from "@/ui/LoadFailed";
import { OptionSheet } from "@/ui/OptionSheet";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { space } from "@/ui/tokens";
import { JobRunRow, RowGroup, runTime, WorkflowRunRow } from "./RunRow";
import { Pending, Section } from "./Section";
import { useLiveLoad } from "./useLiveLoad";

const RESULTS: { value: ResultFilter | ""; label: string }[] = [
    { value: "", label: "Any result" },
    { value: "success", label: "Passed" },
    { value: "failure", label: "Failed" },
    { value: "cancelled", label: "Cancelled" },
    { value: "running", label: "Running" },
    { value: "queued", label: "Waiting" },
];

const FLAGS: { value: RunFlag; label: string }[] = [
    { value: "slow", label: "Slow" },
    { value: "heavy", label: "High memory" },
    { value: "waited", label: "Waited" },
];

type Entry = { ts: number; key: number } & ({ view: "runs"; run: WorkflowRun } | { view: "jobs"; run: CiRun });

/** Every run, newest first, as workflow runs or as single jobs. */
export function Runs({ top, filters, onFilters }: { top: ReactNode; filters: RunFilters; onFilters: (filters: RunFilters) => void }) {
    const request = useApp((s) => s.request);
    const pages = useRef(1);
    const [choosing, setChoosing] = useState<"repo" | "result" | null>(null);

    // Reads the number of pages when it asks, so "Show more" keeps the list.
    // shortcut: asks for every shown page again on each change, move to a list that recycles rows when people scroll past a few hundred.
    const list = useLiveLoad(
        useCallback(async () => {
            const replies = await Promise.all(Array.from({ length: pages.current }, (_, i) => getRunPage(request, filters, i + 1)));
            // A run that starts between two answers pushes one row onto the next page
            const entries = new Map<number, Entry>();
            for (const reply of replies) {
                if (reply.view === "runs") {
                    reply.page.runs.forEach((run) => entries.set(run.id, { ts: runTime(run) ?? 0, key: run.id, view: "runs", run }));
                } else {
                    reply.page.runs.forEach((run) => entries.set(run.id, { ts: runTime(run) ?? 0, key: run.id, view: "jobs", run }));
                }
            }
            return { entries: [...entries.values()], total: replies[0]!.page.total, repos: replies[0]!.page.repos };
        }, [request, filters])
    );

    function change(next: Partial<RunFilters>) {
        pages.current = 1;
        onFilters({ ...filters, ...next });
    }

    const filtered = filters.repo !== null || filters.result !== null || filters.flag !== null;
    const repos = list.data?.repos ?? (filters.repo ? [filters.repo] : []);

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content} onRefresh={list.reload} refreshing={list.refreshing}>
            {top}
            <View>
                <SegmentedControl
                    label="Show"
                    options={[
                        { value: "runs", label: "Workflow runs" },
                        { value: "jobs", label: "Single jobs" },
                    ]}
                    value={filters.view}
                    onChange={(view) => change({ view, flag: null })}
                />
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                    <FilterChip
                        group="Result"
                        label={RESULTS.find(({ value }) => value === (filters.result ?? ""))!.label}
                        active={filters.result !== null}
                        onPress={() => setChoosing("result")}
                    />
                    <FilterChip group="Repo" label={filters.repo ?? "Every repo"} active={filters.repo !== null} onPress={() => setChoosing("repo")} />
                    {filters.view === "jobs"
                        ? FLAGS.map(({ value, label }) => (
                              <FilterChip key={value} label={label} active={filters.flag === value} onPress={() => change({ flag: filters.flag === value ? null : value })} />
                          ))
                        : null}
                </ScrollView>
            </View>

            {!list.data ? (
                <Pending load={list} heights={[72, 72, 72, 72]} />
            ) : (
                <>
                    {list.error ? <LoadFailed error={list.error} busy={list.refreshing} onRetry={list.reload} /> : null}
                    {list.data.entries.length === 0 ? (
                        <EmptyState
                            icon={ListBullets}
                            title={filtered ? "No runs match" : "No runs yet"}
                            description={filtered ? "Change or clear the filters to see more." : "Runs show up here as soon as GitHub sends the first job."}
                        >
                            {filtered ? <Button variant="secondary" label="Clear filters" onPress={() => change({ repo: null, result: null, flag: null })} /> : null}
                        </EmptyState>
                    ) : null}
                    {groupEventsByDay(list.data.entries).map((day) => (
                        <Section key={day.label} title={day.label}>
                            <RowGroup>
                                {day.events.map((entry) => (entry.view === "runs" ? <WorkflowRunRow key={entry.key} run={entry.run} /> : <JobRunRow key={entry.key} run={entry.run} />))}
                            </RowGroup>
                        </Section>
                    ))}
                    {list.data.entries.length < list.data.total ? (
                        <Button
                            variant="secondary"
                            label="Show more"
                            loading={list.refreshing}
                            onPress={() => {
                                pages.current += 1;
                                list.reload();
                            }}
                        />
                    ) : null}
                </>
            )}

            <OptionSheet
                visible={choosing === "result"}
                title="Result"
                options={RESULTS}
                value={filters.result ?? ""}
                onSelect={(value) => change({ result: value || null })}
                onClose={() => setChoosing(null)}
            />
            <OptionSheet
                visible={choosing === "repo"}
                title="Repo"
                options={[{ value: "", label: "Every repo" }, ...repos.map((repo) => ({ value: repo, label: repo }))]}
                value={filters.repo ?? ""}
                onSelect={(value) => change({ repo: value || null })}
                onClose={() => setChoosing(null)}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.lg },
    chips: { gap: space.sm, paddingTop: space.sm },
});
