import { useLocalSearchParams } from "expo-router";
import { useCallback, useState } from "react";
import { Share, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { addMonths, clientReportLink, getClientReport, uptimeText, verdictOf, type ClientReport } from "@/core/reports";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatDay, formatDuration } from "@/ui/format";
import { Header } from "@/ui/Header";
import { LoadFailed } from "@/ui/LoadFailed";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { StatTile } from "@/ui/StatTile";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useLoad } from "@/ui/useLoad";

function monthName(month: string): string {
    const [year = 0, number = 1] = month.split("-").map(Number);
    return new Date(year, number - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" });
}

/** The monthly report as the client sees it. */
export default function ClientReportScreen() {
    const { token, brand } = useLocalSearchParams<{ token: string; brand?: string }>();
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    // Null is the current month, which only the server knows in its own time zone
    const [month, setMonth] = useState<string | null>(null);
    const { data: report, error, refreshing, reload } = useLoad(useCallback(() => getClientReport(serverUrl, token, month), [serverUrl, token, month]));
    const shown = month ?? report?.month;
    // A month too far back has no report, and the way forward must stay open
    const canGoNext = report ? report.finished : Boolean(error && month);

    return (
        <Screen scroll edges={["top", "bottom"]} onRefresh={reload} refreshing={refreshing}>
            <Header title={report?.brand ?? brand ?? "Client report"} />
            <View style={styles.content}>
                {shown ? (
                    <>
                        <Text variant="title" weight="medium" accessibilityRole="header">
                            {monthName(shown)}
                            {report && !report.finished ? " so far" : ""}
                        </Text>
                        <View style={styles.pair}>
                            <Button variant="secondary" label="Previous month" disabled={!report} onPress={() => setMonth(addMonths(shown, -1))} style={styles.grow} />
                            <Button variant="secondary" label="Next month" disabled={!canGoNext} onPress={() => setMonth(addMonths(shown, 1))} style={styles.grow} />
                        </View>
                    </>
                ) : null}
                {error ? <LoadFailed error={error} busy={refreshing} onRetry={reload} /> : null}
                {!report && !error ? (
                    <>
                        <Skeleton height={64} />
                        <Skeleton height={88} />
                        <Skeleton height={160} />
                    </>
                ) : null}
                {report ? (
                    <>
                        <ReportBody report={report} />
                        <Button label="Share report" onPress={() => void Share.share({ message: clientReportLink(serverUrl, token, report.month) }).catch(() => undefined)} />
                        <Text variant="caption" tone="secondary">
                            Anyone with the link can read the report.
                        </Text>
                    </>
                ) : null}
            </View>
        </Screen>
    );
}

function ReportBody({ report }: { report: ClientReport }) {
    const { promise } = report;
    // In the time zone of the report, not of the phone
    const clock = (ms: number) => new Date(ms).toLocaleString(undefined, { timeZone: report.timezone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
    return (
        <>
            <Card tint={promise && !promise.met ? "down" : undefined}>
                <Text weight="medium">{verdictOf(report)}</Text>
            </Card>
            {promise ? (
                <>
                    <View style={styles.pair}>
                        <StatTile label="Uptime" value={uptimeText(promise.uptime)} />
                        <StatTile label="Target" value={`${report.target}%`} />
                    </View>
                    <View style={styles.pair}>
                        <StatTile label="Downtime" value={formatDuration(promise.downMs / 1000)} />
                        {report.errors ? <StatTile label="Errors fixed" value={String(report.errors.fixed)} /> : null}
                    </View>
                </>
            ) : null}

            <Card style={styles.list}>
                <Text variant="headline" weight="medium" accessibilityRole="header">
                    Outages
                </Text>
                {report.outages.length === 0 ? <Text tone="secondary">There were no outages.</Text> : null}
                {report.outages.map((outage) => (
                    <View key={outage.start} style={styles.item}>
                        <Text weight="medium">
                            {clock(outage.start)}, {formatDuration((outage.end - outage.start) / 1000)}
                            {outage.ongoing ? " (ongoing)" : ""}
                        </Text>
                        <Text>{outage.services.join(", ")}</Text>
                        {outage.cause ? (
                            <Text variant="caption" tone="secondary">
                                {outage.cause}
                            </Text>
                        ) : null}
                    </View>
                ))}
            </Card>

            <Card style={styles.list}>
                <Text variant="headline" weight="medium" accessibilityRole="header">
                    Services
                </Text>
                {report.services.map((service) => (
                    <View key={service.name} style={styles.item}>
                        <Text>{service.name}</Text>
                        <Text variant="caption" tone="secondary">
                            {service.uptime === null ? "Not checked" : `${uptimeText(service.uptime)} uptime`}
                            {service.responseMs === null ? "" : `, ${service.responseMs} ms average response`}
                        </Text>
                    </View>
                ))}
            </Card>

            {report.expiries.length > 0 ? (
                <Card style={styles.list}>
                    <Text variant="headline" weight="medium" accessibilityRole="header">
                        Renewals
                    </Text>
                    {report.expiries.map((item) => (
                        <View key={item.kind + item.name} style={styles.item}>
                            <Text>{item.name}</Text>
                            <Text variant="caption" tone="secondary">
                                {item.kind === "domain" ? "Domain" : "Certificate"}, {formatDay(item.at)}
                            </Text>
                        </View>
                    ))}
                </Card>
            ) : null}

            <Text variant="caption" tone="secondary">
                Outages at the same time count once. Planned maintenance does not count. Times are in {report.timezone}.
            </Text>
        </>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.md, paddingTop: space.md },
    pair: { flexDirection: "row", gap: space.sm },
    grow: { flex: 1 },
    list: { gap: space.md },
    item: { gap: 2 },
});
