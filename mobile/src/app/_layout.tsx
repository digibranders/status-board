import { IBMPlexMono_400Regular, IBMPlexMono_500Medium } from "@expo-google-fonts/ibm-plex-mono";
import { IBMPlexSans_400Regular, IBMPlexSans_500Medium, useFonts } from "@expo-google-fonts/ibm-plex-sans";
import * as Notifications from "expo-notifications";
import { Stack, useRouter, type Href } from "expo-router";
import * as SplashScreen from "expo-splash-screen";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { createMobileRest } from "@/core/api/mobileRest";
import { appStore, useApp } from "@/core/app/useApp";
import { planAction } from "@/core/push/actions";
import { installForegroundHandler } from "@/core/push/handler";
import { parseAlertPayload } from "@/core/push/payload";
import { performAction } from "@/core/push/perform";
import { refreshRegistration } from "@/core/push/register";
import { shouldRefreshRegistration } from "@/core/push/registered";
import { registerAlertTask } from "@/core/push/task";
import { checkForUpdates } from "@/core/update/updateStore";
import { UpdatePopup } from "@/features/update/UpdatePopup";
import { DrawerProvider } from "@/features/navigation/DrawerContext";
import { SidebarDrawer } from "@/features/navigation/SidebarDrawer";
import { ThemeProvider, useTheme } from "@/ui/theme";

void SplashScreen.preventAutoHideAsync();
installForegroundHandler();

function Navigator() {
    const signedIn = useApp((s) => s.session !== null);
    const { t, scheme } = useTheme();
    const router = useRouter();

    // Pressing a notification or one of its buttons: carry out the button, then open the incident
    const handledLast = useRef(false);
    useEffect(() => {
        async function handle(response: Notifications.NotificationResponse) {
            const session = appStore.getState().session;
            if (!session) {
                return;
            }
            const payload = parseAlertPayload(response.notification.request.content.data);
            const action = planAction(response.actionIdentifier, payload);
            try {
                await performAction(action, createMobileRest(session));
            } catch {
                // The incident screen offers the buttons again
            }
            if (action.kind !== "none") {
                router.navigate(action.route as Href);
            }
        }

        const subscription = Notifications.addNotificationResponseReceivedListener((response) => void handle(response));
        // On iPhone a button that opened a closed app arrives here, not through the listener
        if (!handledLast.current) {
            handledLast.current = true;
            const last = Notifications.getLastNotificationResponse();
            if (last) {
                void handle(last).finally(() => Notifications.clearLastNotificationResponse());
            }
        }
        return () => subscription.remove();
    }, [router]);

    const lastRefresh = useRef<number | null>(null);

    // The alarm comes over the socket too. This covers a socket that is not live yet, and returning to the app.
    useEffect(() => {
        if (!signedIn) {
            return;
        }
        function syncAlarm() {
            const session = appStore.getState().session;
            if (session) {
                createMobileRest(session)
                    .getAlarm()
                    .then((alarm) => appStore.getState().setAlarm(alarm))
                    .catch(() => undefined);
            }
        }
        // Keeps this phone's push token current on the server, so a changed token does not silently end alerts
        function refresh(force: boolean) {
            const session = appStore.getState().session;
            const now = Date.now();
            if (!session || !(force || shouldRefreshRegistration(lastRefresh.current, now))) {
                return;
            }
            lastRefresh.current = now;
            refreshRegistration(session).catch(() => undefined);
        }
        syncAlarm();
        refresh(false);
        void checkForUpdates();
        // A phone registered before an update has no task yet
        registerAlertTask().catch(() => undefined);
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") {
                syncAlarm();
                refresh(false);
                void checkForUpdates();
            }
        });
        const tokenSubscription = Notifications.addPushTokenListener(() => refresh(true));
        return () => {
            subscription.remove();
            tokenSubscription.remove();
        };
    }, [signedIn]);

    return (
        <DrawerProvider>
            <StatusBar style={scheme === "dark" ? "light" : "dark"} />
            <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: t.bg } }}>
                <Stack.Protected guard={signedIn}>
                    <Stack.Screen name="(tabs)" />
                    <Stack.Screen name="about" />
                    <Stack.Screen name="alerts" />
                    <Stack.Screen name="pages" />
                    <Stack.Screen name="projects" />
                    <Stack.Screen name="brand/[id]" />
                    <Stack.Screen name="maintenance" />
                    <Stack.Screen name="reports" />
                    <Stack.Screen name="report/[token]" />
                    <Stack.Screen name="page-speed" />
                    <Stack.Screen name="runners/index" />
                    <Stack.Screen name="runners/run/[id]" />
                    <Stack.Screen name="runners/repo" />
                    <Stack.Screen name="runners/workflow" />
                    <Stack.Screen name="server/new" options={{ presentation: "modal" }} />
                    <Stack.Screen name="server/[id]" />
                    <Stack.Screen name="server/project" />
                    <Stack.Screen name="incident/[key]" />
                    <Stack.Screen name="error/[id]" />
                    <Stack.Screen name="error-project/index" />
                    <Stack.Screen name="error-project/[id]" />
                    <Stack.Screen name="error-project/new" options={{ presentation: "modal" }} />
                    <Stack.Screen name="error-project/edit" options={{ presentation: "modal" }} />
                    <Stack.Screen name="monitor/[id]" />
                    <Stack.Screen name="monitor/new" options={{ presentation: "modal" }} />
                    <Stack.Screen name="monitor/edit" options={{ presentation: "modal" }} />
                    <Stack.Screen name="channel/[id]" />
                    <Stack.Screen name="channel/new" options={{ presentation: "modal" }} />
                    <Stack.Screen name="channel/edit" options={{ presentation: "modal" }} />
                    <Stack.Screen name="status-page/[slug]" />
                    <Stack.Screen name="status-form/new" options={{ presentation: "modal" }} />
                    <Stack.Screen name="status-form/edit" options={{ presentation: "modal" }} />
                    <Stack.Screen name="status-form/update" options={{ presentation: "modal" }} />
                    <Stack.Screen name="status-form/follow-up" options={{ presentation: "modal" }} />
                </Stack.Protected>
                <Stack.Protected guard={!signedIn}>
                    <Stack.Screen name="(auth)" />
                </Stack.Protected>
            </Stack>
            {signedIn && <UpdatePopup />}
            {signedIn && <SidebarDrawer />}
        </DrawerProvider>
    );
}

export default function RootLayout() {
    const [fontsLoaded] = useFonts({ IBMPlexSans_400Regular, IBMPlexSans_500Medium, IBMPlexMono_400Regular, IBMPlexMono_500Medium });
    const sessionLoaded = useApp((s) => s.sessionLoaded);

    useEffect(() => {
        void appStore.getState().bootstrap();
    }, []);

    // The socket belongs to the foreground. Push covers alerts while the app is in the background.
    useEffect(() => {
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") {
                appStore.getState().resume();
            } else if (state === "background") {
                appStore.getState().pause();
            }
        });
        return () => subscription.remove();
    }, []);

    const ready = fontsLoaded && sessionLoaded;
    useEffect(() => {
        if (ready) {
            void SplashScreen.hideAsync();
        }
    }, [ready]);

    if (!ready) {
        return null;
    }

    return (
        <GestureHandlerRootView style={{ flex: 1 }}>
            <SafeAreaProvider>
                <ThemeProvider>
                    <Navigator />
                </ThemeProvider>
            </SafeAreaProvider>
        </GestureHandlerRootView>
    );
}
