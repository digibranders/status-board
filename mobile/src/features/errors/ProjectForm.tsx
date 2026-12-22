import { CaretDown } from "phosphor-react-native";
import { useState, type ReactNode } from "react";
import { Pressable, StyleSheet, Switch, View } from "react-native";
import type { Channel } from "@/core/store/channels";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { OptionSheet } from "@/ui/OptionSheet";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { channelWarning, type ProjectForm as Form } from "./projectLogic";

/** The fields every project shares: name, linked monitor, whether to alert, and which channels get the alert. */
export function ProjectForm({
    form,
    onChange,
    monitors,
    channels,
    nameError,
}: {
    form: Form;
    onChange: (next: Form) => void;
    monitors: { id: number; name: string }[];
    channels: Channel[];
    nameError: string | null;
}) {
    const { t } = useTheme();
    const [monitorSheet, setMonitorSheet] = useState(false);
    const monitorName = monitors.find((monitor) => monitor.id === form.monitorId)?.name ?? "None";
    const warning = channelWarning(form);

    function toggleChannel(id: number, on: boolean) {
        onChange({ ...form, notificationIds: on ? [...form.notificationIds, id] : form.notificationIds.filter((existing) => existing !== id) });
    }

    return (
        <View style={styles.wrap}>
            <Field
                label="Project name"
                value={form.name}
                onChangeText={(name) => onChange({ ...form, name })}
                maxLength={150}
                returnKeyType="done"
                error={nameError}
                help="Shown in the list and in alerts"
            />

            <Labeled label="Linked monitor" help="Its recent errors show on the monitor screen">
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Linked monitor: ${monitorName}`}
                    onPress={() => setMonitorSheet(true)}
                    style={[styles.select, { borderColor: t.line, backgroundColor: t.surface }]}
                >
                    <Text numberOfLines={1} style={styles.selectText}>
                        {monitorName}
                    </Text>
                    <CaretDown size={18} color={t.textSecondary} />
                </Pressable>
            </Labeled>

            <Labeled label="Alert me">
                <SegmentedControl
                    label="Alert me"
                    options={[
                        { value: "new", label: "New issues" },
                        { value: "off", label: "Off" },
                    ]}
                    value={form.alertMode}
                    onChange={(alertMode) => onChange({ ...form, alertMode })}
                />
            </Labeled>

            {form.alertMode === "new" ? (
                <Labeled label="Notify via">
                    {channels.length === 0 ? (
                        <Text tone="tertiary">No channels yet. Add one under Alerts in the menu.</Text>
                    ) : (
                        <Card style={styles.channels}>
                            {channels.map((channel) => (
                                <View key={channel.id} style={styles.channel}>
                                    <Text numberOfLines={1} style={styles.channelName}>
                                        {channel.name}
                                    </Text>
                                    <Switch
                                        accessibilityLabel={channel.name}
                                        value={form.notificationIds.includes(channel.id)}
                                        onValueChange={(on) => toggleChannel(channel.id, on)}
                                        trackColor={{ true: t.up, false: t.line }}
                                    />
                                </View>
                            ))}
                        </Card>
                    )}
                    {warning ? (
                        <Text variant="caption" tone="warn">
                            {warning}
                        </Text>
                    ) : null}
                </Labeled>
            ) : null}

            <OptionSheet<number>
                visible={monitorSheet}
                title="Linked monitor"
                options={[{ value: 0, label: "None" }, ...monitors.map((monitor) => ({ value: monitor.id, label: monitor.name }))]}
                value={form.monitorId}
                onSelect={(monitorId) => onChange({ ...form, monitorId })}
                onClose={() => setMonitorSheet(false)}
            />
        </View>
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
    wrap: { gap: space.lg },
    labeled: { gap: space.xs + 2 },
    select: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: space.md },
    selectText: { flex: 1 },
    channels: { paddingVertical: space.xs },
    channel: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 48 },
    channelName: { flex: 1 },
});
