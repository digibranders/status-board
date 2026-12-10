import { CaretDown } from "phosphor-react-native";
import { Pressable, StyleSheet } from "react-native";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/** A filter that opens a list of choices. It reads as set (filled border) when it is not on its default. */
export function FilterChip({ label, group, active, onPress }: { label: string; group: string; active: boolean; onPress: () => void }) {
    const { t } = useTheme();
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${group}: ${label}`}
            onPress={onPress}
            style={[styles.chip, { borderColor: active ? t.accent : t.line }]}
            hitSlop={{ top: 6, bottom: 6 }}
        >
            <Text variant="caption" weight={active ? "medium" : "regular"} tone={active ? "primary" : "secondary"} numberOfLines={1} style={styles.label}>
                {label}
            </Text>
            <CaretDown size={14} color={t.textSecondary} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    chip: { minHeight: 32, flexDirection: "row", alignItems: "center", gap: space.xs, paddingHorizontal: space.md, borderWidth: 1, borderRadius: radius.pill },
    label: { maxWidth: 160 },
});
