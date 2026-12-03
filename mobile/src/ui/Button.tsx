import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

type Variant = "primary" | "secondary" | "danger" | "ghost";

export function Button({
    label,
    onPress,
    variant = "primary",
    loading = false,
    disabled = false,
    icon,
    accessibilityLabel,
    style,
}: {
    label: string;
    onPress: () => void;
    variant?: Variant;
    loading?: boolean;
    disabled?: boolean;
    icon?: ReactNode;
    /** Defaults to the label. Set it when several buttons share one label and a screen reader needs to tell them apart. */
    accessibilityLabel?: string;
    style?: StyleProp<ViewStyle>;
}) {
    const { t } = useTheme();
    const inactive = disabled || loading;

    const palette = {
        primary: { bg: t.primaryFill, border: t.primaryFill, tone: "onPrimary" as const },
        secondary: { bg: "transparent", border: t.line, tone: "primary" as const },
        danger: { bg: "transparent", border: t.line, tone: "down" as const },
        ghost: { bg: "transparent", border: "transparent", tone: "accent" as const },
    }[variant];

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? label}
            accessibilityState={{ disabled: inactive, busy: loading }}
            onPress={inactive ? undefined : onPress}
            style={({ pressed }) => [
                styles.base,
                { backgroundColor: palette.bg, borderColor: palette.border, opacity: inactive ? 0.5 : pressed ? 0.85 : 1 },
                style,
            ]}
        >
            {loading ? (
                <ActivityIndicator color={variant === "primary" ? t.primaryLabel : t.text} />
            ) : (
                <View style={styles.row}>
                    {icon}
                    <Text variant="headline" weight="medium" tone={palette.tone} numberOfLines={1}>
                        {label}
                    </Text>
                </View>
            )}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    base: {
        minHeight: 48,
        borderRadius: radius.control,
        borderWidth: 1,
        paddingHorizontal: space.lg,
        alignItems: "center",
        justifyContent: "center",
    },
    row: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
