import { StyleSheet, View } from "react-native";
import { lanePosition, LOOKS, lookOf, percentOf, plural } from "@/core/runners/format";
import type { CiOverview, OverviewRange } from "@/core/runners/types";
import { UsageAreaChart } from "@/features/servers/UsageAreaChart";
import { Card } from "@/ui/Card";
import { formatClock } from "@/ui/format";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { FILLS } from "./RunIcon";
import { Section } from "./Section";

const RANGES: { value: OverviewRange; label: string }[] = [
    { value: "1h", label: "1 hour" },
    { value: "6h", label: "6 hours" },
    { value: "24h", label: "24 hours" },
];

/** When the runner was busy, with one lane for each repo, and the CPU of the machine over the same time. */
export function Timeline({ overview: { lanes, series, range: { from, to }, cpuCount }, range, onRange }: { overview: CiOverview; range: OverviewRange; onRange: (range: OverviewRange) => void }) {
    const { t } = useTheme();
    return (
        <Section title="When the runner was busy">
            <SegmentedControl label="Time range" options={RANGES} value={range} onChange={onRange} />
            <Card style={styles.card}>
                {lanes.length === 0 ? <Text tone="secondary">No jobs ran in this time.</Text> : null}
                {lanes.map(({ label, runs }) => {
                    const failed = runs.filter((run) => lookOf(run) === "failed").length;
                    return (
                        <View key={label} accessible style={styles.lane}>
                            <View style={styles.names}>
                                <Text variant="caption" numberOfLines={1} style={styles.label}>
                                    {label}
                                </Text>
                                <Text variant="caption" tone={failed > 0 ? "down" : "secondary"}>
                                    {plural(runs.length, "job", "jobs")}
                                    {failed > 0 ? `, ${failed} failed` : ""}
                                </Text>
                            </View>
                            <View style={[styles.track, { backgroundColor: t.line }]}>
                                {runs.map((run) => {
                                    const spot = lanePosition(run.startedAt, run.completedAt ?? to, from, to);
                                    return spot ? (
                                        <View
                                            key={run.id}
                                            style={[styles.bar, { left: `${spot.left}%`, width: `${spot.width}%`, backgroundColor: t[FILLS[LOOKS[lookOf(run)].tone]] }]}
                                        />
                                    ) : null;
                                })}
                            </View>
                        </View>
                    );
                })}
                <View style={styles.names}>
                    <Text variant="micro" mono tone="tertiary">
                        {formatClock(from * 1000)}
                    </Text>
                    <Text variant="micro" mono tone="tertiary">
                        {formatClock(to * 1000)}
                    </Text>
                </View>
            </Card>
            <UsageAreaChart title="Machine CPU" points={series.map(({ ts, cpu }) => ({ ts, value: percentOf(cpu, (cpuCount ?? 0) * 1000) }))} unit="percent" max={100} />
        </Section>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.md },
    lane: { gap: space.xs },
    names: { flexDirection: "row", justifyContent: "space-between", gap: space.md },
    label: { flex: 1 },
    track: { height: 14, borderRadius: 4, overflow: "hidden" },
    bar: { position: "absolute", top: 0, bottom: 0, borderRadius: 2 },
});
