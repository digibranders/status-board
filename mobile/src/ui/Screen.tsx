import { createContext, useContext, type ReactNode } from "react";
import { KeyboardAvoidingView, Platform, RefreshControl, ScrollView, StyleSheet, View, type StyleProp, type ViewStyle } from "react-native";
import { SafeAreaView, type Edge } from "react-native-safe-area-context";
import { useTheme } from "./theme";
import { space } from "./tokens";

/** True when something above the screen, such as the alarm header, already covers the top safe area. */
export const TopCoveredContext = createContext(false);

/**
 * The one container every screen uses. It owns safe areas, scrolling and keyboard avoidance, so no screen can
 * overflow behind a notch, the tab bar or the keyboard.
 */
export function Screen({
    children,
    scroll = false,
    padded = true,
    edges = ["top"],
    contentStyle,
    footer,
    onRefresh,
    refreshing = false,
}: {
    children: ReactNode;
    scroll?: boolean;
    padded?: boolean;
    edges?: Edge[];
    contentStyle?: StyleProp<ViewStyle>;
    /** Pinned above the keyboard and the home indicator, for example a primary button */
    footer?: ReactNode;
    /** Adds pull to refresh to a scrolling screen */
    onRefresh?: () => void;
    refreshing?: boolean;
}) {
    const { t } = useTheme();
    const topCovered = useContext(TopCoveredContext);
    const activeEdges = topCovered ? edges.filter((edge) => edge !== "top") : edges;
    const padding = padded ? { paddingHorizontal: space.lg } : null;

    const body = scroll ? (
        <ScrollView
            style={styles.fill}
            contentContainerStyle={[padding, styles.scrollContent, contentStyle]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            refreshControl={onRefresh ? <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={t.textSecondary} /> : undefined}
        >
            {children}
        </ScrollView>
    ) : (
        <View style={[styles.fill, padding, contentStyle]}>{children}</View>
    );

    return (
        <SafeAreaView style={[styles.fill, { backgroundColor: t.bg }]} edges={activeEdges}>
            <KeyboardAvoidingView style={styles.fill} behavior={Platform.OS === "ios" ? "padding" : undefined}>
                {body}
                {footer ? <View style={[styles.footer, { borderTopColor: t.line, backgroundColor: t.bg }]}>{footer}</View> : null}
            </KeyboardAvoidingView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    fill: { flex: 1 },
    scrollContent: { paddingBottom: space.xxl },
    footer: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
