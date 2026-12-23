import { StyleSheet, View } from "react-native";
import { plural } from "@/core/runners/format";
import { Card } from "@/ui/Card";
import { formatDay } from "@/ui/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const HEIGHT = 96;

/** Jobs per day, with the failed ones at the foot of each bar. */
export function DayBars({ days }: { days: [number, number, number][] }) {
    const { t } = useTheme();
    const most = Math.max(1, ...days.map(([, runs]) => runs));
    const failed = days.reduce((sum, [, , count]) => sum + count, 0);
    const label = (ts: number | undefined) => (ts === undefined ? "" : formatDay(new Date(ts * 1000).toISOString()));
    return (
        <Card style={styles.card}>
            <View style={styles.row}>
                <Text variant="headline" weight="medium">
                    Jobs per day
                </Text>
                <Text variant="micro" mono tone="tertiary">
                    most {most}
                </Text>
            </View>
            <View accessible accessibilityRole="image" accessibilityLabel={`Jobs per day, at most ${most}. ${plural(failed, "job", "jobs")} failed in all.`} style={styles.bars}>
                {days.map(([ts, runs, bad]) => (
                    <View key={ts} style={styles.day}>
                        <View style={{ height: ((runs - bad) / most) * HEIGHT, backgroundColor: t.accent }} />
                        <View style={{ height: (bad / most) * HEIGHT, backgroundColor: t.down }} />
                        <View style={{ height: 1, backgroundColor: t.line }} />
                    </View>
                ))}
            </View>
            <View style={styles.row}>
                <Text variant="micro" mono tone="tertiary">
                    {label(days[0]?.[0])}
                </Text>
                <Text variant="micro" mono tone="tertiary">
                    {label(days.at(-1)?.[0])}
                </Text>
            </View>
            {failed > 0 ? (
                <Text variant="caption" tone="secondary">
                    The red foot of a bar is the jobs that failed: {failed} in all.
                </Text>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.sm },
    row: { flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", gap: space.md },
    bars: { flexDirection: "row", alignItems: "flex-end", gap: 2, height: HEIGHT + 1 },
    day: { flex: 1, justifyContent: "flex-end" },
});
