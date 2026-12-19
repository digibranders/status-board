import { Pressable, ScrollView, StyleSheet } from "react-native";
import { VALID_RANGES } from "@/core/servers/format";
import type { TimeRange } from "@/core/servers/types";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

export function RangePicker({ value, onChange }: { value: TimeRange; onChange: (range: TimeRange) => void }) {
    const { t } = useTheme();
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {VALID_RANGES.map((range) => {
                const selected = range === value;
                return (
                    <Pressable
                        key={range}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => onChange(range)}
                        style={[
                            styles.pill,
                            {
                                backgroundColor: selected ? t.primaryFill : t.surface,
                                borderColor: selected ? t.primaryFill : t.line,
                            },
                        ]}
                    >
                        <Text variant="caption" mono weight={selected ? "medium" : "regular"} tone={selected ? "onPrimary" : "secondary"}>
                            {range}
                        </Text>
                    </Pressable>
                );
            })}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    row: { gap: space.xs, paddingVertical: 2 },
    pill: {
        minHeight: 32,
        paddingHorizontal: space.md,
        borderRadius: radius.pill,
        borderWidth: 1,
        alignItems: "center",
        justifyContent: "center",
    },
});
