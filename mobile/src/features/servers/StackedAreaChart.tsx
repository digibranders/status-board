import { useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Path } from "react-native-svg";
import { formatBytes, formatCores, seriesColorHex, summarisePoints } from "@/core/servers/format";
import type { StackedPoint, StackedSeries } from "@/core/servers/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { formatClock } from "@/ui/format";
import { space } from "@/ui/tokens";

function formatMetric(value: number, metric: "cpu" | "mem"): string {
    return metric === "cpu" ? formatCores(value) : formatBytes(value);
}

export function StackedAreaChart({
    title,
    caption,
    series,
    host,
    capacity,
    hostLabel = "Host total",
    metric,
    loading = false,
    error = "",
    onRetry,
}: {
    title: string;
    caption?: string;
    series: StackedSeries[];
    host: StackedPoint[];
    capacity?: { cpuMillicores: number | null; memBytes: number | null } | null;
    hostLabel?: string;
    metric: "cpu" | "mem";
    loading?: boolean;
    error?: string;
    onRetry?: () => void;
}) {
    const { t } = useTheme();
    const [width, setWidth] = useState(0);
    const height = 148;

    const tsSet = new Set<number>();
    for (const pt of host) {
        if (Number.isFinite(pt.ts)) {
            tsSet.add(pt.ts);
        }
    }
    for (const s of series) {
        for (const pt of s.points ?? []) {
            if (Number.isFinite(pt.ts)) {
                tsSet.add(pt.ts);
            }
        }
    }
    const timestamps = Array.from(tsSet).sort((a, b) => a - b);

    const seriesMaps = series.map((s) => {
        const m = new Map<number, number>();
        for (const pt of s.points ?? []) {
            if (pt.value !== null && Number.isFinite(pt.value)) {
                m.set(pt.ts, Math.max(0, pt.value));
            }
        }
        return m;
    });
    const hostMap = new Map<number, number>();
    for (const pt of host) {
        if (pt.value !== null && Number.isFinite(pt.value)) {
            hostMap.set(pt.ts, Math.max(0, pt.value));
        }
    }

    let yMax = 0;
    const cumBottom: number[][] = series.map(() => []);
    const cumTop: number[][] = series.map(() => []);
    for (let i = 0; i < timestamps.length; i++) {
        const ts = timestamps[i]!;
        let running = 0;
        for (let sIdx = 0; sIdx < series.length; sIdx++) {
            const val = seriesMaps[sIdx]!.get(ts) ?? 0;
            cumBottom[sIdx]!.push(running);
            running += val;
            cumTop[sIdx]!.push(running);
        }
        const hostVal = hostMap.get(ts) ?? 0;
        if (running > yMax) {
            yMax = running;
        }
        if (hostVal > yMax) {
            yMax = hostVal;
        }
    }
    const capVal = metric === "cpu" ? capacity?.cpuMillicores : capacity?.memBytes;
    if (capVal && capVal > yMax && yMax > 0) {
        yMax = Math.min(capVal, yMax * 1.15);
    }
    const safeYMax = Math.max(1e-6, yMax);
    const padTop = 8;
    const padBottom = 4;
    const innerH = height - padTop - padBottom;
    const minTs = timestamps[0] ?? 0;
    const maxTs = timestamps[timestamps.length - 1] ?? minTs;
    const tsSpan = maxTs - minTs;
    const xOf = (ts: number) => (tsSpan <= 0 ? width / 2 : ((ts - minTs) / tsSpan) * width);
    const yOf = (val: number) => padTop + innerH - Math.min(1, Math.max(0, val / safeYMax)) * innerH;

    const hostSummary = summarisePoints(host);
    const hasData = timestamps.length > 0 && (series.length > 0 || hostSummary !== null);

    let hostLinePath = "";
    if (width > 0 && tsSpan > 0) {
        const segs: string[] = [];
        let open = false;
        for (const ts of timestamps) {
            const v = hostMap.get(ts);
            if (v === undefined) {
                open = false;
                continue;
            }
            segs.push(`${open ? "L" : "M"} ${xOf(ts).toFixed(1)} ${yOf(v).toFixed(1)}`);
            open = true;
        }
        hostLinePath = segs.join(" ");
    }

    const colorFor = (s: StackedSeries, idx: number) => (s.scope === -2 ? t.textTertiary : seriesColorHex(idx, t.textTertiary));

    return (
        <Card style={styles.card}>
            <View style={styles.head}>
                <Text variant="headline" weight="medium" style={styles.title}>
                    {title}
                </Text>
                {hostSummary ? (
                    <Text variant="caption" mono weight="medium">
                        {formatMetric(hostSummary.latest, metric)}
                    </Text>
                ) : null}
            </View>
            {caption ? (
                <Text variant="caption" tone="tertiary">
                    {caption}
                </Text>
            ) : null}

            {loading ? (
                <Skeleton height={height} />
            ) : error ? (
                <View style={styles.error}>
                    <Text variant="caption" tone="down">
                        {error}
                    </Text>
                    {onRetry ? <Button variant="secondary" label="Try again" onPress={onRetry} /> : null}
                </View>
            ) : !hasData ? (
                <View style={[styles.empty, { borderColor: t.line }]}>
                    <Text variant="caption" tone="tertiary">
                        No data in this range yet
                    </Text>
                </View>
            ) : (
                <>
                    <View style={[styles.chartBox, { height }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
                        {width > 0 ? (
                            <Svg width={width} height={height}>
                                {tsSpan > 0
                                    ? series.map((s, sIdx) => {
                                          const topPts = cumTop[sIdx]!;
                                          const botPts = cumBottom[sIdx]!;
                                          const forward = timestamps
                                              .map((ts, i) => `${i === 0 ? "M" : "L"} ${xOf(ts).toFixed(1)} ${yOf(topPts[i]!).toFixed(1)}`)
                                              .join(" ");
                                          const backward = timestamps
                                              .slice()
                                              .reverse()
                                              .map((ts, revI) => {
                                                  const i = timestamps.length - 1 - revI;
                                                  return `L ${xOf(ts).toFixed(1)} ${yOf(botPts[i]!).toFixed(1)}`;
                                              })
                                              .join(" ");
                                          const d = `${forward} ${backward} Z`;
                                          const fill = colorFor(s, sIdx);
                                          return <Path key={`${s.scope}-${s.name}`} d={d} fill={fill} fillOpacity={0.72} />;
                                      })
                                    : series.map((s, sIdx) => {
                                          const pt = cumTop[sIdx]?.[0];
                                          if (pt === undefined) {
                                              return null;
                                          }
                                          return <Circle key={`${s.scope}-${s.name}`} cx={width / 2} cy={yOf(pt)} r={4} fill={colorFor(s, sIdx)} />;
                                      })}
                                {hostLinePath ? (
                                    <Path d={hostLinePath} fill="none" stroke={t.text} strokeWidth={1.6} strokeDasharray="4,3" />
                                ) : tsSpan <= 0 && hostSummary ? (
                                    <Circle cx={width / 2} cy={yOf(hostSummary.latest)} r={4} fill={t.text} />
                                ) : null}
                            </Svg>
                        ) : null}
                    </View>

                    <View style={styles.axis}>
                        <Text variant="micro" mono tone="tertiary">
                            {timestamps[0] ? formatClock(Math.abs(timestamps[0]) < 1e12 ? timestamps[0] * 1000 : timestamps[0]) : ""}
                        </Text>
                        <Text variant="micro" mono tone="tertiary">
                            {timestamps[timestamps.length - 1]
                                ? formatClock(
                                      Math.abs(timestamps[timestamps.length - 1]!) < 1e12
                                          ? timestamps[timestamps.length - 1]! * 1000
                                          : timestamps[timestamps.length - 1]!
                                  )
                                : ""}
                        </Text>
                    </View>

                    <View style={styles.legend}>
                        {series.map((s, idx) => {
                            const sum = summarisePoints(s.points ?? []);
                            return (
                                <View key={`${s.scope}-${s.name}`} style={styles.legendRow}>
                                    <View style={[styles.swatch, { backgroundColor: colorFor(s, idx) }]} />
                                    <Text variant="caption" numberOfLines={1} style={styles.legendName}>
                                        {s.name}
                                    </Text>
                                    <Text variant="caption" mono tone="secondary">
                                        {sum ? formatMetric(sum.latest, metric) : "-"}
                                    </Text>
                                </View>
                            );
                        })}
                        {hostSummary ? (
                            <View style={styles.legendRow}>
                                <View style={[styles.swatchLine, { backgroundColor: t.text }]} />
                                <Text variant="caption" tone="secondary" style={styles.legendName}>
                                    {hostLabel}
                                </Text>
                                <Text variant="caption" mono weight="medium">
                                    {formatMetric(hostSummary.latest, metric)}
                                </Text>
                            </View>
                        ) : null}
                    </View>
                </>
            )}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.sm },
    head: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
    title: { flex: 1 },
    chartBox: { width: "100%", overflow: "hidden" },
    axis: { flexDirection: "row", justifyContent: "space-between" },
    legend: { gap: 4, marginTop: 2 },
    legendRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
    swatch: { width: 10, height: 10, borderRadius: 2, flexShrink: 0 },
    swatchLine: { width: 10, height: 2, flexShrink: 0 },
    legendName: { flex: 1 },
    empty: { minHeight: 84, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", padding: space.md },
    error: { gap: space.sm, paddingVertical: space.sm },
});
