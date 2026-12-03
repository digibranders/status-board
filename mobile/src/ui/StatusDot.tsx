import { StyleSheet, View } from "react-native";
import type { MonitorHealth } from "../core/store/monitorState";
import { useTheme } from "./theme";

const LABEL: Record<MonitorHealth, string> = {
    up: "Up",
    down: "Down",
    pending: "Checking",
    maintenance: "Maintenance",
    paused: "Paused",
    unknown: "No data yet",
};

/** Real state only. Always pair it with a word for screen readers, and with text on screen where space allows. */
export function StatusDot({ state, size = 10 }: { state: MonitorHealth; size?: number }) {
    const { t } = useTheme();
    const color = { up: t.up, down: t.down, pending: t.warn, maintenance: t.warn, paused: t.paused, unknown: t.paused }[state];
    return (
        <View
            accessible
            accessibilityRole="image"
            accessibilityLabel={LABEL[state]}
            style={[
                styles.dot,
                { width: size, height: size, borderRadius: size / 2, backgroundColor: color },
                state === "down" ? { borderWidth: 3, borderColor: t.downTint, width: size + 6, height: size + 6, borderRadius: (size + 6) / 2 } : null,
            ]}
        />
    );
}

export const healthLabel = (state: MonitorHealth): string => LABEL[state];

const styles = StyleSheet.create({ dot: { flexShrink: 0 } });
