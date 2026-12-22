import { List } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { ringingIncidents } from "@/core/alarm/alarmState";
import { useApp } from "@/core/app/useApp";
import { summarize } from "@/core/store/monitorState";
import { useTheme } from "@/ui/theme";
import { radius } from "@/ui/tokens";
import { useOptionalDrawer } from "./DrawerContext";

/** Compact hamburger button placed in screen headers to open the sidebar drawer. */
export function DrawerMenuButton({ bare = false }: { bare?: boolean }) {
    const { t } = useTheme();
    const drawer = useOptionalDrawer();
    const downCount = useApp((s) => summarize(s.monitorState).down);
    const alarmActive = useApp((s) => ringingIncidents(s.alarm).length > 0);

    if (!drawer) {
        return null;
    }

    const showAlertDot = downCount > 0 || alarmActive;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel="Open navigation menu"
            hitSlop={10}
            onPress={drawer.openDrawer}
            style={
                bare
                    ? styles.bareBtn
                    : [styles.pillBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]
            }
        >
            <List size={20} color={t.text} weight="bold" />
            {showAlertDot ? (
                <View style={[styles.badgeDot, { backgroundColor: t.down, borderColor: t.surfaceHigh }]} />
            ) : null}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    pillBtn: {
        width: 44,
        height: 44,
        borderRadius: radius.pill,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    bareBtn: {
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
    },
    badgeDot: {
        position: "absolute",
        top: 6,
        right: 6,
        width: 8,
        height: 8,
        borderRadius: radius.pill,
        borderWidth: 1.5,
    },
});
