import { useRouter } from "expo-router";
import { CaretLeft, List, X } from "phosphor-react-native";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { ringingIncidents } from "@/core/alarm/alarmState";
import { useApp } from "@/core/app/useApp";
import { summarize } from "@/core/store/monitorState";
import { useOptionalDrawer } from "@/features/navigation/DrawerContext";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

export type HeaderLeftMode = "back" | "close" | "menu";

/** Top bar of a screen: a back, close, or sidebar-menu control, a centered title, and an optional right action. */
export function Header({
    title,
    close = false,
    left,
    right,
}: {
    title: string;
    close?: boolean;
    left?: HeaderLeftMode;
    right?: ReactNode;
}) {
    const router = useRouter();
    const { t } = useTheme();
    const drawer = useOptionalDrawer();
    const downCount = useApp((s) => summarize(s.monitorState).down);
    const alarmActive = useApp((s) => ringingIncidents(s.alarm).length > 0);

    const mode: HeaderLeftMode = left ?? (close ? "close" : "back");
    const isMenu = mode === "menu" && drawer !== null;
    const Icon = isMenu ? List : mode === "close" ? X : CaretLeft;
    const label = isMenu ? "Open navigation menu" : mode === "close" ? "Close" : "Back";
    const onPress = isMenu ? drawer.openDrawer : () => router.back();
    const showAlertDot = isMenu && (downCount > 0 || alarmActive);

    return (
        <View style={styles.bar}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={label}
                hitSlop={12}
                onPress={onPress}
                style={styles.side}
            >
                <Icon size={24} color={t.text} />
                {showAlertDot ? (
                    <View style={[styles.badgeDot, { backgroundColor: t.down, borderColor: t.bg }]} />
                ) : null}
            </Pressable>
            <Text variant="headline" weight="medium" numberOfLines={1} style={styles.title}>
                {title}
            </Text>
            <View style={styles.sideRight}>{right ?? null}</View>
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingHorizontal: space.sm },
    side: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    sideRight: { minWidth: 44, height: 44, alignItems: "flex-end", justifyContent: "center", paddingRight: space.xs },
    title: { flex: 1, textAlign: "center" },
    badgeDot: {
        position: "absolute",
        top: 9,
        right: 9,
        width: 8,
        height: 8,
        borderRadius: radius.pill,
        borderWidth: 1.5,
    },
});
