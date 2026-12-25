import { useRouter } from "expo-router";
import { CheckCircle, PlayCircle } from "phosphor-react-native";
import { useCallback, useRef, useState, type ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { getAttention, getOverview, getSummary } from "@/core/runners/api";
import { attentionText, plural } from "@/core/runners/format";
import type { AttentionItem, OverviewRange, RunFilters } from "@/core/runners/types";
import { getFleet } from "@/core/servers/api";
import { loadAverageText } from "@/core/servers/format";
import { ServerCard } from "@/features/servers/ServerCard";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { LoadFailed } from "@/ui/LoadFailed";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { RunningNow } from "./RunningNow";
import { RowGroup } from "./RunRow";
import { Pending, Section } from "./Section";
import { Timeline } from "./Timeline";
import { useLiveLoad } from "./useLiveLoad";

/** The agent reports every 30 seconds */
const REFRESH_MS = 20_000;

/** What the runner does now, what needs a look, the machines and when they were busy. */
export function Overview({ top, onShowRuns }: { top: ReactNode; onShowRuns: (filters: Partial<RunFilters>) => void }) {
    const { t } = useTheme();
    const router = useRouter();
    const { isAdmin } = usePermissions();
    const request = useApp((s) => s.request);
    const [range, setRange] = useState<OverviewRange>("6h");
    const wanted = useRef<OverviewRange>("6h");

    const machines = useLiveLoad(
        useCallback(async () => (await getFleet(request, "runners")).servers, [request]),
        REFRESH_MS
    );
    const summary = useLiveLoad(useCallback(() => getSummary(request), [request]));
    // Reads the range when it asks, so choosing another one keeps the page until the answer is there
    const overview = useLiveLoad(
        useCallback(() => getOverview(request, wanted.current), [request]),
        REFRESH_MS
    );
    const attention = useLiveLoad(useCallback(() => getAttention(request), [request]));

    const stale = [machines, overview, summary].find((load) => load.data && load.error);

    function reloadAll() {
        machines.reload();
        summary.reload();
        overview.reload();
        attention.reload();
    }

    function changeRange(next: OverviewRange) {
        wanted.current = next;
        setRange(next);
        overview.refresh();
    }

    function openItem(item: AttentionItem) {
        if (item.kind === "slower" || item.kind === "fails") {
            router.push({ pathname: "/runners/workflow", params: { repo: item.repo, workflow: item.workflowName, job: item.jobName } });
        } else {
            onShowRuns(item.kind === "memory" ? { view: "jobs", flag: "heavy", repo: item.repo } : { view: "jobs", flag: "waited" });
        }
    }

    return (
        <Screen scroll edges={["top", "bottom"]} contentStyle={styles.content} onRefresh={reloadAll} refreshing={overview.refreshing || machines.refreshing}>
            {top}
            {!machines.data ? (
                <Pending load={machines} heights={[120, 88, 200]} />
            ) : machines.data.length === 0 ? (
                <EmptyState
                    icon={PlayCircle}
                    title="No runner machines yet"
                    description="Add the machine that runs your GitHub Actions jobs to see every job it ran and what each one used."
                >
                    {isAdmin ? <Button label="Add runner" onPress={() => router.push({ pathname: "/server/new", params: { runner: "1" } })} /> : null}
                </EmptyState>
            ) : (
                <>
                    {stale?.error ? <LoadFailed error={stale.error} busy={stale.refreshing} onRetry={reloadAll} /> : null}
                    {summary.data ? (
                        <Text tone="secondary">
                            {plural(summary.data.today.runs, "job", "jobs")} in the last 24 hours, {summary.data.today.failed} failed
                        </Text>
                    ) : null}

                    {overview.data ? <RunningNow overview={overview.data} /> : <Pending load={overview} heights={[120]} />}

                    <Section title="Needs attention">
                        {attention.error ? <LoadFailed error={attention.error} busy={attention.refreshing} onRetry={attention.reload} /> : null}
                        {attention.data?.length === 0 ? (
                            <Card style={styles.calm}>
                                <CheckCircle size={18} color={t.upText} weight="fill" />
                                <Text tone="secondary" style={styles.grow}>
                                    No slow, failing or heavy jobs this week
                                </Text>
                            </Card>
                        ) : null}
                        {attention.data && attention.data.length > 0 ? (
                            <RowGroup>
                                {attention.data.map((item) => {
                                    const { title, detail, value, tone } = attentionText(item);
                                    return (
                                        <Pressable key={title} accessibilityRole="button" accessibilityLabel={`${title}, ${value}. ${detail}`} onPress={() => openItem(item)} style={styles.attention}>
                                            <View style={styles.grow}>
                                                <Text weight="medium">{title}</Text>
                                                <Text variant="caption" tone="secondary">
                                                    {detail}
                                                </Text>
                                            </View>
                                            <Text mono weight="medium" tone={tone}>
                                                {value}
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </RowGroup>
                        ) : null}
                        {!attention.data && !attention.error ? <Pending load={attention} heights={[64]} /> : null}
                    </Section>

                    <Section title="Machines">
                        {machines.data.map((machine) => (
                            <ServerCard
                                key={machine.id}
                                server={machine}
                                // The overview reads one machine, so its figure belongs to a card only when there is one
                                loadDetail={machines.data?.length === 1 ? loadAverageText(overview.data?.load1, overview.data?.cpuCount) : null}
                            />
                        ))}
                    </Section>

                    {overview.data ? <Timeline overview={overview.data} range={range} onRange={changeRange} /> : null}
                </>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.lg },
    grow: { flex: 1, minWidth: 0, gap: 2 },
    calm: { flexDirection: "row", alignItems: "center", gap: space.sm },
    attention: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, minHeight: 56 },
});
