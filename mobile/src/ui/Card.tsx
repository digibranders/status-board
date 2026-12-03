import type { ReactNode } from "react";
import { StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

/** A raised surface with a hairline border. Elevation comes from color, not shadow. */
export function Card({ children, tint, style }: { children: ReactNode; tint?: "down" | "warn"; style?: StyleProp<ViewStyle> }) {
    const { t } = useTheme();
    const background = tint === "down" ? t.downTint : tint === "warn" ? t.warnTint : t.surface;
    const border = tint === "down" ? t.down : tint === "warn" ? t.warn : t.line;
    return <View style={[styles.card, { backgroundColor: background, borderColor: border }, style]}>{children}</View>;
}

const styles = StyleSheet.create({
    card: { borderRadius: radius.card, borderWidth: StyleSheet.hairlineWidth, padding: space.lg },
});
