import Constants from "expo-constants";
import { useEffect } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { appStore, useApp } from "@/core/app/useApp";
import { checkForUpdates } from "@/core/update/updateStore";
import { UpdateRow } from "@/features/update/UpdateRow";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const CONNECTION_LABEL = { live: "Connected", connecting: "Connecting", reconnecting: "Reconnecting", offline: "Offline", "auth-expired": "Signed out" } as const;

export default function SettingsScreen() {
    const { scheme } = useTheme();
    const session = useApp((s) => s.session);
    const connectionState = useApp((s) => s.connectionState);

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
            <Text variant="largeTitle" weight="medium" style={styles.title}>
                Settings
            </Text>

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
                <Item label="Version" value={Constants.expoConfig?.version ?? ""} mono />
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
    title: { paddingTop: space.md, marginBottom: space.md },
    group: { marginTop: space.lg },
    groupTitle: { marginBottom: space.sm },
    card: { paddingVertical: 0 },
    item: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.lg, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
    itemValue: { flexShrink: 1, textAlign: "right" },
    signOut: { marginTop: space.xl },
});
