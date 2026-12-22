import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getMonitorExtras, regionName, RUN_LABELS, type MonitorExtras as Extras } from "@/core/monitors/insight";
import { Card } from "@/ui/Card";
import { formatDuration } from "@/ui/format";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

const RUNS_SHOWN = 10;

function runTime(ms: number | null): string {
    if (ms === null) {
        return "-";
    }
    return ms < 1000 ? `${ms} ms` : formatDuration(ms / 1000);
}

/** Runs of a scheduled job and response times by region. Empty for other monitors and on older servers. */
export function MonitorExtras({ monitorId, lastBeat }: { monitorId: number; /** Changes when a job reports in */ lastBeat?: string }) {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [extras, setExtras] = useState<Extras | null>(null);

    useEffect(() => {
        if (!live) {
            return undefined;
        }
        let active = true;
        getMonitorExtras(request, monitorId)
            .then((result) => active && setExtras(result))
            .catch(() => undefined);
        return () => {
            active = false;
        };
    }, [request, live, monitorId, lastBeat]);

    if (!extras) {
        return null;
    }
    const { schedule, runs, regions } = extras;
    return (
        <>
            {schedule || runs.length > 0 ? (
                <Card style={styles.card}>
                    <Text variant="headline" weight="medium">
                        Job runs
                    </Text>
                    {schedule ? (
                        <Text variant="caption" tone="secondary">
                            Expected on the schedule {schedule.text} ({schedule.timezone}).
                        </Text>
                    ) : null}
                    {runs.length === 0 ? (
                        <Text variant="caption" tone="secondary">
                            No run time yet. Call the address with status=start when the job starts.
                        </Text>
                    ) : null}
                    {runs.slice(0, RUNS_SHOWN).map((run) => (
                        <View key={run.id} style={styles.row}>
                            <View style={styles.text}>
                                <Text tone={run.status === "failed" ? "down" : "primary"}>{RUN_LABELS[run.status] ?? run.status}</Text>
                                <Text variant="caption" tone="secondary" numberOfLines={2}>
                                    {new Date(run.startedAt).toLocaleString()}
                                    {run.message ? `, ${run.message}` : ""}
                                </Text>
                            </View>
                            <Text mono>{runTime(run.durationMs)}</Text>
                        </View>
                    ))}
                </Card>
            ) : null}
            {regions ? (
                <Card style={styles.card}>
                    <Text variant="headline" weight="medium">
                        Response by region
                    </Text>
                    <Text variant="caption" tone="secondary">
                        {regions.length > 0
                            ? "Average of the last 7 days, measured once an hour from public probes."
                            : "The first measurement is made within an hour."}
                    </Text>
                    {regions.map((row) => (
                        <View key={row.region} style={styles.row}>
                            <View style={styles.text}>
                                <Text>{regionName(row.region)}</Text>
                                {row.failed > 0 ? (
                                    <Text variant="caption" tone="warn">
                                        No answer {row.failed} of {row.checks} times
                                    </Text>
                                ) : null}
                            </View>
                            <Text mono>{row.averageMs === null ? "-" : `${row.averageMs} ms`}</Text>
                        </View>
                    ))}
                </Card>
            ) : null}
        </>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.sm, marginTop: space.md },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 48 },
    text: { flex: 1, gap: 2 },
});
