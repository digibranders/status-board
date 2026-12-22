import { X } from "phosphor-react-native";
import { useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Switch, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { isRecurring, phoneClock, saveMaintenance, wallClock } from "@/core/maintenance/api";
import type { MaintenanceStrategy, MaintenanceSummary } from "@/core/maintenance/types";
import { MonitorPicker, SwitchList } from "@/features/pages/MonitorPicker";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { SegmentedControl, type Option } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

const STRATEGY_OPTIONS: Option<MaintenanceStrategy>[] = [
    { value: "manual", label: "Manual" },
    { value: "single", label: "Scheduled" },
    { value: "cron", label: "Cron" },
];

const CRON_PRESETS: { label: string; value: string }[] = [
    { label: "Daily 2am", value: "0 2 * * *" },
    { label: "Sun 3am", value: "0 3 * * 0" },
    { label: "Hourly", value: "0 * * * *" },
];

const PHONE_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone || "SAME_AS_SERVER";
const HOUR = 3600 * 1000;

export function MaintenanceFormModal({
    visible,
    editing,
    initialMonitorIds,
    initialPageIds,
    onClose,
    onSaved,
}: {
    visible: boolean;
    editing: MaintenanceSummary | null;
    initialMonitorIds: number[];
    initialPageIds: number[];
    onClose: () => void;
    onSaved: () => void;
}) {
    return (
        <Modal visible={visible} animationType="slide" presentationStyle="pageSheet" onRequestClose={onClose}>
            {visible ? (
                <MaintenanceFormBody
                    key={editing ? `edit-${editing.id}` : "new"}
                    editing={editing}
                    initialMonitorIds={initialMonitorIds}
                    initialPageIds={initialPageIds}
                    onClose={onClose}
                    onSaved={onSaved}
                />
            ) : null}
        </Modal>
    );
}

function MaintenanceFormBody({
    editing,
    initialMonitorIds,
    initialPageIds,
    onClose,
    onSaved,
}: {
    editing: MaintenanceSummary | null;
    initialMonitorIds: number[];
    initialPageIds: number[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTheme();
    const request = useApp((s) => s.request);

    const statusPages = useApp((s) => s.statusPages);
    const recurring = editing !== null && isRecurring(editing.strategy);
    const [opened] = useState(() => Date.now());
    const [title, setTitle] = useState(editing?.title ?? "");
    const [description, setDescription] = useState(editing?.description ?? "");
    const [strategy, setStrategy] = useState<MaintenanceStrategy>(editing?.strategy ?? "manual");
    const [active, setActive] = useState(editing ? editing.active : true);
    const [startDate, setStartDate] = useState(wallClock(editing?.dateRange?.[0]) || phoneClock(opened));
    const [endDate, setEndDate] = useState(wallClock(editing?.dateRange?.[1]) || phoneClock(opened + HOUR));
    const [zone, setZone] = useState(editing?.timezoneOption || PHONE_ZONE);
    const [cron, setCron] = useState(editing?.cron ?? "0 2 * * *");
    const [durationMinutes, setDurationMinutes] = useState(String(editing?.durationMinutes || 60));
    const [selectedMonitors, setSelectedMonitors] = useState<number[]>(initialMonitorIds);
    const [selectedPages, setSelectedPages] = useState<number[]>(initialPageIds);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    function applyQuickDuration(hoursFromNow: number, durationHours: number) {
        const start = Date.now() + hoursFromNow * HOUR;
        setStartDate(phoneClock(start));
        setEndDate(phoneClock(start + durationHours * HOUR));
        setZone(PHONE_ZONE);
    }

    async function submit() {
        setError(null);
        setBusy(true);
        try {
            await saveMaintenance(
                request,
                {
                    id: editing?.id,
                    title,
                    description,
                    strategy,
                    active,
                    startDate,
                    endDate,
                    cron,
                    durationMinutes: Number(durationMinutes) || 60,
                    timezoneOption: zone,
                },
                selectedMonitors,
                { stored: editing, pageIds: selectedPages }
            );
            onSaved();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <SafeAreaView style={[styles.container, { backgroundColor: t.bg }]} edges={["top", "bottom"]}>
            <View style={[styles.header, { borderBottomColor: t.line }]}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" hitSlop={10} onPress={onClose} style={styles.closeBtn}>
                    <X size={22} color={t.text} />
                </Pressable>
                <Text variant="headline" weight="medium" style={styles.headerTitle}>
                    {editing ? "Edit maintenance" : "New maintenance"}
                </Text>
                <View style={styles.closeBtn} />
            </View>

            <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
                <Field label="Title" placeholder="e.g. Database upgrade" value={title} onChangeText={setTitle} maxLength={150} />
                <Field
                    label="Description"
                    placeholder="Optional notes for users on status pages"
                    value={description}
                    onChangeText={setDescription}
                    multiline
                />

                <View style={styles.section}>
                    <Text variant="caption" tone="secondary">
                        Schedule
                    </Text>
                    {recurring ? (
                        <Card>
                            <Text variant="caption" tone="secondary">
                                This window repeats. Its schedule stays as it is. Change it in the web app.
                            </Text>
                        </Card>
                    ) : (
                        <SegmentedControl label="Schedule" options={STRATEGY_OPTIONS} value={strategy} onChange={setStrategy} />
                    )}
                </View>

                {strategy === "manual" ? (
                    <Card>
                        <Text variant="caption" tone="secondary">
                            Starts as soon as you save and holds back alerts until you pause it.
                        </Text>
                    </Card>
                ) : null}

                {strategy === "single" ? (
                    <View style={styles.section}>
                        <View style={styles.presetRow}>
                            <Pressable
                                accessibilityRole="button"
                                onPress={() => applyQuickDuration(0, 1)}
                                style={[styles.presetPill, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                            >
                                <Text variant="micro" weight="medium">
                                    Now for 1 h
                                </Text>
                            </Pressable>
                            <Pressable
                                accessibilityRole="button"
                                onPress={() => applyQuickDuration(0, 2)}
                                style={[styles.presetPill, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                            >
                                <Text variant="micro" weight="medium">
                                    Now for 2 h
                                </Text>
                            </Pressable>
                            <Pressable
                                accessibilityRole="button"
                                onPress={() => applyQuickDuration(6, 2)}
                                style={[styles.presetPill, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                            >
                                <Text variant="micro" weight="medium">
                                    In 6 h for 2 h
                                </Text>
                            </Pressable>
                        </View>
                        <Field
                            label="Start"
                            placeholder="YYYY-MM-DD HH:mm"
                            mono
                            value={startDate}
                            onChangeText={setStartDate}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        <Field
                            label="End"
                            placeholder="YYYY-MM-DD HH:mm"
                            mono
                            help={`Time zone: ${zone === "SAME_AS_SERVER" ? "same as the server" : zone}`}
                            value={endDate}
                            onChangeText={setEndDate}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                    </View>
                ) : null}

                {strategy === "cron" ? (
                    <View style={styles.section}>
                        <View style={styles.presetRow}>
                            {CRON_PRESETS.map((p) => (
                                <Pressable
                                    key={p.value}
                                    accessibilityRole="button"
                                    onPress={() => setCron(p.value)}
                                    style={[
                                        styles.presetPill,
                                        {
                                            borderColor: cron.trim() === p.value ? t.accent : t.line,
                                            backgroundColor: t.surfaceHigh,
                                        },
                                    ]}
                                >
                                    <Text variant="micro" weight="medium">
                                        {p.label}
                                    </Text>
                                </Pressable>
                            ))}
                        </View>
                        <Field
                            label="Cron expression"
                            placeholder="0 2 * * *"
                            value={cron}
                            onChangeText={setCron}
                            autoCapitalize="none"
                            autoCorrect={false}
                        />
                        <Field
                            label="Duration (minutes)"
                            placeholder="60"
                            value={durationMinutes}
                            onChangeText={setDurationMinutes}
                            keyboardType="number-pad"
                        />
                    </View>
                ) : null}

                <Card style={styles.activeCard}>
                    <View style={styles.activeText}>
                        <Text weight="medium">Active</Text>
                        <Text variant="caption" tone="tertiary">
                            Turn off to keep this window paused
                        </Text>
                    </View>
                    <Switch value={active} onValueChange={setActive} trackColor={{ true: t.up, false: t.line }} />
                </Card>

                <View style={styles.section}>
                    <Text variant="caption" tone="secondary">
                        Affected monitors ({selectedMonitors.length})
                    </Text>
                    <MonitorPicker selected={selectedMonitors} onChange={setSelectedMonitors} />
                </View>

                {statusPages.length > 0 ? (
                    <View style={styles.section}>
                        <Text variant="caption" tone="secondary">
                            Shown on status pages ({selectedPages.length})
                        </Text>
                        <SwitchList
                            items={statusPages.map(({ id, title: name }) => ({ id, name }))}
                            selected={selectedPages}
                            onChange={setSelectedPages}
                        />
                    </View>
                ) : null}

                {error ? (
                    <Text variant="caption" tone="down">
                        {error}
                    </Text>
                ) : null}

                <Button label={editing ? "Save changes" : "Create maintenance"} onPress={() => void submit()} loading={busy} />
            </ScrollView>
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    container: { flex: 1 },
    header: {
        flexDirection: "row",
        alignItems: "center",
        paddingHorizontal: space.sm,
        minHeight: 52,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    closeBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    headerTitle: { flex: 1, textAlign: "center" },
    content: { padding: space.lg, gap: space.md, paddingBottom: space.xxl },
    section: { gap: space.sm },
    presetRow: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    presetPill: { paddingHorizontal: space.md, minHeight: 44, justifyContent: "center", borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    activeCard: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    activeText: { flex: 1, gap: 2 },
});
