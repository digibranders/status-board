import Constants from "expo-constants";
import { usePathname, useRouter, type Href } from "expo-router";
import {
    BellRinging,
    Bug,
    Code,
    FileText,
    FolderSimple,
    Gauge,
    GearSix,
    Globe,
    HardDrives,
    PlayCircle,
    Plus,
    Pulse,
    Warning,
    Wrench,
    X,
} from "phosphor-react-native";
import { useCallback, useMemo, useState } from "react";
import {
    Animated,
    Modal,
    PanResponder,
    Pressable,
    ScrollView,
    StyleSheet,
    View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ringingIncidents } from "@/core/alarm/alarmState";
import { useApp, usePermissions } from "@/core/app/useApp";
import type { ConnectionState } from "@/core/api/connection";
import { latestState, summarize } from "@/core/store/monitorState";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useDrawer } from "./DrawerContext";

type NavItemConfig = {
    key: string;
    label: string;
    href: Href;
    isTab?: boolean;
    icon: typeof Pulse;
    badge?: string | number;
    badgeTone?: "danger" | "warn" | "neutral";
    matches: (pathname: string) => boolean;
};

const CONNECTION_META: Record<ConnectionState, { label: string; tone: "up" | "warn" | "down" | "paused" }> = {
    live: { label: "Live", tone: "up" },
    connecting: { label: "Connecting", tone: "warn" },
    reconnecting: { label: "Reconnecting", tone: "warn" },
    offline: { label: "Offline", tone: "paused" },
    "auth-expired": { label: "Signed out", tone: "down" },
};

const TAB_PATHNAMES = new Set(["/", "/servers", "/incidents", "/errors", "/settings"]);

export function SidebarDrawer() {
    const { t } = useTheme();
    const insets = useSafeAreaInsets();
    const router = useRouter();
    const pathname = usePathname() || "/";
    const { mounted, drawerWidth, slideX, backdropOpacity, closeDrawer } = useDrawer();

    const session = useApp((s) => s.session);
    const { canEdit, isAdmin, seesErrors, seesAll } = usePermissions();
    const connectionState = useApp((s) => s.connectionState);
    const monitorState = useApp((s) => s.monitorState);
    const monitors = monitorState.monitors;
    const summary = useMemo(() => summarize(monitorState), [monitorState]);
    const downCount = summary.down;
    const maintMonitorsCount = useMemo(
        () => Object.keys(monitors).filter((id) => latestState(monitorState, Number(id)) === "maintenance").length,
        [monitorState, monitors]
    );
    const channelsCount = useApp((s) => s.channels.length);
    const statusPagesCount = useApp((s) => s.statusPages.length);
    const maintenances = useApp((s) => s.maintenances);
    const alarmActive = useApp((s) => ringingIncidents(s.alarm).length > 0);

    const monitorCount = useMemo(
        () => Object.values(monitors).filter((m) => m.type !== "group").length,
        [monitors]
    );

    const activeMaintCount = useMemo(() => {
        const running = maintenances.filter(
            (m) => m.status === "under-maintenance" || m.status === "scheduled"
        ).length;
        return Math.max(running, maintMonitorsCount);
    }, [maintMonitorsCount, maintenances]);

    const sections: { title: string; items: NavItemConfig[] }[] = useMemo(
        () => [
            {
                title: "Monitoring",
                items: [
                    {
                        key: "monitors",
                        label: "Monitors",
                        href: "/(tabs)" as Href,
                        isTab: true,
                        icon: Pulse,
                        badge: downCount > 0 ? `${downCount} down` : monitorCount > 0 ? monitorCount : undefined,
                        badgeTone: downCount > 0 ? "danger" : "neutral",
                        matches: (p) => p === "/" || p.startsWith("/monitor"),
                    },
                    {
                        key: "incidents",
                        label: "Incidents",
                        href: "/(tabs)/incidents" as Href,
                        isTab: true,
                        icon: Warning,
                        badge: downCount > 0 ? downCount : undefined,
                        badgeTone: "danger",
                        matches: (p) => p === "/incidents" || p.startsWith("/incident"),
                    },
                    {
                        key: "projects",
                        label: "Projects",
                        href: "/projects" as Href,
                        icon: FolderSimple,
                        matches: (p) => p === "/projects" || p.startsWith("/server/project"),
                    },
                    {
                        key: "servers",
                        label: "Servers",
                        href: "/(tabs)/servers" as Href,
                        isTab: true,
                        icon: HardDrives,
                        matches: (p) => p === "/servers" || (p.startsWith("/server/") && !p.startsWith("/server/project")),
                    },
                    {
                        key: "runners",
                        label: "Runners",
                        href: "/runners" as Href,
                        icon: PlayCircle,
                        matches: (p) => p.startsWith("/runners"),
                    },
                    {
                        key: "errors",
                        label: "Errors",
                        href: "/(tabs)/errors" as Href,
                        isTab: true,
                        icon: Bug,
                        matches: (p) => p === "/errors" || p.startsWith("/error/"),
                    },
                    {
                        key: "page-speed",
                        label: "Page speed",
                        href: "/page-speed" as Href,
                        icon: Gauge,
                        matches: (p) => p === "/page-speed",
                    },
                ],
            },
            {
                title: "Operations",
                items: [
                    {
                        key: "pages",
                        label: "Status Pages",
                        href: "/pages" as Href,
                        icon: Globe,
                        badge: statusPagesCount > 0 ? statusPagesCount : undefined,
                        badgeTone: "neutral",
                        matches: (p) => p === "/pages" || p.startsWith("/status-page") || p.startsWith("/status-form"),
                    },
                    {
                        key: "maintenance",
                        label: "Maintenance",
                        href: "/maintenance" as Href,
                        icon: Wrench,
                        badge: activeMaintCount > 0 ? activeMaintCount : undefined,
                        badgeTone: "warn",
                        matches: (p) => p === "/maintenance",
                    },
                    {
                        key: "reports",
                        label: "Reports",
                        href: "/reports" as Href,
                        icon: FileText,
                        matches: (p) => p.startsWith("/report"),
                    },
                    {
                        key: "alerts",
                        label: "Alerts & Channels",
                        href: "/alerts" as Href,
                        icon: BellRinging,
                        badge: alarmActive ? "LIVE" : channelsCount > 0 ? channelsCount : undefined,
                        badgeTone: alarmActive ? "danger" : "neutral",
                        matches: (p) => p === "/alerts" || p.startsWith("/channel"),
                    },
                ],
            },
            {
                title: "Workspace",
                items: [
                    {
                        key: "error-projects",
                        label: "Error Projects",
                        href: "/error-project" as Href,
                        icon: Code,
                        matches: (p) => p.startsWith("/error-project"),
                    },
                    {
                        key: "settings",
                        label: "Settings",
                        href: "/(tabs)/settings" as Href,
                        isTab: true,
                        icon: GearSix,
                        matches: (p) => p === "/settings",
                    },
                ],
            },
        ],
        [activeMaintCount, alarmActive, channelsCount, downCount, monitorCount, statusPagesCount]
    );

    const hidden = new Set([...(seesErrors ? [] : ["errors", "projects", "page-speed"]), ...(seesAll ? [] : ["servers", "runners", "pages", "maintenance", "error-projects", "page-speed", "reports"])]);

    const navigateTo = useCallback(
        (item: NavItemConfig) => {
            const alreadyHere = item.matches(pathname);
            if (alreadyHere) {
                closeDrawer();
                return;
            }
            closeDrawer(() => {
                if (item.isTab) {
                    router.navigate(item.href);
                } else if (TAB_PATHNAMES.has(pathname)) {
                    router.push(item.href);
                } else {
                    router.replace(item.href);
                }
            });
        },
        [closeDrawer, pathname, router]
    );

    const openQuickModal = useCallback(
        (href: Href) => {
            closeDrawer(() => {
                router.push(href);
            });
        },
        [closeDrawer, router]
    );

    const [panResponder] = useState(() =>
        PanResponder.create({
            onMoveShouldSetPanResponder: (_evt, g) => Math.abs(g.dx) > 16 && Math.abs(g.dx) > Math.abs(g.dy) * 1.4,
            onPanResponderMove: (_evt, g) => {
                if (g.dx < 0) {
                    slideX.setValue(Math.max(-drawerWidth, g.dx));
                    backdropOpacity.setValue(Math.max(0, 1 + g.dx / drawerWidth));
                }
            },
            onPanResponderRelease: (_evt, g) => {
                if (g.dx < -drawerWidth * 0.28 || g.vx < -0.5) {
                    closeDrawer();
                } else {
                    Animated.parallel([
                        Animated.spring(slideX, { toValue: 0, useNativeDriver: true, bounciness: 0 }),
                        Animated.timing(backdropOpacity, { toValue: 1, duration: 120, useNativeDriver: true }),
                    ]).start();
                }
            },
        })
    );

    if (!mounted) {
        return null;
    }

    const conn = CONNECTION_META[connectionState];
    const connColor =
        conn.tone === "up"
            ? t.up
            : conn.tone === "warn"
              ? t.warn
              : conn.tone === "down"
                ? t.down
                : t.paused;
    const serverHost = (session?.serverUrl ?? "").replace(/^https?:\/\//, "");
    const version = Constants.expoConfig?.version ?? "";

    return (
        <Modal
            visible={mounted}
            transparent
            animationType="none"
            statusBarTranslucent
            onRequestClose={() => closeDrawer()}
        >
            <View style={styles.root}>
                <Animated.View style={[styles.backdrop, { opacity: backdropOpacity, backgroundColor: t.bg }]}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Close navigation menu"
                        style={StyleSheet.absoluteFill}
                        onPress={() => closeDrawer()}
                    />
                </Animated.View>

                <Animated.View
                    {...panResponder.panHandlers}
                    style={[
                        styles.panel,
                        {
                            width: drawerWidth,
                            backgroundColor: t.surface,
                            borderRightColor: t.line,
                            paddingTop: insets.top + space.sm,
                            paddingBottom: Math.max(insets.bottom, space.md),
                            transform: [{ translateX: slideX }],
                        },
                    ]}
                >
                    <View style={[styles.brandHeader, { borderBottomColor: t.line }]}>
                        <View style={styles.brandLeft}>
                            <View style={[styles.brandBadge, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                                <View style={[styles.brandDot, { backgroundColor: t.accent }]} />
                            </View>
                            <View style={styles.brandText}>
                                <Text variant="headline" weight="medium" numberOfLines={1}>
                                    Statusboard
                                </Text>
                                <View style={styles.connRow}>
                                    <View style={[styles.connDot, { backgroundColor: connColor }]} />
                                    <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.connText}>
                                        {conn.label}
                                        {serverHost ? `, ${serverHost}` : ""}
                                    </Text>
                                </View>
                            </View>
                        </View>
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Close menu"
                            hitSlop={10}
                            onPress={() => closeDrawer()}
                            style={styles.closeBtn}
                        >
                            <X size={20} color={t.textSecondary} />
                        </Pressable>
                    </View>

                    {canEdit ? (
                        <View style={styles.quickRow}>
                            <Pressable
                                accessibilityRole="button"
                                onPress={() => openQuickModal("/monitor/new")}
                                style={[styles.quickBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                            >
                                <Plus size={14} color={t.accent} weight="bold" />
                                <Text variant="caption" weight="medium">
                                    Add monitor
                                </Text>
                            </Pressable>
                            {isAdmin ? (
                                <Pressable
                                    accessibilityRole="button"
                                    onPress={() => openQuickModal("/server/new")}
                                    style={[styles.quickBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                                >
                                    <Plus size={14} color={t.up} weight="bold" />
                                    <Text variant="caption" weight="medium">
                                        Add server
                                    </Text>
                                </Pressable>
                            ) : null}
                        </View>
                    ) : null}

                    <ScrollView
                        style={styles.scroll}
                        contentContainerStyle={styles.scrollContent}
                        showsVerticalScrollIndicator={false}
                    >
                        {sections.map((section) => (
                            <View key={section.title} style={styles.section}>
                                <Text variant="caption" tone="tertiary" weight="medium" style={styles.sectionTitle}>
                                    {section.title}
                                </Text>
                                {section.items.filter((item) => !hidden.has(item.key)).map((item) => {
                                    const active = item.matches(pathname);
                                    const Icon = item.icon;
                                    const badgeBg =
                                        item.badgeTone === "danger"
                                            ? t.downTint
                                            : item.badgeTone === "warn"
                                              ? t.warnTint
                                              : t.bg;
                                    const badgeFg =
                                        item.badgeTone === "danger"
                                            ? t.downText
                                            : item.badgeTone === "warn"
                                              ? t.warnText
                                              : t.textSecondary;

                                    return (
                                        <Pressable
                                            key={item.key}
                                            accessibilityRole="button"
                                            accessibilityState={{ selected: active }}
                                            onPress={() => navigateTo(item)}
                                            style={[
                                                styles.navRow,
                                                active
                                                    ? { backgroundColor: t.surfaceHigh, borderColor: t.line }
                                                    : { borderColor: "transparent" },
                                            ]}
                                        >
                                            {active ? (
                                                <View style={[styles.activeBar, { backgroundColor: t.accent }]} />
                                            ) : null}
                                            <Icon
                                                size={19}
                                                color={active ? t.accent : t.textSecondary}
                                                weight={active ? "fill" : "regular"}
                                            />
                                            <Text
                                                weight={active ? "medium" : "regular"}
                                                style={[
                                                    styles.navLabel,
                                                    { color: active ? t.text : t.textSecondary },
                                                ]}
                                                numberOfLines={1}
                                            >
                                                {item.label}
                                            </Text>
                                            {item.badge !== undefined ? (
                                                <View style={[styles.badge, { backgroundColor: badgeBg, borderColor: t.line }]}>
                                                    <Text variant="caption" mono style={{ color: badgeFg }}>
                                                        {item.badge}
                                                    </Text>
                                                </View>
                                            ) : null}
                                        </Pressable>
                                    );
                                })}
                            </View>
                        ))}
                    </ScrollView>

                    <View style={[styles.footer, { borderTopColor: t.line }]}>
                        <View style={styles.footerLeft}>
                            <Text variant="caption" weight="medium" numberOfLines={1}>
                                {session?.username ?? "Signed in"}
                            </Text>
                            {version ? (
                                <Text variant="caption" tone="tertiary" mono>
                                    v{version}
                                </Text>
                            ) : null}
                        </View>
                    </View>
                </Animated.View>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    root: {
        flex: 1,
        flexDirection: "row",
    },
    backdrop: {
        position: "absolute",
        top: 0,
        right: 0,
        bottom: 0,
        left: 0,
        opacity: 0.65,
    },
    panel: {
        height: "100%",
        borderRightWidth: StyleSheet.hairlineWidth,
        shadowColor: "#000",
        shadowOpacity: 0.35,
        shadowRadius: 18,
        shadowOffset: { width: 4, height: 0 },
        elevation: 14,
    },
    brandHeader: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingHorizontal: space.lg,
        paddingBottom: space.md,
        borderBottomWidth: StyleSheet.hairlineWidth,
        gap: space.sm,
    },
    brandLeft: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        flex: 1,
    },
    brandBadge: {
        width: 36,
        height: 36,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    brandDot: {
        width: 12,
        height: 12,
        borderRadius: radius.pill,
    },
    brandText: {
        flex: 1,
        gap: 2,
    },
    connRow: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
    },
    connDot: {
        width: 6,
        height: 6,
        borderRadius: radius.pill,
    },
    connText: {
        flex: 1,
    },
    closeBtn: {
        width: 44,
        height: 44,
        alignItems: "center",
        justifyContent: "center",
    },
    quickRow: {
        flexDirection: "row",
        gap: space.sm,
        paddingHorizontal: space.lg,
        paddingTop: space.md,
        paddingBottom: space.xs,
    },
    quickBtn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: 44,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        paddingHorizontal: space.sm,
    },
    scroll: {
        flex: 1,
    },
    scrollContent: {
        paddingHorizontal: space.md,
        paddingVertical: space.sm,
        gap: space.md,
    },
    section: {
        gap: 3,
    },
    sectionTitle: {
        paddingHorizontal: space.sm,
        paddingBottom: 4,
        letterSpacing: 0.7,
    },
    navRow: {
        position: "relative",
        flexDirection: "row",
        alignItems: "center",
        gap: space.md,
        minHeight: 44,
        paddingHorizontal: space.md,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
    },
    activeBar: {
        position: "absolute",
        left: 0,
        top: 9,
        bottom: 9,
        width: 3,
        borderTopRightRadius: 3,
        borderBottomRightRadius: 3,
    },
    navLabel: {
        flex: 1,
    },
    badge: {
        paddingHorizontal: 7,
        paddingVertical: 2,
        borderRadius: radius.pill,
        borderWidth: StyleSheet.hairlineWidth,
    },
    footer: {
        paddingHorizontal: space.lg,
        paddingTop: space.md,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    footerLeft: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.sm,
    },
});
