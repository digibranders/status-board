import { StyleSheet, View } from "react-native";
import { useTheme } from "@/ui/theme";
import { radius, type Theme } from "@/ui/tokens";

/** A thin bar for a percent that the text beside it also gives. */
export function Meter({ percent, color = "accent" }: { percent: number | null; color?: keyof Theme }) {
    const { t } = useTheme();
    return (
        <View style={[styles.track, { backgroundColor: t.line }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <View style={[styles.fill, { width: `${percent ?? 0}%`, backgroundColor: t[color] }]} />
        </View>
    );
}

const styles = StyleSheet.create({
    track: { height: 6, borderRadius: radius.pill, overflow: "hidden" },
    fill: { height: 6, borderRadius: radius.pill },
});
