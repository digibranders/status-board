import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, FlatList, StyleSheet, Switch, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { deleteChannel, testChannel } from "@/core/channels/api";
import { channelTypeLabel, isEditableChannelType } from "@/core/channels/forms";
import { monitorsUsingChannel } from "@/core/channels/usage";
import { messageOf } from "@/core/errors";
import { setMonitorChannel } from "@/core/monitors/edit";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

export default function ChannelScreen() {
    const { isAdmin } = usePermissions();
    const { id } = useLocalSearchParams<{ id: string }>();
    const channelId = Number(id);
    const router = useRouter();
    const { t } = useTheme();
    const channel = useApp((s) => s.channels.find((c) => c.id === channelId));
    const monitors = useApp((s) => s.monitorState.monitors);
    const request = useApp((s) => s.request);

    const [pending, setPending] = useState<Set<number>>(new Set());
    const [error, setError] = useState<string | null>(null);
    const [testResult, setTestResult] = useState<string | null>(null);
    const [testing, setTesting] = useState(false);


    // Every monitor is listed so the channel can be attached to any of them, the ones using it first
    const listed = useMemo(() => {
        const usingIds = new Set(monitorsUsingChannel(monitors, channelId).map((m) => m.id));
        return Object.values(monitors).sort((a, b) => Number(usingIds.has(b.id)) - Number(usingIds.has(a.id)) || a.name.localeCompare(b.name, undefined, { sensitivity: "base" }));
    }, [monitors, channelId]);

    // The channel can disappear while the screen is open, for example when it is deleted on another device
    useEffect(() => {
        if (!channel && router.canGoBack()) {
            router.back();
        }
    }, [channel, router]);

    if (!channel) {
        return null;
    }

    const phone = channel.type === "MobilePush";

    async function toggle(monitorId: number, on: boolean) {
        setError(null);
        setPending((current) => new Set(current).add(monitorId));
        try {
            await setMonitorChannel(request, monitorId, channelId, on);
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setPending((current) => {
                const next = new Set(current);
                next.delete(monitorId);
                return next;
            });
        }
    }

    async function sendTest() {
        if (!channel) {
            return;
        }
        setError(null);
        setTestResult(null);
        setTesting(true);
        try {
            setTestResult(await testChannel(request, { ...channel.config, name: channel.name }));
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setTesting(false);
        }
    }

    function confirmDelete() {
        Alert.alert("Delete this channel?", "Monitors stop sending alerts through it. This cannot be undone.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    deleteChannel(request, channelId)
                        .then(() => router.back())
                        .catch((e: unknown) => setError(messageOf(e)));
                },
            },
        ]);
    }

    const header = (
        <View style={styles.header}>
            <Card style={styles.summary}>
                <Text variant="headline" weight="medium">
                    {channelTypeLabel(channel.type)}
                </Text>
                {channel.isDefault ? (
                    <Text variant="caption" tone="secondary">
                        Used for new monitors
                    </Text>
                ) : null}
                {phone ? (
                    <Text variant="caption" tone="secondary">
                        Created automatically when you registered this phone. It cannot be edited.
                    </Text>
                ) : null}
            </Card>
            {isAdmin ? (
                <View style={styles.buttons}>
                    {testResult ? (
                        <Text variant="caption" tone="up">
                            {testResult}
                        </Text>
                    ) : null}
                    <Button variant="secondary" label="Send test" onPress={() => void sendTest()} loading={testing} />
                    {isEditableChannelType(channel.type) ? (
                        <Button variant="secondary" label="Edit" onPress={() => router.push({ pathname: "/channel/edit", params: { id: String(channel.id) } })} />
                    ) : null}
                    {phone ? null : <Button variant="danger" label="Delete channel" onPress={confirmDelete} />}
                </View>
            ) : null}
            {error ? (
                <Text variant="caption" tone="down">
                    {error}
                </Text>
            ) : null}
            <Text variant="caption" tone="secondary" style={styles.listTitle}>
                Monitors using this channel
            </Text>
        </View>
    );

    return (
        <Screen edges={["top", "bottom"]}>
            <Header title={channel.name} />
            <FlatList
                data={listed}
                keyExtractor={(monitor) => String(monitor.id)}
                ListHeaderComponent={header}
                ListEmptyComponent={
                    <Text tone="tertiary" style={styles.empty}>
                        You have no monitors yet.
                    </Text>
                }
                showsVerticalScrollIndicator={false}
                renderItem={({ item }) => (
                    <View style={[styles.row, { borderBottomColor: t.line }]}>
                        <Text numberOfLines={1} style={styles.rowName}>
                            {item.name}
                        </Text>
                        <Switch
                            accessibilityLabel={`${item.name} uses ${channel.name}`}
                            value={item.notificationIDList?.[String(channel.id)] === true}
                            disabled={pending.has(item.id)}
                            onValueChange={(on) => void toggle(item.id, on)}
                            trackColor={{ true: t.up, false: t.line }}
                        />
                    </View>
                )}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    header: { gap: space.md, paddingTop: space.md, paddingBottom: space.sm },
    summary: { gap: space.xs },
    row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 52, borderBottomWidth: StyleSheet.hairlineWidth },
    rowName: { flex: 1 },
    empty: { paddingVertical: space.md },
    buttons: { gap: space.sm },
    listTitle: { marginTop: space.sm },
});
