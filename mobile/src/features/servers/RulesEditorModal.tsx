import { ArrowDown, ArrowUp, Plus, Sparkle, Warning, X } from "phosphor-react-native";
import { useEffect, useMemo, useState } from "react";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { listProjects } from "@/core/errors/api";
import type { ErrorProject } from "@/core/errors/types";
import {
    getServerProjects,
    previewServerRules,
    reorderServerProjects,
    saveServerApp,
    saveServerProject,
    suggestServerProjects,
} from "@/core/servers/api";
import {
    looksLikeIconUrl,
    MAX_RULES,
    RULE_TYPES,
    rulesValid,
    suggestedIconUrl,
} from "@/core/servers/format";
import type { Rule, RuleType, ServerProjectDetail, ServerProjectSummary, ServerSuggestion } from "@/core/servers/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { OptionSheet } from "@/ui/OptionSheet";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { ProjectIcon } from "./ProjectIcon";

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

export function RulesEditorModal({
    visible,
    serverId,
    project,
    hasApps = false,
    onClose,
    onSaved,
}: {
    visible: boolean;
    serverId: number;
    project: ServerProjectDetail | null;
    hasApps?: boolean;
    onClose: () => void;
    onSaved: (projectId: number) => void;
}) {
    return (
        <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
            {visible ? (
                <RulesEditorBody serverId={serverId} project={project} hasApps={hasApps} onClose={onClose} onSaved={onSaved} />
            ) : null}
        </Modal>
    );
}

function RulesEditorBody({
    serverId,
    project,
    hasApps,
    onClose,
    onSaved,
}: {
    serverId: number;
    project: ServerProjectDetail | null;
    hasApps: boolean;
    onClose: () => void;
    onSaved: (projectId: number) => void;
}) {
    const { t } = useTheme();
    const request = useApp((s) => s.request);
    const isEdit = Boolean(project);
    const allowEmpty = isEdit && hasApps;

    const [name, setName] = useState(project?.name ?? "");
    const [iconUrl, setIconUrl] = useState(project?.iconUrl ?? "");
    const [iconBaseUrl, setIconBaseUrl] = useState<string | null>(null);
    const [selectedErrorProjectId, setSelectedErrorProjectId] = useState<number>(project?.errorProjectId ?? 0);
    const [errorProjects, setErrorProjects] = useState<ErrorProject[]>([]);
    const [rules, setRules] = useState<LocalRule[]>(() => {
        if (project && project.rules.length > 0) {
            return project.rules.map((r) => makeRule(r.type, r.pattern));
        }
        return allowEmpty ? [] : [makeRule()];
    });
    const [pendingApps, setPendingApps] = useState<NonNullable<ServerSuggestion["apps"]>>([]);
    const [suggestions, setSuggestions] = useState<ServerSuggestion[]>([]);
    const [suggestionsLoading, setSuggestionsLoading] = useState(!project);
    const [orderedProjects, setOrderedProjects] = useState<ServerProjectSummary[]>([]);
    const [reordering, setReordering] = useState(false);

    const [preview, setPreview] = useState<{ count: number; names: string[] } | null>(null);
    const [previewLoading, setPreviewLoading] = useState(false);
    const [previewError, setPreviewError] = useState("");
    const [saving, setSaving] = useState(false);
    const [saveError, setSaveError] = useState("");

    const [rulePickerUid, setRulePickerUid] = useState<number | null>(null);
    const [errorPickerOpen, setErrorPickerOpen] = useState(false);

    useEffect(() => {
        let active = true;
        listProjects(request)
            .then((list) => {
                if (active) {
                    setErrorProjects(list);
                }
            })
            .catch(() => {
                if (active) {
                    setErrorProjects([]);
                }
            });

        getServerProjects(request, serverId)
            .then((reply) => {
                if (active) {
                    setIconBaseUrl(reply.iconBaseUrl ?? null);
                    setOrderedProjects(reply.projects.slice().sort((a, b) => a.priority - b.priority));
                }
            })
            .catch(() => undefined);

        if (!isEdit) {
            suggestServerProjects(request, serverId)
                .then((list) => {
                    if (active) {
                        setSuggestions(list);
                    }
                })
                .catch(() => {
                    if (active) {
                        setSuggestions([]);
                    }
                })
                .finally(() => {
                    if (active) {
                        setSuggestionsLoading(false);
                    }
                });
        }
        return () => {
            active = false;
        };
    }, [serverId, isEdit, request]);

    const normalizedRules: Rule[] = useMemo(
        () => rules.map((r) => ({ type: r.type, pattern: r.pattern.trim() })).filter((r) => r.pattern !== ""),
        [rules]
    );

    const hasWildcardAll = useMemo(
        () => normalizedRules.some((r) => r.pattern === "*" || r.pattern === ".*"),
        [normalizedRules]
    );

    const canPreview = rulesValid(normalizedRules);
    const validForSave = rulesValid(normalizedRules, { allowEmpty });

    useEffect(() => {
        if (!canPreview) {
            return undefined;
        }
        let active = true;
        const timer = setTimeout(() => {
            setPreviewLoading(true);
            previewServerRules(request, serverId, normalizedRules)
                .then((res) => {
                    if (active) {
                        setPreview(res);
                        setPreviewError("");
                    }
                })
                .catch((e: unknown) => {
                    if (active) {
                        setPreviewError(messageOf(e));
                    }
                })
                .finally(() => {
                    if (active) {
                        setPreviewLoading(false);
                    }
                });
        }, 300);

        return () => {
            active = false;
            clearTimeout(timer);
        };
    }, [serverId, canPreview, normalizedRules, request]);

    const suggestedUrl = suggestedIconUrl(iconBaseUrl, name);
    const trimmedIconUrl = iconUrl.trim();
    const iconUrlInvalid = trimmedIconUrl !== "" && !looksLikeIconUrl(trimmedIconUrl);
    const canSave = name.trim().length > 0 && validForSave && !iconUrlInvalid && !saving;

    async function moveProject(index: number, delta: -1 | 1) {
        const nextIndex = index + delta;
        if (nextIndex < 0 || nextIndex >= orderedProjects.length || reordering) {
            return;
        }
        const copy = orderedProjects.slice();
        const [moved] = copy.splice(index, 1);
        copy.splice(nextIndex, 0, moved!);
        setOrderedProjects(copy);
        setReordering(true);
        try {
            await reorderServerProjects(
                request,
                serverId,
                copy.map((p) => p.id)
            );
        } catch (e) {
            setSaveError(messageOf(e));
        } finally {
            setReordering(false);
        }
    }

    async function submit() {
        if (!canSave) {
            return;
        }
        setSaving(true);
        setSaveError("");
        try {
            const id = await saveServerProject(request, serverId, {
                ...(project ? { id: project.id } : {}),
                name: name.trim(),
                rules: normalizedRules,
                errorProjectId: selectedErrorProjectId > 0 ? selectedErrorProjectId : null,
                iconUrl: trimmedIconUrl || null,
            });
            if (!isEdit && pendingApps.length > 0) {
                for (const app of pendingApps) {
                    if (rulesValid(app.rules)) {
                        await saveServerApp(request, serverId, id, {
                            name: app.name,
                            rules: app.rules,
                        });
                    }
                }
            }
            onSaved(id);
            onClose();
        } catch (e) {
            setSaveError(messageOf(e));
        } finally {
            setSaving(false);
        }
    }

    const activeRule = rules.find((r) => r.uid === rulePickerUid);
    const selectedErrorName = errorProjects.find((p) => p.id === selectedErrorProjectId)?.name ?? "None";
    const shownPreview = canPreview ? preview : null;

    return (
        <SafeAreaView style={[styles.root, { backgroundColor: t.bg }]} edges={["top", "bottom"]}>
            <View style={[styles.header, { borderBottomColor: t.line }]}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} style={styles.closeBtn}>
                    <X size={24} color={t.text} />
                </Pressable>
                <Text variant="headline" weight="medium" style={styles.headerTitle}>
                    {isEdit ? "Edit rules" : "Create project"}
                </Text>
                <View style={styles.closeBtn} />
            </View>

            <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
                {!isEdit ? (
                    <View style={styles.section}>
                        <View style={styles.sectionHead}>
                            <Sparkle size={14} color={t.accent} />
                            <Text variant="caption" weight="medium" tone="secondary">
                                Suggestions from running workloads
                            </Text>
                        </View>
                        {suggestionsLoading ? (
                            <Skeleton height={36} />
                        ) : suggestions.length === 0 ? (
                            <Text variant="caption" tone="tertiary">
                                No unassigned groups detected yet.
                            </Text>
                        ) : (
                            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
                                {suggestions.map((sug, idx) => {
                                    const appCount = sug.apps?.length ?? 0;
                                    const countText =
                                        appCount > 0 ? `${sug.workloadKeys.length}, ${appCount} apps` : String(sug.workloadKeys.length);
                                    return (
                                        <Pressable
                                            key={`${sug.name}-${idx}`}
                                            accessibilityRole="button"
                                            onPress={() => {
                                                setName(sug.name);
                                                setRules(sug.rules.length > 0 ? sug.rules.map((r) => makeRule(r.type, r.pattern)) : [makeRule()]);
                                                setPendingApps(sug.apps ?? []);
                                            }}
                                            style={[styles.chip, { backgroundColor: t.surface, borderColor: t.line }]}
                                        >
                                            <Text variant="caption" weight="medium">
                                                {sug.name} ({countText})
                                            </Text>
                                        </Pressable>
                                    );
                                })}
                            </ScrollView>
                        )}
                        {pendingApps.length > 0 ? (
                            <Text variant="caption" tone="accent">
                                Will also create {pendingApps.length} apps: {pendingApps.map((a) => a.name).join(", ")}
                            </Text>
                        ) : null}
                    </View>
                ) : null}

                <Field label="Project name" placeholder="For example OyeChats" value={name} onChangeText={setName} maxLength={100} />

                <View style={styles.iconBlock}>
                    <View style={styles.iconRow}>
                        <ProjectIcon url={looksLikeIconUrl(trimmedIconUrl) ? trimmedIconUrl : null} name={name || "?"} size="lg" />
                        <View style={styles.iconInput}>
                            <Field
                                label="Icon URL (optional)"
                                placeholder={suggestedUrl || "https://.../icon.png"}
                                value={iconUrl}
                                onChangeText={setIconUrl}
                                autoCapitalize="none"
                                autoCorrect={false}
                                keyboardType="url"
                                error={iconUrlInvalid ? "Use an https URL ending in .png, .webp, .jpg, or .svg" : null}
                            />
                        </View>
                    </View>
                    {suggestedUrl && trimmedIconUrl !== suggestedUrl ? (
                        <Button variant="secondary" label="Use suggested address" onPress={() => setIconUrl(suggestedUrl)} />
                    ) : null}
                </View>

                <View style={styles.fieldGap}>
                    <Text variant="caption" weight="medium" tone="secondary">
                        Linked error project
                    </Text>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => setErrorPickerOpen(true)}
                        style={[styles.pickerBtn, { backgroundColor: t.surface, borderColor: t.line }]}
                    >
                        <Text>{selectedErrorName}</Text>
                    </Pressable>
                </View>

                <View style={styles.section}>
                    <View style={styles.rulesHead}>
                        <Text variant="caption" weight="medium" tone="secondary">
                            Matching rules ({rules.length}/{MAX_RULES})
                        </Text>
                    </View>

                    {allowEmpty && rules.length === 0 ? (
                        <Text variant="caption" tone="tertiary">
                            No project-level rules. Workloads are matched by this project&apos;s apps.
                        </Text>
                    ) : null}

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
                                        onPress={() =>
                                            setRules((curr) =>
                                                curr.length > 1
                                                    ? curr.filter((r) => r.uid !== rule.uid)
                                                    : allowEmpty
                                                      ? []
                                                      : [makeRule()]
                                            )
                                        }
                                        style={styles.removeBtn}
                                    >
                                        <X size={18} color={t.textSecondary} />
                                    </Pressable>
                                </View>
                                <Field
                                    label="Pattern"
                                    placeholder="For example oyechats-* or docker-web*"
                                    value={rule.pattern}
                                    onChangeText={(pattern) =>
                                        setRules((curr) => curr.map((r) => (r.uid === rule.uid ? { ...r, pattern } : r)))
                                    }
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

                <Card style={styles.previewCard}>
                    <View style={styles.rulesHead}>
                        <Text variant="caption" weight="medium" tone="secondary">
                            Preview matches
                        </Text>
                        {shownPreview && !previewLoading ? (
                            <Text variant="caption" mono tone="accent">
                                {shownPreview.count} matched
                            </Text>
                        ) : null}
                    </View>
                    {hasWildcardAll ? (
                        <View style={styles.warnRow}>
                            <Warning size={15} color={t.warnText} weight="fill" />
                            <Text variant="caption" tone="warn" style={styles.warnText}>
                                A bare * pattern matches every workload on this server.
                            </Text>
                        </View>
                    ) : null}
                    {previewLoading ? (
                        <Skeleton height={48} />
                    ) : canPreview && previewError ? (
                        <Text variant="caption" tone="down">
                            {previewError}
                        </Text>
                    ) : !shownPreview ? (
                        <Text variant="caption" tone="tertiary">
                            Enter a rule pattern to preview matching workloads.
                        </Text>
                    ) : shownPreview.names.length === 0 ? (
                        <Text variant="caption" tone="tertiary">
                            0 workloads match right now.
                        </Text>
                    ) : (
                        <View style={styles.previewList}>
                            {shownPreview.names.map((item, i) => (
                                <Text key={`${item}-${i}`} variant="caption" mono>
                                    • {item}
                                </Text>
                            ))}
                        </View>
                    )}
                </Card>

                {isEdit && orderedProjects.length > 1 ? (
                    <View style={styles.section}>
                        <Text variant="caption" weight="medium" tone="secondary">
                            Matching priority (first project wins overlapping workloads)
                        </Text>
                        <Card style={styles.priorityCard}>
                            {orderedProjects.map((item, index) => (
                                <View key={item.id} style={[styles.prioRow, { borderBottomColor: t.line }]}>
                                    <Text variant="caption" mono tone="tertiary" style={styles.prioIdx}>
                                        {index + 1}
                                    </Text>
                                    <Text
                                        weight={item.id === project?.id ? "medium" : "regular"}
                                        tone={item.id === project?.id ? "accent" : "primary"}
                                        style={styles.prioName}
                                        numberOfLines={1}
                                    >
                                        {item.name}
                                    </Text>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Move ${item.name} up`}
                                        disabled={index === 0 || reordering}
                                        onPress={() => void moveProject(index, -1)}
                                        style={styles.prioBtn}
                                    >
                                        <ArrowUp size={16} color={index === 0 ? t.textTertiary : t.text} />
                                    </Pressable>
                                    <Pressable
                                        accessibilityRole="button"
                                        accessibilityLabel={`Move ${item.name} down`}
                                        disabled={index === orderedProjects.length - 1 || reordering}
                                        onPress={() => void moveProject(index, 1)}
                                        style={styles.prioBtn}
                                    >
                                        <ArrowDown size={16} color={index === orderedProjects.length - 1 ? t.textTertiary : t.text} />
                                    </Pressable>
                                </View>
                            ))}
                        </Card>
                    </View>
                ) : null}

                {saveError ? (
                    <Text variant="caption" tone="down">
                        {saveError}
                    </Text>
                ) : null}

                <Button label={isEdit ? "Save project" : "Create project"} loading={saving} disabled={!canSave} onPress={() => void submit()} />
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

            <OptionSheet
                visible={errorPickerOpen}
                title="Linked error project"
                options={[{ value: 0, label: "None" }, ...errorProjects.map((ep) => ({ value: ep.id, label: ep.name }))]}
                value={selectedErrorProjectId}
                onSelect={setSelectedErrorProjectId}
                onClose={() => setErrorPickerOpen(false)}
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
    sectionHead: { flexDirection: "row", alignItems: "center", gap: 6 },
    chips: { gap: space.xs },
    chip: { paddingHorizontal: space.md, paddingVertical: space.sm, borderRadius: radius.pill, borderWidth: 1 },
    iconBlock: { gap: space.sm },
    iconRow: { flexDirection: "row", alignItems: "flex-start", gap: space.md },
    iconInput: { flex: 1 },
    fieldGap: { gap: space.xs },
    pickerBtn: { minHeight: 48, borderRadius: radius.control, borderWidth: 1, justifyContent: "center", paddingHorizontal: space.md },
    rulesHead: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    ruleCard: { gap: space.sm },
    ruleTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
    ruleTypeBtn: { minHeight: 34, paddingHorizontal: space.md, borderRadius: radius.pill, borderWidth: 1, justifyContent: "center" },
    removeBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
    previewCard: { gap: space.sm },
    warnRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    warnText: { flex: 1 },
    previewList: { gap: 4 },
    priorityCard: { paddingVertical: 0 },
    prioRow: { flexDirection: "row", alignItems: "center", minHeight: 48, gap: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
    prioIdx: { width: 20 },
    prioName: { flex: 1 },
    prioBtn: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
});
