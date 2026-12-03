import { useState } from "react";
import { StyleSheet, Switch, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { saveChannel, testChannel } from "@/core/channels/api";
import { defaultValues, fieldsFor, toNotification, validateChannel, type ChannelType, type ChannelValues } from "@/core/channels/forms";
import { messageOf } from "@/core/errors";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

export interface ChannelFormProps {
    /** "New Webhook channel" or "Edit Teams channel" */
    title: string;
    type: ChannelType;
    initialName: string;
    /** defaultValues(type) or valuesFromConfig(type, config) */
    initialValues: ChannelValues;
    initialIsDefault: boolean;
    /** Stored config when editing; keeps keys the form does not own */
    base?: Record<string, unknown>;
    /** Channel id when editing, null when creating */
    channelId: number | null;
    /** "Save channel" */
    submitLabel: string;
    onSaved: (id: number) => void;
}

type Result = { kind: "ok" | "error"; text: string };

/** One form for every channel type, built from the field list of the type. */
export function ChannelForm({ title, type, initialName, initialValues, initialIsDefault, base, channelId, submitLabel, onSaved }: ChannelFormProps) {
    const request = useApp((s) => s.request);

    const [name, setName] = useState(initialName);
    const [values, setValues] = useState<ChannelValues>(() => ({ ...defaultValues(type), ...initialValues }));
    const [isDefault, setIsDefault] = useState(initialIsDefault);
    const [applyExisting, setApplyExisting] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [result, setResult] = useState<Result | null>(null);
    const [testing, setTesting] = useState(false);
    const [saving, setSaving] = useState(false);

    function change(update: () => void) {
        update();
        setResult(null);
    }

    function setValue(key: string, value: string | boolean) {
        change(() => setValues((current) => ({ ...current, [key]: value })));
    }

    function build(): Record<string, unknown> | null {
        const problems = validateChannel(type, name, values);
        setErrors(problems);
        if (Object.keys(problems).length > 0) {
            return null;
        }
        return toNotification({ type, name, values, isDefault, applyExisting, base });
    }

    async function sendTest() {
        const notification = build();
        if (!notification) {
            return;
        }
        setResult(null);
        setTesting(true);
        try {
            const text = await testChannel(request, notification);
            setResult({ kind: "ok", text: text.startsWith("Sent") ? text : `Test sent: ${text}` });
        } catch (e) {
            setResult({ kind: "error", text: messageOf(e) });
        } finally {
            setTesting(false);
        }
    }

    async function save() {
        const notification = build();
        if (!notification) {
            return;
        }
        setResult(null);
        setSaving(true);
        try {
            onSaved(await saveChannel(request, notification, channelId));
        } catch (e) {
            setResult({ kind: "error", text: messageOf(e) });
            setSaving(false);
        }
    }

    const busy = testing || saving;

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={
                <>
                    {result ? (
                        <Text tone={result.kind === "ok" ? "up" : "down"} variant="caption" style={styles.result}>
                            {result.text}
                        </Text>
                    ) : null}
                    <View style={styles.buttons}>
                        <Button variant="secondary" label="Send test" onPress={() => void sendTest()} loading={testing} disabled={busy} />
                        <Button label={submitLabel} onPress={() => void save()} loading={saving} disabled={busy} />
                    </View>
                </>
            }
        >
            <Header title={title} close />
            <View style={styles.form}>
                <Field label="Name" value={name} onChangeText={(v) => change(() => setName(v))} placeholder="Ops email" error={errors.name} />
                {fieldsFor(type).map((spec) => {
                    if (spec.showWhen && !spec.showWhen(values)) {
                        return null;
                    }
                    const value = values[spec.key];
                    if (spec.kind === "switch") {
                        return (
                            <ToggleRow key={spec.key} label={spec.label} help={spec.help} value={value === true} onChange={(on) => setValue(spec.key, on)} />
                        );
                    }
                    if (spec.kind === "choice") {
                        return (
                            <SegmentedControl
                                key={spec.key}
                                label={spec.label}
                                options={spec.options ?? []}
                                value={typeof value === "string" ? value : ""}
                                onChange={(v) => setValue(spec.key, v)}
                            />
                        );
                    }
                    const keyboardType = spec.kind === "number" ? "number-pad" : spec.keyboard === "url" ? "url" : spec.keyboard === "email" ? "email-address" : "default";
                    return (
                        <Field
                            key={spec.key}
                            label={spec.label}
                            value={typeof value === "string" ? value : ""}
                            onChangeText={(v) => setValue(spec.key, v)}
                            placeholder={spec.placeholder}
                            help={spec.help}
                            error={errors[spec.key]}
                            mono={spec.mono}
                            keyboardType={keyboardType}
                            secureTextEntry={spec.kind === "secret"}
                            autoCapitalize="none"
                            autoCorrect={false}
                            multiline={spec.kind === "multiline"}
                            numberOfLines={spec.kind === "multiline" ? 5 : undefined}
                            textAlignVertical={spec.kind === "multiline" ? "top" : undefined}
                            style={spec.kind === "multiline" ? styles.multiline : undefined}
                        />
                    );
                })}
                <ToggleRow label="Use for new monitors" value={isDefault} onChange={(on) => change(() => setIsDefault(on))} />
                <ToggleRow
                    label="Use for all current monitors"
                    help="Turns this channel on for every monitor you have now"
                    value={applyExisting}
                    onChange={(on) => change(() => setApplyExisting(on))}
                />
            </View>
        </Screen>
    );
}

function ToggleRow({ label, help, value, onChange }: { label: string; help?: string; value: boolean; onChange: (on: boolean) => void }) {
    const { t } = useTheme();
    return (
        <View style={styles.toggle}>
            <View style={styles.toggleRow}>
                <Text style={styles.toggleLabel}>{label}</Text>
                <Switch accessibilityLabel={label} value={value} onValueChange={onChange} trackColor={{ true: t.up, false: t.line }} />
            </View>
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
    toggle: { gap: space.xs },
    toggleRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md, minHeight: 48 },
    toggleLabel: { flex: 1 },
    multiline: { minHeight: 120, paddingTop: space.md },
    result: { marginBottom: space.sm },
    buttons: { gap: space.sm },
});
