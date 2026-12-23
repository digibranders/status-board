import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Line, Path, Rect } from "react-native-svg";
import { axisTop, plural, pointKind, runDuration } from "@/core/runners/format";
import type { TrendPoint } from "@/core/runners/types";
import { Card } from "@/ui/Card";
import { formatDay } from "@/ui/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space, type Theme } from "@/ui/tokens";

type Kind = ReturnType<typeof pointKind>;

const HEIGHT = 160;
const EDGE = 6;
const KINDS: { kind: Kind; label: string }[] = [
    { kind: "passed", label: "Run" },
    { kind: "slow", label: "Slow" },
    { kind: "failed", label: "Failed" },
];

/** Its own shape for each kind, so colour never carries the result alone. */
function Mark({ kind, x, y, t }: { kind: Kind; x: number; y: number; t: Theme }) {
    switch (kind) {
        case "failed":
            return <Rect x={x - 4} y={y - 4} width={8} height={8} fill={t.down} />;
        case "slow":
            return <Path d={`M ${x} ${y - 5} L ${x + 5} ${y + 4} L ${x - 5} ${y + 4} Z`} fill={t.warn} />;
        case "passed":
            return <Circle cx={x} cy={y} r={3.5} fill={t.accent} />;
    }
}

/** How long each run of a job took over the period, with a line at the usual time. */
export function RunTrend({ points, from, to, usualSeconds }: { points: TrendPoint[]; from: number; to: number; usualSeconds: number | null }) {
    const { t } = useTheme();
    const [width, setWidth] = useState(0);
    const known = points.flatMap((point) => (point.durationSeconds === null ? [] : [{ ...point, seconds: point.durationSeconds }]));
    const top = axisTop(Math.max(0, ...known.map((point) => point.seconds)), usualSeconds);
    const inner = HEIGHT - 2 * EDGE;
    const yOf = (seconds: number) => EDGE + inner * (1 - Math.min(1, seconds / top));
    const xOf = (ts: number) => EDGE + (width - 2 * EDGE) * Math.max(0, Math.min(1, (ts - from) / Math.max(1, to - from)));
    const above = known.filter((point) => point.seconds > top).length;
    const day = (ts: number) => formatDay(new Date(ts * 1000).toISOString());
    const count = (kind: Kind) => known.filter((point) => pointKind(point) === kind).length;

    return (
        <Card style={styles.card}>
            <View style={styles.row}>
                <Text variant="headline" weight="medium">
                    Duration of each run
                </Text>
                <Text variant="micro" mono tone="tertiary">
                    top {runDuration(top)}
                </Text>
            </View>
            <View
                accessible
                accessibilityRole="image"
                accessibilityLabel={`${plural(known.length, "run", "runs")}, ${count("slow")} slow, ${count("failed")} failed. Usual time ${runDuration(usualSeconds)}.`}
                style={styles.chart}
                onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            >
                {width > 0 ? (
                    <Svg width={width} height={HEIGHT}>
                        <Line x1={0} x2={width} y1={HEIGHT - 1} y2={HEIGHT - 1} stroke={t.line} strokeWidth={1} />
                        {usualSeconds !== null ? (
                            <Line x1={0} x2={width} y1={yOf(usualSeconds)} y2={yOf(usualSeconds)} stroke={t.textSecondary} strokeWidth={1} strokeDasharray="4,4" />
                        ) : null}
                        {known.map((point) => (
                            <Mark key={point.id} kind={pointKind(point)} x={xOf(point.startedAt)} y={yOf(point.seconds)} t={t} />
                        ))}
                    </Svg>
                ) : null}
            </View>
            <View style={styles.row}>
                <Text variant="micro" mono tone="tertiary">
                    {day(from)}
                </Text>
                <Text variant="micro" mono tone="tertiary">
                    {day(to)}
                </Text>
            </View>
            <View style={styles.legend}>
                {KINDS.map(({ kind, label }) => (
                    <View key={kind} style={styles.key}>
                        <Svg width={12} height={12}>
                            <Mark kind={kind} x={6} y={6} t={t} />
                        </Svg>
                        <Text variant="caption" tone="secondary">
                            {label}
                        </Text>
                    </View>
                ))}
                {usualSeconds !== null ? (
                    <Text variant="caption" tone="secondary">
                        Dashed line: usual, {runDuration(usualSeconds)}
                    </Text>
                ) : null}
            </View>
            {above > 0 ? (
                <Text variant="caption" tone="secondary">
                    {plural(above, "run is", "runs are")} longer than the scale and shown at the top.
                </Text>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.sm },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md },
    chart: { height: HEIGHT, width: "100%" },
    legend: { flexDirection: "row", flexWrap: "wrap", columnGap: space.lg, rowGap: space.xs },
    key: { flexDirection: "row", alignItems: "center", gap: space.xs },
});
