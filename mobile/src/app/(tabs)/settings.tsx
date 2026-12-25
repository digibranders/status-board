import { useRouter, type Href } from "expo-router";
import { CaretRight } from "phosphor-react-native";
import { useEffect } from "react";
import { Alert, Pressable, StyleSheet, View } from "react-native";
import { appStore, useApp, usePermissions } from "@/core/app/useApp";
import { checkForUpdates, installedVersion } from "@/core/update/updateStore";
import { DrawerMenuButton } from "@/features/navigation/DrawerMenuButton";
import { UpdateRow } from "@/features/update/UpdateRow";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const CONNECTION_LABEL = { live: "Connected", connecting: "Connecting", reconnecting: "Reconnecting", offline: "Offline", "auth-expired": "Signed out" } as const;

export default function SettingsScreen() {
    const { seesAll, seesErrors } = usePermissions();
    const { scheme } = useTheme();
    const router = useRouter();
    const session = useApp((s) => s.session);
    const connectionState = useApp((s) => s.connectionState);
    const channels = useApp((s) => s.channels);
    const statusPages = useApp((s) => s.statusPages);
    const maintenances = useApp((s) => s.maintenances);

    // Opening Settings, for example from an update notice, looks for a newer release right away
    useEffect(() => {
        void checkForUpdates();
    }, []);

    function confirmSignOut() {
        Alert.alert("Sign out?", "This phone stops receiving alerts until you sign in again.", [
            { text: "Cancel", style: "cancel" },
            { text: "Sign out", style: "destructive", onPress: () => void appStore.getState().signOut() },
        ]);
    }

    return (
        <Screen scroll>
            <View style={styles.titleRow}>
                <DrawerMenuButton />
                <Text variant="largeTitle" weight="medium" style={styles.title}>
                    Settings
                </Text>
            </View>

            <Group title="Workspace & alerts">
                <NavItem
                    label="Alerts & channels"
                    value={channels.length === 1 ? "1 channel" : `${channels.length} channels`}
                    onPress={() => router.push("/alerts" as Href)}
                />
                {seesErrors ? <NavItem label="All projects" value="Unified view" onPress={() => router.push("/projects" as Href)} /> : null}
                {seesAll ? (
                    <>
                        <NavItem
                            label="Status pages"
                            value={statusPages.length === 1 ? "1 page" : `${statusPages.length} pages`}
                            onPress={() => router.push("/pages" as Href)}
                        />
                        <NavItem
                            label="Maintenance"
                            value={maintenances.length === 1 ? "1 window" : `${maintenances.length} windows`}
                            onPress={() => router.push("/maintenance" as Href)}
                        />
                        <NavItem label="Error projects" value="DSNs & platforms" onPress={() => router.push("/error-project" as Href)} />
                    </>
                ) : null}
            </Group>
            <Group title="Account">
                <Item label="Signed in as" value={session?.username ?? ""} />
            </Group>
            <Group title="Server">
                <Item label="Address" value={(session?.serverUrl ?? "").replace(/^https?:\/\//, "")} mono />
                <Item label="Connection" value={CONNECTION_LABEL[connectionState]} />
            </Group>
            <Group title="Appearance">
                <Item label="Theme" value={scheme === "dark" ? "Dark, follows your phone" : "Light, follows your phone"} />
            </Group>
            <Group title="Updates">
                <UpdateRow />
            </Group>
            <Group title="About">
                <NavItem label="About Statusboard" value={`Version ${installedVersion()}`} onPress={() => router.push("/about" as Href)} />
            </Group>

            <View style={styles.signOut}>
                <Button variant="danger" label="Sign out" onPress={confirmSignOut} />
            </View>
        </Screen>
    );
}

function Group({ title, children }: { title: string; children: React.ReactNode }) {
    return (
        <View style={styles.group}>
            <Text variant="caption" tone="secondary" style={styles.groupTitle}>
                {title}
            </Text>
            <Card style={styles.card}>{children}</Card>
        </View>
    );
}

function NavItem({ label, value, onPress }: { label: string; value: string; onPress: () => void }) {
    const { t } = useTheme();
    return (
        <Pressable accessibilityRole="button" onPress={onPress} style={[styles.item, { borderBottomColor: t.line }]}>
            <Text>{label}</Text>
            <View style={styles.navRight}>
                <Text variant="caption" tone="secondary">
                    {value}
                </Text>
                <CaretRight size={18} color={t.textTertiary} />
            </View>
        </Pressable>
    );
}

function Item({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
    const { t } = useTheme();
    return (
        <View style={[styles.item, { borderBottomColor: t.line }]}>
            <Text tone="secondary">{label}</Text>
            <Text mono={mono} numberOfLines={1} ellipsizeMode="middle" style={styles.itemValue}>
                {value}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    titleRow: { flexDirection: "row", alignItems: "center", gap: space.md, paddingTop: space.md, marginBottom: space.md },
    title: { flex: 1 },
    group: { marginTop: space.lg },
    groupTitle: { marginBottom: space.sm },
    card: { paddingVertical: 0 },
    item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.lg, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
    navRight: { flexDirection: "row", alignItems: "center", gap: space.xs },
    itemValue: { flexShrink: 1, textAlign: "right" },
    signOut: { marginTop: space.xl },
});
