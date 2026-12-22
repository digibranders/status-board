import { Tabs } from "expo-router";
import { Bug, GearSix, HardDrives, Pulse, Warning, type Icon } from "phosphor-react-native";
import type { ColorValue } from "react-native";
import { View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { summarize } from "@/core/store/monitorState";
import { AlarmHeader, useAlarmVisible } from "@/features/alarm/AlarmHeader";
import { TopCoveredContext } from "@/ui/Screen";
import { useTheme } from "@/ui/theme";

const tabIcon = (IconComponent: Icon) =>
    function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
        return <IconComponent size={24} color={color as string} weight={focused ? "fill" : "regular"} />;
    };

/** Five tabs: Monitors, Servers, Incidents, Errors and Settings. */
export default function TabsLayout() {
    const { t } = useTheme();
    const { seesErrors, seesAll } = usePermissions();
    const alarmVisible = useAlarmVisible();
    const down = useApp((s) => summarize(s.monitorState).down);
    return (
        <View style={{ flex: 1, backgroundColor: t.bg }}>
            <AlarmHeader />
            <TopCoveredContext.Provider value={alarmVisible}>
                <Tabs
                    screenOptions={{
                        headerShown: false,
                        tabBarActiveTintColor: t.text,
                        tabBarInactiveTintColor: t.textTertiary,
                        tabBarStyle: { backgroundColor: t.bg, borderTopColor: t.line },
                        tabBarLabelStyle: { fontFamily: "IBMPlexSans_400Regular", fontSize: 11 },
                        tabBarAllowFontScaling: false,
                        sceneStyle: { backgroundColor: t.bg },
                    }}
                >
                    <Tabs.Screen name="index" options={{ title: "Monitors", tabBarIcon: tabIcon(Pulse) }} />
                    <Tabs.Screen name="servers" options={{ href: seesAll ? undefined : null, title: "Servers", tabBarIcon: tabIcon(HardDrives) }} />
                    <Tabs.Screen
                        name="incidents"
                        options={{
                            title: "Incidents",
                            tabBarIcon: tabIcon(Warning),
                            tabBarBadge: down > 0 ? down : undefined,
                            tabBarBadgeStyle: { backgroundColor: t.down, color: t.bg },
                        }}
                    />
                    <Tabs.Screen name="errors" options={{ href: seesErrors ? undefined : null, title: "Errors", tabBarIcon: tabIcon(Bug) }} />
                    <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: tabIcon(GearSix) }} />
                </Tabs>
            </TopCoveredContext.Provider>
        </View>
    );
}
