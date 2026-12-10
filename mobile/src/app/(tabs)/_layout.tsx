import { Tabs } from "expo-router";
import { BellRinging, Bug, GearSix, Globe, Pulse, Warning, type Icon } from "phosphor-react-native";
import type { ColorValue } from "react-native";
import { View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { summarize } from "@/core/store/monitorState";
import { AlarmHeader, useAlarmVisible } from "@/features/alarm/AlarmHeader";
import { TopCoveredContext } from "@/ui/Screen";
import { useTheme } from "@/ui/theme";

const tabIcon = (IconComponent: Icon) =>
    function TabBarIcon({ color, focused }: { color: ColorValue; focused: boolean }) {
        return <IconComponent size={24} color={color as string} weight={focused ? "fill" : "regular"} />;
    };

/** Six tabs: Monitors, Incidents, Errors, Pages, Alerts and Settings. */
export default function TabsLayout() {
    const { t } = useTheme();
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
                        // Six labels share 360 points, so a large OS text size must not wrap or clip them
                        tabBarAllowFontScaling: false,
                        sceneStyle: { backgroundColor: t.bg },
                    }}
                >
                    <Tabs.Screen name="index" options={{ title: "Monitors", tabBarIcon: tabIcon(Pulse) }} />
                    <Tabs.Screen
                        name="incidents"
                        options={{
                            title: "Incidents",
                            tabBarIcon: tabIcon(Warning),
                            tabBarBadge: down > 0 ? down : undefined,
                            tabBarBadgeStyle: { backgroundColor: t.down, color: t.bg },
                        }}
                    />
                    <Tabs.Screen name="errors" options={{ title: "Errors", tabBarIcon: tabIcon(Bug) }} />
                    <Tabs.Screen name="pages" options={{ title: "Pages", tabBarIcon: tabIcon(Globe) }} />
                    <Tabs.Screen name="alerts" options={{ title: "Alerts", tabBarIcon: tabIcon(BellRinging) }} />
                    <Tabs.Screen name="settings" options={{ title: "Settings", tabBarIcon: tabIcon(GearSix) }} />
                </Tabs>
            </TopCoveredContext.Provider>
        </View>
    );
}
