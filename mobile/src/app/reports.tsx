import { useRouter } from "expo-router";
import { CaretRight, CheckCircle } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { getOutagePeriod, listClientReports, summarizeOutages, uptimeText, type ClientReportSummary } from "@/core/reports";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { formatDuration } from "@/ui/format";
import { Header } from "@/ui/Header";
import { LoadFailed } from "@/ui/LoadFailed";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { StatTile } from "@/ui/StatTile";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useLoad } from "@/ui/useLoad";

const RANGES = [7, 30, 90].map((days) => ({ value: days, label: `${days} days` }));
const MAX_MONITORS = 10;

const time = (ms: number | null): string => (ms === null ? "None" : formatDuration(ms / 1000));

/** Client reports of this month, and what the outages of the last days add up to. */
export default function ReportsScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [days, setDays] = useState(30);
    const reports = useLoad(
        useCallback(() => listClientReports(request), [request]),
        live
    );
    const period = useLoad(
        useCallback(() => getOutagePeriod(request, days), [request, days]),
        live
    );
    const summary = period.data ? summarizeOutages(period.data.outages, period.data.from, period.data.to) : null;

    function refresh() {
        reports.reload();
        period.reload();
    }

    return (
        <Screen scroll edges={["top", "bottom"]} onRefresh={refresh} refreshing={reports.refreshing || period.refreshing}>
            <Header title="Reports" left="menu" />
            <ConnectionBanner />

            <View style={styles.section}>
                <Text variant="headline" weight="medium" accessibilityRole="header">
                    Client reports this month
                </Text>
                {reports.error ? <LoadFailed error={reports.error} busy={reports.refreshing} onRetry={reports.reload} /> : null}
                {!reports.data && !reports.error ? <Skeleton height={64} /> : null}
                {reports.data?.length === 0 ? <Text tone="secondary">No client reports yet. Set one up in the web app, in the Client report tab of a brand.</Text> : null}
                {reports.data && reports.data.length > 0 ? (
                    <Card style={styles.rows}>
                        {reports.data.map((report, index) => (
                            <Pressable
                                key={report.id}
                                accessibilityRole="button"
                                onPress={() => router.push({ pathname: "/report/[token]", params: { token: report.token, brand: report.brand } })}
                                style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}
                            >
                                <View style={styles.grow}>
                                    <Text weight="medium">{report.brand}</Text>
                                    <PromiseLine report={report} />
                                </View>
                                <CaretRight size={20} color={t.textTertiary} />
                            </Pressable>
                        ))}
                    </Card>
                ) : null}
            </View>

            <View style={styles.section}>
                <Text variant="headline" weight="medium" accessibilityRole="header">
                    Outages
                </Text>
                <SegmentedControl label="Period" options={RANGES} value={days} onChange={setDays} />
                {period.error ? <LoadFailed error={period.error} busy={period.refreshing} onRetry={period.reload} /> : null}
                {!summary && !period.error ? (
                    <>
                        <Skeleton height={88} />
                        <Skeleton height={88} />
                    </>
                ) : null}
                {summary?.count === 0 ? <EmptyState icon={CheckCircle} title="No outages in this period" description="Choose a longer period to see older ones." /> : null}
                {summary && summary.count > 0 ? (
                    <>
                        {period.data?.truncated ? (
                            <Text variant="caption" tone="secondary">
                                This period has more than 5,000 outages. Only the newest 5,000 are counted.
                            </Text>
                        ) : null}
                        <View style={styles.tiles}>
                            <StatTile label="Outages" value={String(summary.count)} />
                            <StatTile label="Time to acknowledge" value={time(summary.toAcknowledge)} hint="Average, of outages someone acknowledged" />
                        </View>
                        <View style={styles.tiles}>
                            <StatTile label="Time to recover" value={time(summary.toRecover)} hint="Average, of outages that ended" />
                            <StatTile label="Time between outages" value={time(summary.between)} hint="Average. Outages at the same time count once" />
                        </View>
                        <Text variant="caption" tone="secondary" style={styles.listTitle}>
                            Monitors with the most outages
                        </Text>
                        <Card style={styles.rows}>
                            {summary.monitors.slice(0, MAX_MONITORS).map((monitor, index) => (
                                <Pressable
                                    key={monitor.id}
                                    accessibilityRole="button"
                                    onPress={() => router.push({ pathname: "/monitor/[id]", params: { id: String(monitor.id) } })}
                                    style={[styles.row, index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line }]}
                                >
                                    <View style={styles.grow}>
                                        <Text weight="medium">{monitor.name}</Text>
                                        <Text variant="caption" tone="secondary">
                                            {monitor.count === 1 ? "1 outage" : `${monitor.count} outages`}, {time(monitor.downMs)} down
                                        </Text>
                                    </View>
                                    <CaretRight size={20} color={t.textTertiary} />
                                </Pressable>
                            ))}
                        </Card>
                    </>
                ) : null}
            </View>
        </Screen>
    );
}

function PromiseLine({ report: { promise, target } }: { report: ClientReportSummary }) {
    if (!promise) {
        return (
            <Text variant="caption" tone="secondary">
                No checks this month yet, target {target}%
            </Text>
        );
    }
    return (
        <>
            <Text variant="caption" tone="secondary">
                {uptimeText(promise.uptime)} uptime, target {target}%
            </Text>
            <Text variant="caption" tone={promise.met ? "secondary" : "down"}>
                {promise.met ? `${time(promise.leftMs)} of downtime left` : "Allowed downtime is used up"}
            </Text>
        </>
    );
}

const styles = StyleSheet.create({
    section: { gap: space.md, marginTop: space.lg },
    tiles: { flexDirection: "row", gap: space.sm },
    listTitle: { marginTop: space.sm },
    rows: { paddingVertical: 0 },
    row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, paddingVertical: space.sm },
    grow: { flex: 1, gap: 2 },
});
