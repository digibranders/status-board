import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Circle, Defs, Line, LinearGradient, Path, Stop } from "react-native-svg";
import { formatBytes, formatCores, formatPercent, formatRate, summarisePoints } from "@/core/servers/format";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { formatClock, formatDay } from "@/ui/format";
import { space } from "@/ui/tokens";

export type ChartUnit = "percent" | "rate" | "bytes" | "cores" | "number" | "ms";

function formatValue(value: number, unit: ChartUnit): string {
    switch (unit) {
        case "percent":
            return formatPercent(value);
        case "rate":
            return formatRate(value);
        case "bytes":
            return formatBytes(value);
        case "cores":
            return formatCores(value);
        case "ms":
            return `${Math.round(value)} ms`;
        default:
            return value.toFixed(2);
    }
}

export function UsageAreaChart({
    title,
    caption,
    points,
    unit,
    max: fixedMax,
    loading = false,
    error = "",
    emptyText = "No data in this range yet",
    onRetry,
}: {
    title: string;
    caption?: string;
    points: { ts: number; value: number | null }[];
    unit: ChartUnit;
    max?: number;
    loading?: boolean;
    error?: string;
    emptyText?: string;
    onRetry?: () => void;
}) {
    const { t } = useTheme();
    const rawId = useId();
    const gradId = `usage-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const [width, setWidth] = useState(0);
    const height = 128;

    const sorted = points.slice().sort((a, b) => a.ts - b.ts);
    const summary = summarisePoints(sorted);
    const valid = sorted.filter((p) => p.value !== null && Number.isFinite(p.value)) as { ts: number; value: number }[];
    const yMax = fixedMax ?? Math.max(1e-6, ...valid.map((p) => p.value), 0);
    const yMin = 0;
    const span = yMax - yMin || 1;
    const padTop = 8;
    const padBottom = 6;
    const innerH = height - padTop - padBottom;

    // Build segmented line + area paths so null gaps break the line instead of bridging across outages
    const segments: { x: number; y: number }[][] = [];
    if (width > 0 && sorted.length > 0) {
        const minTs = sorted[0]!.ts;
        const maxTs = sorted[sorted.length - 1]!.ts;
        const tsSpan = maxTs - minTs;
        let current: { x: number; y: number }[] = [];
        for (let i = 0; i < sorted.length; i++) {
            const pt = sorted[i]!;
            if (pt.value === null || !Number.isFinite(pt.value)) {
                if (current.length > 0) {
                    segments.push(current);
                    current = [];
                }
                continue;
            }
            const x = tsSpan <= 0 ? width / 2 : ((pt.ts - minTs) / tsSpan) * width;
            const y = padTop + innerH - Math.max(0, Math.min(1, (pt.value - yMin) / span)) * innerH;
            current.push({ x, y });
        }
        if (current.length > 0) {
            segments.push(current);
        }
    }

    const firstTs = sorted[0]?.ts;
    const lastTs = sorted[sorted.length - 1]?.ts;

    // A clock time says nothing once the chart covers several days
    const axisTime = (ts: number | undefined) => {
        if (!ts || !firstTs || !lastTs) {
            return "";
        }
        const inMs = (value: number) => (Math.abs(value) < 1e12 ? value * 1000 : value);
        return inMs(lastTs) - inMs(firstTs) > 36 * 3600 * 1000 ? formatDay(new Date(inMs(ts)).toISOString()) : formatClock(inMs(ts));
    };

    return (
        <Card style={styles.card}>
            <View style={styles.head}>
                <Text variant="headline" weight="medium" style={styles.title}>
                    {title}
                </Text>
                {summary ? (
                    <Text variant="caption" mono weight="medium" tone="accent">
                        {formatValue(summary.latest, unit)}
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
            ) : !summary ? (
                <View style={[styles.empty, { borderColor: t.line }]}>
                    <Text variant="caption" tone="tertiary">
                        {emptyText}
                    </Text>
                </View>
            ) : (
                <>
                    <View style={[styles.chartBox, { height }]} onLayout={(e) => setWidth(e.nativeEvent.layout.width)}>
                        {width > 0 ? (
                            <Svg width={width} height={height}>
                                <Defs>
                                    <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                                        <Stop offset="0" stopColor={t.accent} stopOpacity={0.28} />
                                        <Stop offset="1" stopColor={t.accent} stopOpacity={0.02} />
                                    </LinearGradient>
                                </Defs>
                                {[0.25, 0.5, 0.75].map((ratio) => (
                                    <Line
                                        key={ratio}
                                        x1={0}
                                        y1={padTop + innerH * ratio}
                                        x2={width}
                                        y2={padTop + innerH * ratio}
                                        stroke={t.line}
                                        strokeWidth={1}
                                        strokeDasharray="3,3"
                                    />
                                ))}
                                {segments.map((seg, idx) => {
                                    if (seg.length === 1) {
                                        const pt = seg[0]!;
                                        return <Circle key={`c-${idx}`} cx={pt.x} cy={pt.y} r={3} fill={t.accent} />;
                                    }
                                    const line = seg.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
                                    const area = `${line} L ${seg[seg.length - 1]!.x.toFixed(1)} ${height - padBottom} L ${seg[0]!.x.toFixed(1)} ${height - padBottom} Z`;
                                    return <Path key={`a-${idx}`} d={area} fill={`url(#${gradId})`} />;
                                })}
                                {segments.map((seg, idx) =>
                                    seg.length > 1 ? (
                                        <Path
                                            key={`l-${idx}`}
                                            d={seg.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ")}
                                            fill="none"
                                            stroke={t.accent}
                                            strokeWidth={1.8}
                                            strokeLinejoin="round"
                                        />
                                    ) : null
                                )}
                            </Svg>
                        ) : null}
                    </View>
                    <View style={styles.axis}>
                        <Text variant="micro" mono tone="tertiary">
                            {axisTime(firstTs)}
                        </Text>
                        <Text variant="micro" mono tone="tertiary">
                            Min {formatValue(summary.min, unit)}, max {formatValue(summary.max, unit)}
                        </Text>
                        <Text variant="micro" mono tone="tertiary">
                            {axisTime(lastTs)}
                        </Text>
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
    axis: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: space.xs },
    empty: { minHeight: 84, borderRadius: 10, borderWidth: StyleSheet.hairlineWidth, alignItems: "center", justifyContent: "center", padding: space.md },
    error: { gap: space.sm, paddingVertical: space.sm },
});
