import { ArrowDown, ArrowUp, Plus, X } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { deleteServerApp, reorderServerApps, saveServerApp } from "@/core/servers/api";
import { appUrlProblem, MAX_RULES, RULE_TYPES, rulesValid } from "@/core/servers/format";
import type { Rule, RuleType, ServerAppSummary } from "@/core/servers/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { OptionSheet } from "@/ui/OptionSheet";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

interface LocalRule {
    uid: number;
    type: RuleType;
    pattern: string;
}

let uidCounter = 1;
const makeRule = (type: RuleType = "unit", pattern = ""): LocalRule => ({
    uid: uidCounter++,
    type,
    pattern,
});

export function AppEditorModal({
    visible,
    serverId,
    projectId,
    app,
    apps = [],
    onClose,
    onSaved,
}: {
    visible: boolean;
    serverId: number;
    projectId: number;
    app: ServerAppSummary | null;
    apps?: ServerAppSummary[];
    onClose: () => void;
    onSaved: () => void;
}) {
    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            {visible ? (
                <AppEditorBody serverId={serverId} projectId={projectId} app={app} apps={apps} onClose={onClose} onSaved={onSaved} />
            ) : null}
        </Modal>
    );
}

function AppEditorBody({
    serverId,
    projectId,
    app,
    apps,
    onClose,
    onSaved,
}: {
    serverId: number;
    projectId: number;
    app: ServerAppSummary | null;
    apps: ServerAppSummary[];
    onClose: () => void;
    onSaved: () => void;
}) {
    const { t } = useTheme();
    const request = useApp((s) => s.request);
    const isEdit = Boolean(app);

    const [name, setName] = useState(app?.name ?? "");
    const [url, setUrl] = useState(app?.url ?? "");
    const [rules, setRules] = useState<LocalRule[]>(() =>
        app && app.rules.length > 0 ? app.rules.map((r) => makeRule(r.type, r.pattern)) : [makeRule()]
    );
    const [orderedApps, setOrderedApps] = useState<ServerAppSummary[]>(() => apps.slice().sort((a, b) => a.priority - b.priority));
    const [reordering, setReordering] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [rulePickerUid, setRulePickerUid] = useState<number | null>(null);

    const normalizedRules: Rule[] = useMemo(
        () => rules.map((r) => ({ type: r.type, pattern: r.pattern.trim() })).filter((r) => r.pattern !== ""),
        [rules]
    );
    const trimmedUrl = url.trim();
    const urlError = appUrlProblem(trimmedUrl);
    const canSave = name.trim().length > 0 && rulesValid(normalizedRules) && urlError === null && !saving;

    async function moveApp(index: number, delta: -1 | 1) {
        const nextIndex = index + delta;
        if (nextIndex < 0 || nextIndex >= orderedApps.length || reordering) {
            return;
        }
        const copy = orderedApps.slice();
        const [moved] = copy.splice(index, 1);
        copy.splice(nextIndex, 0, moved!);
        setOrderedApps(copy);
        setReordering(true);
        setError("");
        try {
            await reorderServerApps(
                request,
                serverId,
                projectId,
                copy.map((a) => a.id)
            );
            onSaved();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setReordering(false);
        }
    }

    async function submit() {
        if (!canSave) {
            return;
        }
        setSaving(true);
        setError("");
        try {
            await saveServerApp(request, serverId, projectId, {
                ...(app ? { id: app.id } : {}),
                name: name.trim(),
                url: trimmedUrl || null,
                rules: normalizedRules,
            });
            onSaved();
            onClose();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setSaving(false);
        }
    }

    function confirmDelete() {
        if (!app) {
            return;
        }
        Alert.alert("Delete this app?", `${app.name} rules will be removed. Workloads remain in the project.`, [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    setSaving(true);
                    void deleteServerApp(request, serverId, projectId, app.id)
                        .then(() => {
                            onSaved();
                            onClose();
                        })
                        .catch((e: unknown) => setError(messageOf(e)))
                        .finally(() => setSaving(false));
                },
            },
        ]);
    }

    const activeRule = rules.find((r) => r.uid === rulePickerUid);

    return (
        <SafeAreaView style={[styles.root, { backgroundColor: t.bg }]} edges={["top", "bottom"]}>
            <View style={[styles.header, { borderBottomColor: t.line }]}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.closeBtn}>
                    <X size={24} color={t.text} />
                </Pressable>
                <Text variant="headline" weight="medium" style={styles.headerTitle}>
                    {isEdit ? "Edit app" : "Add app"}
                </Text>
                <View style={styles.closeBtn} />
            </View>

            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                <Field label="App name" placeholder="For example API or Worker" value={name} onChangeText={setName} maxLength={100} />
                <Field
                    label="App URL (optional)"
                    placeholder="https://app.example.com"
                    value={url}
                    onChangeText={setUrl}
                    autoCapitalize="none"
                    autoCorrect={false}
                    keyboardType="url"
                    maxLength={200}
                    error={urlError}
                />

                <View style={styles.section}>
                    <Text variant="caption" weight="medium" tone="secondary">
                        Matching rules ({rules.length}/{MAX_RULES})
                    </Text>
                    {rules.map((rule, idx) => {
                        const typeLabel = RULE_TYPES.find((o) => o.value === rule.type)?.label ?? rule.type;
                        return (
                            <Card key={rule.uid} style={styles.ruleCard}>
                                <View style={styles.ruleTop}>
                                    <Pressable
                                        accessibilityRole="button"
                                        onPress={() => setRulePickerUid(rule.uid)}
                                        style={[styles.ruleTypeBtn, { borderColor: t.line, backgroundColor: t.surfaceHigh }]}
                                    >
                                        <Text variant="caption" weight="medium">
                                            {typeLabel}
                                        </Text>
                                    </Pressable>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Remove rule ${idx + 1}`}
                                        onPress={() => setRules((curr) => (curr.length > 1 ? curr.filter((r) => r.uid !== rule.uid) : [makeRule()]))}
                                        style={styles.removeBtn}
                                    >
                                        <X size={18} color={t.textSecondary} />
                                    </Pressable>
                                </View>
                                <Field
                                    label="Pattern"
                                    placeholder="For example oyechats-api*"
                                    value={rule.pattern}
                                    onChangeText={(pattern) => setRules((curr) => curr.map((r) => (r.uid === rule.uid ? { ...r, pattern } : r)))}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                />
                            </Card>
                        );
                    })}

                    <Button
                        variant="secondary"
                        label="Add rule"
                        disabled={rules.length >= MAX_RULES}
                        onPress={() => setRules((curr) => [...curr, makeRule()])}
                        icon={<Plus size={16} color={t.text} />}
                    />
                </View>

                {isEdit && orderedApps.length > 1 ? (
                    <View style={styles.section}>
                        <Text variant="caption" weight="medium" tone="secondary">
                            App priority (first app wins overlapping workloads)
                        </Text>
                        <Card style={styles.priorityCard}>
                            {orderedApps.map((item, index) => (
                                <View key={item.id} style={[styles.prioRow, { borderBottomColor: t.line }]}>
                                    <Text variant="caption" mono tone="tertiary" style={styles.prioIdx}>
                                        {index + 1}
                                    </Text>
                                    <Text
                                        weight={item.id === app?.id ? "medium" : "regular"}
                                        tone={item.id === app?.id ? "accent" : "primary"}
                                        style={styles.prioName}
                                        numberOfLines={1}
                                    >
                                        {item.name}
                                    </Text>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Move ${item.name} up`}
                                        disabled={index === 0 || reordering}
                                        onPress={() => void moveApp(index, -1)}
                                        style={styles.prioBtn}
                                    >
                                        <ArrowUp size={16} color={index === 0 ? t.textTertiary : t.text} />
                                    </Pressable>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Move ${item.name} down`}
                                        disabled={index === orderedApps.length - 1 || reordering}
                                        onPress={() => void moveApp(index, 1)}
                                        style={styles.prioBtn}
                                    >
                                        <ArrowDown size={16} color={index === orderedApps.length - 1 ? t.textTertiary : t.text} />
                                    </Pressable>
                                </View>
                            ))}
                        </Card>
                    </View>
                ) : null}

                {error ? (
                    <Text variant="caption" tone="down">
                        {error}
                    </Text>
                ) : null}

                <Button label={isEdit ? "Save app" : "Create app"} loading={saving} disabled={!canSave} onPress={() => void submit()} />
                {isEdit ? <Button variant="danger" label="Delete app" disabled={saving} onPress={confirmDelete} /> : null}
            </ScrollView>

            <OptionSheet
                visible={rulePickerUid !== null}
                title="Rule type"
                options={RULE_TYPES.map((r) => ({ value: r.value, label: r.label }))}
                value={activeRule?.type ?? "unit"}
                onSelect={(type) => {
                    if (rulePickerUid !== null) {
                        setRules((curr) => curr.map((r) => (r.uid === rulePickerUid ? { ...r, type } : r)));
                    }
                }}
                onClose={() => setRulePickerUid(null)}
            />
        </SafeAreaView>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1 },
    header: { flexDirection: "row", alignItems: "center", minHeight: 52, paddingHorizontal: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
    closeBtn: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    headerTitle: { flex: 1, textAlign: "center" },
    body: { padding: space.lg, gap: space.lg, paddingBottom: space.xxl },
    section: { gap: space.sm },
    ruleCard: { gap: space.sm },
    ruleTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
    ruleTypeBtn: { minHeight: 34, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
    removeBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
    priorityCard: { paddingVertical: 0 },
    prioRow: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
    prioIdx: { width: 20 },
    prioName: { flex: 1 },
    prioBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
});
