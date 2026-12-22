import { ScrollView, StyleSheet } from "react-native";
import { VALID_RANGES } from "@/core/servers/format";
import type { TimeRange } from "@/core/servers/types";
import { FilterChip } from "@/ui/FilterChip";
import { space } from "@/ui/tokens";

export function RangePicker({ value, onChange }: { value: TimeRange; onChange: (range: TimeRange) => void }) {
    return (
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.row}>
            {VALID_RANGES.map((range) => (
                <FilterChip key={range} label={range} active={range === value} onPress={() => onChange(range)} />
            ))}
        </ScrollView>
    );
}

const styles = StyleSheet.create({
    row: { gap: space.xs },
});
