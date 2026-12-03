import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

export interface Option<T extends string | number> {
    value: T;
    label: string;
}

export function SegmentedControl<T extends string | number>({
    options,
    value,
    onChange,
    label,
}: {
    options: Option<T>[];
    value: T;
    onChange: (value: T) => void;
    /** Read out by screen readers as the name of the group */
    label: string;
}) {
    const { t } = useTheme();
    return (
        <View accessibilityRole="radiogroup" accessibilityLabel={label} style={[styles.group, { backgroundColor: t.surface, borderColor: t.line }]}>
            {options.map((option) => {
                const selected = option.value === value;
                return (
                    <Pressable
                        key={String(option.value)}
                        accessibilityRole="radio"
                        accessibilityState={{ selected }}
                        accessibilityLabel={option.label}
                        onPress={() => onChange(option.value)}
                        style={[styles.item, selected ? { backgroundColor: t.surfaceHigh === t.surface ? t.line : t.surfaceHigh } : null]}
                    >
                        <Text variant="caption" weight={selected ? "medium" : "regular"} tone={selected ? "primary" : "secondary"} numberOfLines={1}>
                            {option.label}
                        </Text>
                    </Pressable>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    group: { flexDirection: "row", borderWidth: 1, borderRadius: radius.control, padding: 3, gap: 3 },
    item: { flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: radius.control - 3, paddingHorizontal: space.sm },
});
