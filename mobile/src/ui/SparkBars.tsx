import { StyleSheet, View } from "react-native";
import type { Heartbeat } from "../core/store/monitorState";
import { DOWN, UP } from "../shared/status";
import { useTheme } from "./theme";

/** The last few check results as thin bars. Decorative: the state is always also given in words. */
export function SparkBars({ beats, count = 20 }: { beats: Pick<Heartbeat, "status" | "time">[]; count?: number }) {
    const { t } = useTheme();
    const recent = beats.slice(-count);
    const padding = Array.from({ length: Math.max(0, count - recent.length) });
    return (
        <View style={styles.row} accessibilityElementsHidden importantForAccessibility="no">
            {padding.map((_, i) => (
                <View key={`p${i}`} style={[styles.bar, { backgroundColor: t.line }]} />
            ))}
            {recent.map((beat) => (
                <View key={beat.time} style={[styles.bar, { backgroundColor: beat.status === UP ? t.up : beat.status === DOWN ? t.down : t.warn }]} />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", gap: 1.5, alignItems: "center", height: 14 },
    bar: { width: 2, height: 14, borderRadius: 1 },
});
