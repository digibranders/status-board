import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { CHART_RANGES, getResponseChart, type ChartPoint, type ChartRange } from "@/core/monitors/insight";
import { UsageAreaChart } from "@/features/servers/UsageAreaChart";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { space } from "@/ui/tokens";

/** How fast the monitor answered over a chosen time. */
export function ResponseChart({ monitorId }: { monitorId: number }) {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [range, setRange] = useState<ChartRange>("24h");
    const [retries, setRetries] = useState(0);
    const [result, setResult] = useState<{ range: ChartRange; points: ChartPoint[]; error: string } | null>(null);

    useEffect(() => {
        if (!live) {
            return undefined;
        }
        let active = true;
        getResponseChart(request, monitorId, range)
            .then((points) => active && setResult({ range, points, error: "" }))
            .catch((e: unknown) => active && setResult({ range, points: [], error: messageOf(e) }));
        return () => {
            active = false;
        };
    }, [request, live, monitorId, range, retries]);

    const current = result?.range === range ? result : null;
    return (
        <View style={styles.box}>
            <SegmentedControl label="Time range" options={CHART_RANGES} value={range} onChange={setRange} />
            <UsageAreaChart
                title="Response time"
                points={current?.points ?? []}
                unit="ms"
                loading={!current}
                error={current?.error}
                onRetry={() => {
                    setResult(null);
                    setRetries((n) => n + 1);
                }}
            />
        </View>
    );
}

const styles = StyleSheet.create({
    box: { gap: space.sm, marginTop: space.md },
});
