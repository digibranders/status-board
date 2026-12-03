import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { newMonitor, type MonitorType, type NewMonitorInput } from "@/core/monitors/factory";
import { MonitorForm } from "@/features/monitors/MonitorForm";
import { MONITOR_TYPES } from "@/features/monitors/types";
import { Card } from "@/ui/Card";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const randomToken = () =>
    Array.from(Crypto.getRandomBytes(16), (byte) => byte.toString(16).padStart(2, "0")).join("");

export default function NewMonitorScreen() {
    const router = useRouter();
    const { t } = useTheme();
    const channels = useApp((s) => s.channels);
    const request = useApp((s) => s.request);

    const [type, setType] = useState<MonitorType | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function create(input: NewMonitorInput) {
        setError(null);
        setBusy(true);
        try {
            const reply = await request("add", newMonitor(input, randomToken));
            router.replace({ pathname: "/monitor/[id]", params: { id: String(reply.monitorID) } });
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    if (!type) {
        return (
            <Screen scroll edges={["top", "bottom"]}>
                <Header title="New monitor" close />
                <View style={styles.intro}>
                    <Text variant="title" weight="medium">
                        What should we watch?
                    </Text>
                    <Text tone="secondary">Pick the closest match. You can change settings later.</Text>
                </View>
                <View style={styles.types}>
                    {MONITOR_TYPES.map((item) => (
                        <Pressable key={item.type} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.help}`} onPress={() => setType(item.type)}>
                            <Card style={styles.typeRow}>
                                <item.icon size={24} color={t.textSecondary} />
                                <View style={styles.typeText}>
                                    <Text variant="headline" weight="medium">
                                        {item.title}
                                    </Text>
                                    <Text variant="caption" tone="secondary">
                                        {item.help}
                                    </Text>
                                </View>
                            </Card>
                        </Pressable>
                    ))}
                </View>
            </Screen>
        );
    }

    const title = MONITOR_TYPES.find((item) => item.type === type)?.title ?? "";

    return (
        <MonitorForm
            title={`New ${title.toLowerCase()} monitor`}
            type={type}
            close
            submitLabel="Create monitor"
            busy={busy}
            error={error}
            onSubmit={(input) => void create(input)}
            initial={{
                type,
                name: "",
                address: "",
                port: undefined,
                keyword: "",
                invertKeyword: false,
                intervalSeconds: 300,
                confirmChecks: 2,
                severity: "normal",
                notificationIds: channels.filter((c) => c.isDefault).map((c) => c.id),
            }}
        />
    );
}

const styles = StyleSheet.create({
    intro: { gap: space.xs, paddingVertical: space.lg },
    types: { gap: space.sm },
    typeRow: { flexDirection: "row", alignItems: "center", gap: space.md },
    typeText: { flex: 1, gap: 2 },
});
