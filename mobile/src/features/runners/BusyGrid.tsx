import { StyleSheet, View } from "react-native";
import type { BusyWeek } from "@/core/runners/format";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

export const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
const HOUR_MARKS = ["00", "06", "12", "18"] as const;

/** Busy time by weekday and hour. A darker cell was busier, and a dot means that a job had to wait. */
export function BusyGrid({ week: { grid, waited, peak } }: { week: BusyWeek }) {
    const { t } = useTheme();
    const most = peak?.busySeconds ?? 0;
    const label = peak
        ? `Busy time by weekday and hour. Busiest on ${WEEKDAYS[peak.day]} from ${String(peak.hour).padStart(2, "0")}:00.`
        : "Busy time by weekday and hour. No busy hour.";
    return (
        <Card style={styles.card}>
            <View accessible accessibilityRole="image" accessibilityLabel={label} style={styles.grid}>
                {grid.map((hours, day) => (
                    <View key={day} style={styles.row}>
                        <Text variant="micro" tone="secondary" maxFontSizeMultiplier={1.2} style={styles.day}>
                            {WEEKDAYS[day]}
                        </Text>
                        {hours.map((busy, hour) => (
                            <View key={hour} style={[styles.cell, { backgroundColor: t.line }]}>
                                {busy > 0 ? <View style={[StyleSheet.absoluteFill, { backgroundColor: t.accent, opacity: 0.25 + 0.75 * (busy / most) }]} /> : null}
                                {waited[day]![hour] ? <View style={[styles.dot, { backgroundColor: t.text }]} /> : null}
                            </View>
                        ))}
                    </View>
                ))}
                <View style={styles.row}>
                    <View style={styles.day} />
                    {HOUR_MARKS.map((hour) => (
                        <Text key={hour} variant="micro" mono tone="tertiary" maxFontSizeMultiplier={1.2} style={styles.mark}>
                            {hour}
                        </Text>
                    ))}
                </View>
            </View>
            <Text variant="caption" tone="secondary">
                A stronger colour means a busier hour. A dot means a job waited over 2 minutes.
            </Text>
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.md },
    grid: { gap: 2 },
    row: { flexDirection: "row", alignItems: "center", gap: 2 },
    day: { width: 30 },
    cell: { flex: 1, height: 22, borderRadius: 2, overflow: "hidden", alignItems: "center", justifyContent: "center" },
    dot: { width: 4, height: 4, borderRadius: 2 },
    mark: { flex: 1 },
});
