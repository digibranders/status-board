import { StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { quietIncidents, ringingIncidents } from "@/core/alarm/alarmState";
import { useApp } from "@/core/app/useApp";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { AcknowledgedStrip } from "./AcknowledgedStrip";
import { EmergencyCard } from "./EmergencyCard";

/** True while the header is on screen, so screens below it can drop their own top inset. */
export function useAlarmVisible(): boolean {
    return useApp((s) => ringingIncidents(s.alarm).length > 0 || quietIncidents(s.alarm).length > 0);
}

/** The alarm, pinned above the tabs. Renders nothing when no incident is open. */
export function AlarmHeader() {
    const visible = useAlarmVisible();
    const insets = useSafeAreaInsets();
    const { t } = useTheme();

    if (!visible) {
        return null;
    }
    return (
        <View style={[styles.header, { paddingTop: insets.top + space.sm, backgroundColor: t.bg }]}>
            <EmergencyCard />
            <AcknowledgedStrip />
        </View>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.md, paddingBottom: space.sm, gap: space.sm },
});
