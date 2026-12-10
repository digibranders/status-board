import { StyleSheet, View } from "react-native";
import { barHeights } from "./format";
import { useTheme } from "./theme";

/** Counts over time as thin bars, for example errors per hour. Decorative: the total is always given in words. */
export function CountBars({ values, height = 20, barWidth = 3 }: { values: number[]; height?: number; barWidth?: number }) {
    const { t } = useTheme();
    const heights = barHeights(values, height);
    return (
        <View style={[styles.row, { height }]} accessibilityElementsHidden importantForAccessibility="no">
            {heights.map((barHeight, index) => (
                <View key={index} style={{ width: barWidth, height: barHeight, borderRadius: 1, backgroundColor: (values[index] ?? 0) > 0 ? t.accent : t.line }} />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "flex-end", gap: 1.5 },
});
