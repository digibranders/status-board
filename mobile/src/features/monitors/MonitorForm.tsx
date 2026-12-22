import { useState, type ReactNode } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { suggestName, validateNewMonitor, type MonitorType, type NewMonitorInput, type Severity } from "@/core/monitors/factory";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { formatDuration } from "@/ui/format";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

export interface MonitorFormProps {
    title: string;
    type: MonitorType;
    /** Starting values, read once. Only the channel selection follows later changes until the user touches a switch. */
    initial: NewMonitorInput;
    submitLabel: string;
    busy: boolean;
    error: string | null;
    onSubmit: (input: NewMonitorInput) => void;
    close?: boolean;
}

const INTERVAL_SECONDS = [60, 300, 900, 1800];

/** Interval choices, with one extra for a value set elsewhere so it shows as selected. */
function intervalOptions(current: number): { value: number; label: string }[] {
    const values = INTERVAL_SECONDS.includes(current) ? INTERVAL_SECONDS : [...INTERVAL_SECONDS, current].sort((a, b) => a - b);
    return values.map((value) => ({ value, label: INTERVAL_SECONDS.includes(value) ? `${value / 60} min` : formatDuration(value) }));
}

/** The fields shared by the create and edit screens. */
export function MonitorForm({ title, type, initial, submitLabel, busy, error, onSubmit, close }: MonitorFormProps) {
    const { t } = useTheme();
    const channels = useApp((s) => s.channels);

    const [address, setAddress] = useState(() => initial.address);
    const [name, setName] = useState(() => initial.name);
    const [port, setPort] = useState(() => (initial.port === undefined ? "" : String(initial.port)));
    const [keyword, setKeyword] = useState(() => initial.keyword ?? "");
    const [invert, setInvert] = useState(() => initial.invertKeyword === true);
    const [interval, setInterval] = useState(() => initial.intervalSeconds);
    const [checks, setChecks] = useState<1 | 2 | 3>(() => initial.confirmChecks);
    const [severity, setSeverity] = useState<Severity>(() => initial.severity);
    const [selected, setSelected] = useState<number[] | null>(null);
    const [problem, setProblem] = useState<string | null>(null);
    const [options] = useState(() => intervalOptions(initial.intervalSeconds));

    const chosenChannels = selected ?? initial.notificationIds;
    const needsUrl = type === "http" || type === "keyword";
    const needsHost = type === "ping" || type === "port";
    const shownError = problem ?? error;

    function submit() {
        const input: NewMonitorInput = {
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
        };
        const message = validateNewMonitor(input);
        setProblem(message);
        if (!message) {
            onSubmit(input);
        }
    }

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={
                <>
                    {shownError ? (
                        <Text tone="down" variant="caption" style={styles.error}>
                            {shownError}
                        </Text>
                    ) : null}
                    <Button label={submitLabel} onPress={submit} loading={busy} />
                </>
            }
        >
            <Header title={title} close={close} />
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
                    <SegmentedControl label="Check every" options={options} value={interval} onChange={setInterval} />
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
                        <Text tone="tertiary">No channels yet. Add one under Alerts in the menu.</Text>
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

function Labeled({ label, help, children }: { label: string; help?: string; children: ReactNode }) {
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
    form: { gap: space.lg, paddingTop: space.md },
    labeled: { gap: space.sm },
    channelCard: { paddingVertical: space.xs },
    channel: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 48 },
    channelName: { flex: 1 },
    error: { marginBottom: space.sm },
});
