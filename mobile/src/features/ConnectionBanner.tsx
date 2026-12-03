import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/** Shown while the live connection is not working. The data on screen is the last known state. */
export function ConnectionBanner() {
    const state = useApp((s) => s.connectionState);
    const { t } = useTheme();
    if (state === "live") {
        return null;
    }
    const text = state === "connecting" ? "Connecting to your server" : "Can't reach your server. Showing the last known state.";
    return (
        <View accessibilityRole="alert" style={[styles.banner, { backgroundColor: t.warnTint, borderColor: t.warn }]}>
            <Text variant="caption" tone="warn">
                {text}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    banner: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, paddingVertical: space.sm, paddingHorizontal: space.md, marginBottom: space.md },
});
