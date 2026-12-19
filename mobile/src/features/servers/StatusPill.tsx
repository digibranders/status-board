import { StyleSheet, View } from "react-native";
import { statusLabel } from "@/core/servers/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

export function StatusPill({ status }: { status: string | null | undefined }) {
    const { t } = useTheme();
    const key = status ?? "unknown";
    const dotColor =
        key === "up"
            ? t.up
            : key === "down"
              ? t.down
              : key === "degraded" || key === "maintenance"
                ? t.warn
                : t.paused;
    const textTone =
        key === "up" ? "up" : key === "down" ? "down" : key === "degraded" || key === "maintenance" ? "warn" : "tertiary";
    const bgColor =
        key === "down" ? t.downTint : key === "degraded" || key === "maintenance" ? t.warnTint : t.surfaceHigh;
    const label = key === "paused" ? "Paused" : statusLabel(key);

    return (
        <View style={[styles.pill, { backgroundColor: bgColor, borderColor: t.line }]}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
            <Text variant="micro" weight="medium" tone={textTone}>
                {label}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    pill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: space.sm,
        paddingVertical: 3,
        borderRadius: radius.pill,
        borderWidth: StyleSheet.hairlineWidth,
        flexShrink: 0,
    },
    dot: { width: 6, height: 6, borderRadius: 3 },
});
