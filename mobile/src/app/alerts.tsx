import Constants from "expo-constants";
import { useFocusEffect, useRouter } from "expo-router";
import { CaretRight, CheckCircle, Plus, WarningCircle } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { Linking, Platform, Pressable, StyleSheet, View } from "react-native";
import { useApp, usePermissions, useRest } from "@/core/app/useApp";
import { channelTypeLabel } from "@/core/channels/forms";
import { messageOf } from "@/core/errors";
import { emergencyChannelStatus, notificationPermission, registerThisDevice, savedDeviceId, type PermissionState } from "@/core/push/register";
import { isThisPhoneRegistered, lastEmergencyFor, type EmergencyChannelStatus } from "@/core/push/registered";
import { ReadinessCard } from "@/features/alarm/ReadinessCard";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { timeAgo } from "@/ui/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

interface Check {
    label: string;
    ok: boolean;
}

export default function AlertsScreen() {
    const { isAdmin } = usePermissions();
    const { t } = useTheme();
    const router = useRouter();
    const session = useApp((s) => s.session);
    const channels = useApp((s) => s.channels);
    const request = useApp((s) => s.request);
    const rest = useRest();

    const [permission, setPermission] = useState<PermissionState>("undetermined");
    const [thisPhoneRegistered, setThisPhoneRegistered] = useState(false);
    const [emergency, setEmergency] = useState<EmergencyChannelStatus | null>(null);
    const [lastEmergency, setLastEmergency] = useState<string | null>(null);
    const now = useNow();
    const [serverReady, setServerReady] = useState<boolean | null>(null);
    const [busy, setBusy] = useState(false);
    const [message, setMessage] = useState<string | null>(null);

    const refresh = useCallback(async () => {
        setPermission(await notificationPermission());
        try {
            setEmergency(await emergencyChannelStatus());
            const list = (await rest?.listDevices()) ?? [];
            const savedId = await savedDeviceId();
            setThisPhoneRegistered(isThisPhoneRegistered(list, savedId));
            setLastEmergency(lastEmergencyFor(list, savedId));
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
        <Screen scroll edges={["top", "bottom"]}>
            <Header
                title="Alerts & channels"
                left="menu"
                right={isAdmin ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Add notification channel"
                        hitSlop={8}
                        onPress={() => router.push("/channel/new")}
                        style={[styles.addBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                    >
                        <Plus size={19} color={t.text} weight="bold" />
                    </Pressable>
                ) : undefined}
            />
            <ConnectionBanner />

            {Platform.OS === "android" ? <ReadinessCard /> : null}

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
                {Platform.OS === "android" ? (
                    <View
                        style={[styles.check, styles.lastEmergency, { borderBottomColor: t.line }]}
                        accessible
                        accessibilityLabel={`Last emergency reached this phone, ${lastEmergency ? timeAgo(lastEmergency, now) : "Never"}`}
                    >
                        <Text style={styles.checkText}>Last emergency reached this phone</Text>
                        <Text variant="caption" mono tone="secondary">
                            {lastEmergency ? timeAgo(lastEmergency, now) : "Never"}
                        </Text>
                    </View>
                ) : null}
                {Platform.OS === "android" ? (
                    <Text variant="caption" tone="tertiary" style={styles.lastEmergencyHelp}>
                        From real emergencies. A test alert does not count.
                    </Text>
                ) : null}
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
                <Text tone="tertiary">{isAdmin ? "No channels yet. Add one to get alerts by email, Teams or webhook." : "An admin manages the channels."}</Text>
            ) : (
                <Card style={styles.channels}>
                    {channels.map((channel) => (
                        <Pressable
                            key={channel.id}
                            accessibilityRole="button"
                            accessibilityLabel={`${channel.name}, ${channelTypeLabel(channel.type)}`}
                            onPress={() => router.push({ pathname: "/channel/[id]", params: { id: String(channel.id) } })}
                            style={[styles.channel, { borderBottomColor: t.line }]}
                        >
                            <View style={styles.channelText}>
                                <Text variant="headline" weight="medium" numberOfLines={1}>
                                    {channel.name}
                                </Text>
                                <Text variant="caption" tone="tertiary">
                                    {channelTypeLabel(channel.type)}
                                    {channel.isDefault ? ", default" : ""}
                                </Text>
                            </View>
                            <CaretRight size={20} color={t.textTertiary} />
                        </Pressable>
                    ))}
                </Card>
            )}
            {isAdmin ? <Button variant="secondary" label="Add channel" onPress={() => router.push("/channel/new")} style={styles.addChannel} /> : null}
        </Screen>
    );
}

const styles = StyleSheet.create({
    addBtn: {
        width: 44,
        height: 44,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    row: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
    check: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44, borderBottomWidth: StyleSheet.hairlineWidth },
    checkText: { flex: 1 },
    lastEmergency: { justifyContent: "space-between" },
    lastEmergencyHelp: { marginTop: space.xs },
    dnd: { marginTop: space.md, gap: space.xs },
    message: { marginTop: space.md },
    buttons: { gap: space.sm, marginTop: space.md },
    section: { marginTop: space.xl, marginBottom: space.sm },
    channels: { paddingVertical: 0 },
    channel: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 56, borderBottomWidth: StyleSheet.hairlineWidth },
    channelText: { flex: 1, gap: 2 },
    addChannel: { marginTop: space.md },
});
