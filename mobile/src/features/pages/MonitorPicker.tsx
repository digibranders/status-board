import { useMemo } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

/** One switch per monitor, for choosing what a status page shows. */
export function MonitorPicker({ selected, onChange }: { selected: number[]; onChange: (ids: number[]) => void }) {
    const { t } = useTheme();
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

    return (
        <Card style={styles.card}>
            {listed.map((monitor, index) => (
                <View key={monitor.id} style={[styles.row, index > 0 ? { borderTopColor: t.line, borderTopWidth: StyleSheet.hairlineWidth } : null]}>
                    <Text numberOfLines={1} style={styles.name}>
                        {monitor.name}
                    </Text>
                    <Switch
                        accessibilityLabel={`${monitor.name} on the page`}
                        value={selected.includes(monitor.id)}
                        onValueChange={(on) => onChange(on ? [...selected, monitor.id] : selected.filter((id) => id !== monitor.id))}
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
