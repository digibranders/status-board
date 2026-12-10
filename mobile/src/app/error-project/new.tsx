import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { addProject } from "@/core/errors/api";
import { PLATFORMS, platformOf } from "@/core/errors/shared";
import { PlatformChip } from "@/features/errors/PlatformChip";
import { ProjectForm } from "@/features/errors/ProjectForm";
import { monitorChoices, nameProblem, newProjectForm, suggestName, toProjectInput, type NameSuggestion, type ProjectForm as Form } from "@/features/errors/projectLogic";
import { Button } from "@/ui/Button";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/** Create an error project: pick the platform, name it, choose the alerts, then open its setup guide. */
export default function NewProjectScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const channels = useApp((s) => s.channels);
    const monitorState = useApp((s) => s.monitorState);
    const monitors = useMemo(() => monitorChoices(monitorState.monitors), [monitorState]);

    const [form, setForm] = useState<Form>(() => newProjectForm(channels));
    // The name the app last filled in, so a name the user typed is never replaced
    const [suggestion, setSuggestion] = useState<NameSuggestion>({ name: "", suggested: "" });
    const [attempted, setAttempted] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    function pickPlatform(id: string) {
        const next = suggestName({ name: form.name, suggested: suggestion.suggested }, platformOf(id).name);
        setForm({ ...form, platform: id, name: next.name });
        setSuggestion(next);
    }

    async function create() {
        setAttempted(true);
        setError(null);
        if (!form.platform || nameProblem(form.name) !== null) {
            return;
        }
        setBusy(true);
        try {
            const project = await addProject(request, toProjectInput(form));
            router.replace({ pathname: "/error-project/[id]", params: { id: String(project.id) } });
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    const nameError = attempted ? nameProblem(form.name) : null;

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={
                <View style={styles.footer}>
                    {!form.platform ? (
                        <Text variant="caption" tone="tertiary" style={styles.hint}>
                            Pick a platform to continue
                        </Text>
                    ) : null}
                    {error ? (
                        <Text variant="caption" tone="down" style={styles.hint}>
                            {error}
                        </Text>
                    ) : null}
                    <Button label="Create project" disabled={!form.platform} loading={busy} onPress={() => void create()} />
                </View>
            }
        >
            <Header title="New project" close />

            <Text variant="caption" tone="secondary" style={styles.label}>
                Platform
            </Text>
            <View style={styles.grid} accessibilityRole="radiogroup">
                {PLATFORMS.map((platform) => {
                    const selected = form.platform === platform.id;
                    return (
                        <Pressable
                            key={platform.id}
                            accessibilityRole="radio"
                            accessibilityState={{ selected }}
                            accessibilityLabel={platform.name}
                            onPress={() => pickPlatform(platform.id)}
                            style={[styles.option, { borderColor: selected ? t.accent : t.line, backgroundColor: selected ? t.surfaceHigh : t.surface }]}
                        >
                            <PlatformChip id={platform.id} />
                            <Text numberOfLines={1} style={styles.optionName}>
                                {platform.name}
                            </Text>
                        </Pressable>
                    );
                })}
            </View>

            <View style={styles.fields}>
                <ProjectForm form={form} onChange={setForm} monitors={monitors} channels={channels} nameError={nameError} />
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    label: { marginTop: space.md, marginBottom: space.sm },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: space.sm },
    option: { width: "48%", minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.sm, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: space.md, paddingVertical: space.sm },
    optionName: { flex: 1 },
    fields: { marginTop: space.xl },
    footer: { gap: space.sm },
    hint: { textAlign: "center" },
});
