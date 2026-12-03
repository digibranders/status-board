import * as Crypto from "expo-crypto";
import { useRouter } from "expo-router";
import { Globe, HardDrives, Heartbeat, MagnifyingGlass, Plugs, type Icon } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { newMonitor, suggestName, validateNewMonitor, type MonitorType, type NewMonitorInput, type Severity } from "@/core/monitors/factory";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const TYPES: { type: MonitorType; title: string; help: string; icon: Icon }[] = [
    { type: "http", title: "Website", help: "Checks that a page responds with a good status", icon: Globe },
    { type: "keyword", title: "Keyword on a page", help: "Alerts when some text appears or goes missing", icon: MagnifyingGlass },
    { type: "ping", title: "Server ping", help: "Checks that a host answers", icon: HardDrives },
    { type: "port", title: "Port", help: "Checks that a TCP port accepts connections", icon: Plugs },
    { type: "push", title: "Heartbeat", help: "Alerts when a cron job stops checking in", icon: Heartbeat },
];

const randomToken = () =>
    Array.from(Crypto.getRandomBytes(16), (byte) => byte.toString(16).padStart(2, "0")).join("");

export default function NewMonitorScreen() {
    const router = useRouter();
    const { t } = useTheme();
    const channels = useApp((s) => s.channels);
    const request = useApp((s) => s.request);

    const [type, setType] = useState<MonitorType | null>(null);
    const [address, setAddress] = useState("");
    const [name, setName] = useState("");
    const [port, setPort] = useState("");
    const [keyword, setKeyword] = useState("");
    const [invert, setInvert] = useState(false);
    const [interval, setInterval] = useState(300);
    const [checks, setChecks] = useState<1 | 2 | 3>(2);
    const [severity, setSeverity] = useState<Severity>("normal");
    const [selected, setSelected] = useState<number[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    const chosenChannels = selected ?? channels.filter((c) => c.isDefault).map((c) => c.id);

    const input: NewMonitorInput | null = useMemo(
        () =>
            type
                ? {
                      type,
                      name: name.trim() || suggestName(address),
                      address,
                      port: port === "" ? undefined : Number(port),
                      keyword,
                      invertKeyword: invert,
                      intervalSeconds: interval,
                      confirmChecks: checks,
                      severity,
                      notificationIds: chosenChannels,
                  }
                : null,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [type, name, address, port, keyword, invert, interval, checks, severity, selected, channels]
    );

    async function create() {
        if (!input) {
            return;
        }
        const problem = validateNewMonitor(input);
        if (problem) {
            setError(problem);
            return;
        }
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
                    {TYPES.map((item) => (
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

    const needsUrl = type === "http" || type === "keyword";
    const needsHost = type === "ping" || type === "port";
    const title = TYPES.find((item) => item.type === type)?.title ?? "";

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={
                <>
                    {error ? (
                        <Text tone="down" variant="caption" style={styles.error}>
                            {error}
                        </Text>
                    ) : null}
                    <Button label="Create monitor" onPress={create} loading={busy} />
                </>
            }
        >
            <Header title={`New ${title.toLowerCase()} monitor`} close />
            <View style={styles.form}>
                {needsUrl ? (
                    <Field label="Address" value={address} onChangeText={setAddress} placeholder="https://shop.example.com" autoCapitalize="none" autoCorrect={false} keyboardType="url" mono />
                ) : null}
                {needsHost ? (
                    <Field label="Host" value={address} onChangeText={setAddress} placeholder="db.internal" autoCapitalize="none" autoCorrect={false} mono />
                ) : null}
                {type === "port" ? <Field label="Port" value={port} onChangeText={setPort} keyboardType="number-pad" placeholder="5432" mono /> : null}
                {type === "keyword" ? (
                    <>
                        <Field label="Text to look for" value={keyword} onChangeText={setKeyword} autoCapitalize="none" autoCorrect={false} />
                        <SegmentedControl
                            label="When to alert"
                            options={[
                                { value: "missing", label: "Text goes missing" },
                                { value: "present", label: "Text appears" },
                            ]}
                            value={invert ? "present" : "missing"}
                            onChange={(v) => setInvert(v === "present")}
                        />
                    </>
                ) : null}
                <Field label="Name" value={name} onChangeText={setName} placeholder={suggestName(address) || "Storefront"} />

                <Labeled label="Check every">
                    <SegmentedControl
                        label="Check every"
                        options={[
                            { value: 60, label: "1 min" },
                            { value: 300, label: "5 min" },
                            { value: 900, label: "15 min" },
                            { value: 1800, label: "30 min" },
                        ]}
                        value={interval}
                        onChange={setInterval}
                    />
                </Labeled>
                <Labeled label="Confirm failures before alerting">
                    <SegmentedControl
                        label="Confirm failures before alerting"
                        options={[
                            { value: 1, label: "1 check" },
                            { value: 2, label: "2 checks" },
                            { value: 3, label: "3 checks" },
                        ]}
                        value={checks}
                        onChange={setChecks}
                    />
                </Labeled>
                <Labeled label="Severity" help="Critical outages ring phones that have the app, even on silent where the phone allows it.">
                    <SegmentedControl
                        label="Severity"
                        options={[
                            { value: "critical", label: "Critical" },
                            { value: "normal", label: "Normal" },
                            { value: "low", label: "Low" },
                        ]}
                        value={severity}
                        onChange={setSeverity}
                    />
                </Labeled>

                <Labeled label="Alert through">
                    {channels.length === 0 ? (
                        <Text tone="tertiary">No channels yet. Add one in the Alerts tab.</Text>
                    ) : (
                        <Card style={styles.channelCard}>
                            {channels.map((channel) => (
                                <View key={channel.id} style={styles.channel}>
                                    <Text numberOfLines={1} style={styles.channelName}>
                                        {channel.name}
                                    </Text>
                                    <Switch
                                        accessibilityLabel={channel.name}
                                        value={chosenChannels.includes(channel.id)}
                                        onValueChange={(on) => setSelected(on ? [...chosenChannels, channel.id] : chosenChannels.filter((id) => id !== channel.id))}
                                        trackColor={{ true: t.up, false: t.line }}
                                    />
                                </View>
                            ))}
                        </Card>
                    )}
                </Labeled>
            </View>
        </Screen>
    );
}

function Labeled({ label, help, children }: { label: string; help?: string; children: React.ReactNode }) {
    return (
        <View style={styles.labeled}>
            <Text variant="caption" tone="secondary">
                {label}
            </Text>
            {children}
            {help ? (
                <Text variant="caption" tone="tertiary">
                    {help}
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    intro: { gap: space.xs, paddingVertical: space.lg },
    types: { gap: space.sm },
    typeRow: { flexDirection: "row", alignItems: "center", gap: space.md },
    typeText: { flex: 1, gap: 2 },
    form: { gap: space.lg, paddingTop: space.md },
    labeled: { gap: space.sm },
    channelCard: { paddingVertical: space.xs },
    channel: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 48 },
    channelName: { flex: 1 },
    error: { marginBottom: space.sm },
});
