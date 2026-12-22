import { useMemo } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

/** One switch per monitor, for choosing what a status page shows or a maintenance window covers. */
export function MonitorPicker({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void }) {
    const monitors = useApp((s) => s.monitorState.monitors);
    const listed = useMemo(
        () => Object.values(monitors).filter((m) => m.type !== "group").sort((a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" })),
        [monitors]
    );

    if (listed.length === 0) {
        return (
            <Text tone="tertiary" style={styles.empty}>
                You have no monitors yet. Add one first.
            </Text>
        );
    }

    return <SwitchList items={listed} selected={selected} onChange={onChange} />;
}

/** A card with one switch per item. */
export function SwitchList({ items, selected, onChange }: { items: { id: number; name: string }[]; selected: number[]; onChange: (ids: number[]) => void }) {
    const { t } = useTheme();
    return (
        <Card style={styles.card}>
            {items.map((item, index) => (
                <View key={item.id} style={[styles.row, index > 0 ? { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth } : null]}>
                    <Text numberOfLines={1} style={styles.name}>
                        {item.name}
                    </Text>
                    <Switch
                        accessibilityLabel={`${item.name} on the page`}
                        value={selected.includes(item.id)}
                        onValueChange={(on) => onChange(on ? [...selected, item.id] : selected.filter((id) => id !== item.id))}
                        trackColor={{ true: t.up, false: t.line }}
                    />
                </View>
            ))}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { paddingVertical: 0 },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 52 },
    name: { flex: 1 },
    empty: { paddingVertical: space.md },
});
