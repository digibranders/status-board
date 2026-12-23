import { CaretDown } from "phosphor-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

/**
 * One choice in a row of filters, filled when it is on. With `group` it opens a list of choices instead and shows a
 * caret. `icon` goes in front of the label, and what it means belongs in `accessibilityLabel`. The pill is small and the
 * area that takes the tap is 48 points high.
 */
export function FilterChip({
    label,
    group,
    icon,
    accessibilityLabel,
    active,
    onPress,
}: {
    label: string;
    group?: string;
    icon?: ReactNode;
    accessibilityLabel?: string;
    active: boolean;
    onPress: () => void;
}) {
    const { t } = useTheme();
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={accessibilityLabel ?? (group ? `${group}: ${label}` : label)}
            accessibilityState={{ selected: active }}
            onPress={onPress}
            style={styles.touch}
        >
            <View style={[styles.pill, { borderColor: active ? t.primaryFill : t.line, backgroundColor: active ? t.primaryFill : "transparent" }]}>
                {icon}
                <Text variant="caption" weight={active ? "medium" : "regular"} tone={active ? "onPrimary" : "secondary"} numberOfLines={1} style={styles.label}>
                    {label}
                </Text>
                {group ? <CaretDown size={14} color={active ? t.primaryLabel : t.textSecondary} /> : null}
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    touch: { minHeight: 48, justifyContent: "center" },
    pill: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.pill },
    label: { maxWidth: 180 },
});
