import Constants from "expo-constants";
import { useFocusEffect } from "expo-router";
import { CheckCircle, WarningCircle } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { Linking, Platform, StyleSheet, View } from "react-native";
import { useApp, useRest } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { emergencyChannelStatus, notificationPermission, registerThisDevice, savedDeviceId, type PermissionState } from "@/core/push/register";
import { isThisPhoneRegistered, type EmergencyChannelStatus } from "@/core/push/registered";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const TYPE_LABEL: Record<string, string> = { MobilePush: "Phone push", smtp: "Email (SMTP)", Brevo: "Email (Brevo)", teams: "Microsoft Teams", webhook: "Webhook" };

interface Check {
    label: string;
    ok: boolean;
}

export default function AlertsScreen() {
    const { t } = useTheme();
    const session = useApp((s) => s.session);
    const channels = useApp((s) => s.channels);
    const request = useApp((s) => s.request);
    const rest = useRest();

    const [permission, setPermission] = useState<PermissionState>("undetermined");
    const [thisPhoneRegistered, setThisPhoneRegistered] = useState(false);
    const [emergency, setEmergency] = useState<EmergencyChannelStatus | null>(null);
    const [serverReady, setServerReady] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        setPermission(await notificationPermission());
        try {
            setEmergency(await emergencyChannelStatus());
            const list = (await rest?.listDevices()) ?? [];
            setThisPhoneRegistered(isThisPhoneRegistered(list, await savedDeviceId()));
            // iPhones are sent to through APNs and Android phones through Firebase, so check the one this phone needs
            const reply = await request("getMobilePushStatus");
            const service = (Platform.OS === "ios" ? reply.apns : reply.status) as { configured?: boolean } | undefined;
            setServerReady(service?.configured === true);
        } catch {
            setServerReady(null);
        }
    }, [rest, request]);

    useFocusEffect(
        useCallback(() => {
            void refresh();
        }, [refresh])
    );

    const checks: Check[] = [
        { label: "Notifications allowed on this phone", ok: permission === "granted" },
        { label: "This phone is registered with your server", ok: thisPhoneRegistered },
        { label: Platform.OS === "ios" ? "Your server can send to iPhones" : "Your server can send to Android phones", ok: serverReady === true },
        ...(emergency
            ? [
                  { label: "Emergency sound uses the alarm volume", ok: emergency.exists },
                  { label: "Breaks through Do Not Disturb", ok: emergency.bypassDnd },
              ]
            : []),
    ];
    const ready = checks.filter((c) => c.ok).length;
    const phoneChannel = channels.find((c) => c.type === "MobilePush");

    async function turnOn() {
        if (!session) {
            return;
        }
        setBusy(true);
        setMessage(null);
        try {
            const done = await registerThisDevice(session);
            setMessage(done ? "This phone is registered." : "Allow notifications in your phone's settings, on a real device, then try again.");
            await refresh();
        } catch (e) {
            setMessage(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    function openEmergencySettings() {
        const appPackage = Constants.expoConfig?.android?.package;
        if (!appPackage) {
            return;
        }
        Linking.sendIntent("android.settings.CHANNEL_NOTIFICATION_SETTINGS", [
            { key: "android.provider.extra.APP_PACKAGE", value: appPackage },
            { key: "android.provider.extra.CHANNEL_ID", value: "emergency" },
        ]).catch((e: unknown) => setMessage(messageOf(e)));
    }

    async function sendTest() {
        if (!phoneChannel) {
            return;
        }
        setBusy(true);
        setMessage(null);
        try {
            await request("testNotification", { name: phoneChannel.name, type: "MobilePush" });
            setMessage("Test alert sent. It should arrive in a moment.");
        } catch (e) {
            setMessage(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen scroll>
            <Text variant="largeTitle" weight="medium" style={styles.title}>
                Alerts
            </Text>
            <ConnectionBanner />

            <Card>
                <View style={styles.row}>
                    <Text variant="headline" weight="medium">
                        Emergency alerts
                    </Text>
                    <Text variant="caption" weight="medium" tone={ready === checks.length ? "up" : "warn"}>
                        {ready} of {checks.length} ready
                    </Text>
                </View>
                {checks.map((check) => (
                    <View key={check.label} style={[styles.check, { borderBottomColor: t.line }]}>
                        {check.ok ? <CheckCircle size={20} color={t.upText} weight="fill" /> : <WarningCircle size={20} color={t.warnText} weight="fill" />}
                        <Text style={styles.checkText}>{check.label}</Text>
                    </View>
                ))}
                {emergency && !emergency.bypassDnd ? (
                    <View style={styles.dnd}>
                        <Text variant="caption" tone="secondary">
                            Turn on Override Do Not Disturb there.
                        </Text>
                        <Button variant="ghost" label="Open emergency settings" onPress={openEmergencySettings} />
                    </View>
                ) : null}
                {message ? (
                    <Text variant="caption" tone="secondary" style={styles.message}>
                        {message}
                    </Text>
                ) : null}
                <View style={styles.buttons}>
                    {permission !== "granted" || !thisPhoneRegistered ? <Button label="Turn on alerts" onPress={() => void turnOn()} loading={busy} /> : null}
                    {phoneChannel ? <Button variant="secondary" label="Send test alert" onPress={() => void sendTest()} loading={busy} /> : null}
                </View>
            </Card>

            <Text variant="caption" tone="secondary" style={styles.section}>
                Channels
            </Text>
            {channels.length === 0 ? (
                <Text tone="tertiary">No channels yet. Add email, Teams or a webhook in the web app.</Text>
            ) : (
                <Card style={styles.channels}>
                    {channels.map((channel) => (
                        <View key={channel.id} style={[styles.channel, { borderBottomColor: t.line }]}>
                            <Text variant="headline" weight="medium" numberOfLines={1}>
                                {channel.name}
                            </Text>
                            <Text variant="caption" tone="tertiary">
                                {TYPE_LABEL[channel.type] ?? channel.type}
                                {channel.isDefault ? ", default" : ""}
                            </Text>
                        </View>
                    ))}
                </Card>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    title: { paddingTop: space.md, marginBottom: space.md },
    row: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
    check: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
    checkText: { flex: 1 },
    dnd: { marginTop: space.md, gap: space.xs },
    message: { marginTop: space.md },
    buttons: { gap: space.sm, marginTop: space.md },
    section: { marginTop: space.xl, marginBottom: space.sm },
    channels: { paddingVertical: 0 },
    channel: { gap: 2, minHeight: 56, justifyContent: "center", borderBottomWidth: StyleSheet.hairlineWidth },
});
