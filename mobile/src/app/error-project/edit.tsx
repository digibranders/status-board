import { useLocalSearchParams, useRouter } from "expo-router";
import { Bug } from "phosphor-react-native";
import { useEffect, useMemo, useState } from "react";
import { Alert, Modal, Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { createUploadToken, deleteProject, getProject, resetProjectKey, saveProject } from "@/core/errors/api";
import { PLATFORMS, platformOf } from "@/core/errors/shared";
import type { ErrorProject } from "@/core/errors/types";
import { CodeBlock } from "@/features/errors/CodeBlock";
import { ProjectForm } from "@/features/errors/ProjectForm";
import { Section } from "@/features/errors/Section";
import {
    formFromProject,
    monitorChoices,
    nameProblem,
    projectLinks,
    toProjectInput,
    type ProjectForm as Form,
} from "@/features/errors/projectLogic";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { OptionSheet } from "@/ui/OptionSheet";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/**
 * The settings of one project, as a modal. The upload token is held in state only while its sheet is open, so it is
 * shown once and gone when the sheet closes.
 */
export default function ProjectSettingsScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const session = useApp((s) => s.session);
    const channels = useApp((s) => s.channels);
    const monitorState = useApp((s) => s.monitorState);
    const monitors = useMemo(() => monitorChoices(monitorState.monitors), [monitorState]);
    const { id } = useLocalSearchParams<{ id: string }>();
    const projectId = Number(id);
    const validId = Number.isInteger(projectId) && projectId > 0;

    const [project, setProject] = useState<ErrorProject | null>(null);
    // The form is copied from the project once, so a later reload does not overwrite what the user is editing
    const [form, setForm] = useState<Form | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [attempted, setAttempted] = useState(false);
    const [actionError, setActionError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);
    const [platformSheet, setPlatformSheet] = useState(false);
    const [token, setToken] = useState<string | null>(null);

    useEffect(() => {
        if (!validId) {
            return undefined;
        }
        let active = true;
        async function fetchInitial() {
            try {
                const loaded: ErrorProject | undefined = await getProject(request, projectId);
                if (!active) {
                    return;
                }
                if (!loaded) {
                    setLoadError("Project not found");
                    return;
                }
                setProject(loaded);
                setForm(formFromProject(loaded));
            } catch (e) {
                if (active) {
                    setLoadError(messageOf(e));
                }
            }
        }
        void fetchInitial();
        return () => {
            active = false;
        };
    }, [request, projectId, validId]);

    // Only the project's own fields are refreshed, for example the DSN after a reset or the token flag after a new token
    async function reloadProject(): Promise<void> {
        const loaded: ErrorProject | undefined = await getProject(request, projectId);
        if (loaded) {
            setProject(loaded);
        }
    }

    async function run(action: () => Promise<void>) {
        setBusy(true);
        setActionError(null);
        try {
            await action();
        } catch (e) {
            setActionError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    async function save() {
        if (!project || !form) {
            return;
        }
        setAttempted(true);
        if (nameProblem(form.name) !== null) {
            return;
        }
        await run(async () => {
            await saveProject(request, project.id, toProjectInput(form));
            router.back();
        });
    }

    function confirmReset() {
        if (!project) {
            return;
        }
        Alert.alert("Reset the DSN key?", "The current DSN stops working at once. Update every app that sends errors to this project.", [
            { text: "Cancel", style: "cancel" },
            { text: "Reset", style: "destructive", onPress: () => void run(async () => { await resetProjectKey(request, project.id); await reloadProject(); }) },
        ]);
    }

    function makeToken() {
        if (!project) {
            return;
        }
        const create = () =>
            void run(async () => {
                const value = await createUploadToken(request, project.id);
                setToken(value);
                setProject((current) => (current ? { ...current, hasToken: true } : current));
            });
        if (project.hasToken) {
            Alert.alert("Replace the upload token?", "The current token stops working at once.", [
                { text: "Cancel", style: "cancel" },
                { text: "Replace", style: "destructive", onPress: create },
            ]);
        } else {
            create();
        }
    }

    function confirmDelete() {
        if (!project) {
            return;
        }
        Alert.alert("Delete this project?", "Its issues, events and source maps are deleted. This cannot be undone.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () =>
                    void run(async () => {
                        await deleteProject(request, project.id);
                        // Back to the project list. If the list is not in this stack, this screen is replaced by it.
                        router.dismissTo("/error-project");
                    }),
            },
        ]);
    }

    if (!project || !form) {
        return (
            <Screen>
                <Header title="Project settings" close />
                {validId && !loadError ? (
                    <Skeleton height={160} />
                ) : (
                    <EmptyState icon={Bug} title="Could not load the project" description={validId ? (loadError ?? "") : "Project not found"}>
                        <Button label="Back" variant="secondary" onPress={() => router.back()} />
                    </EmptyState>
                )}
            </Screen>
        );
    }

    const links = session ? projectLinks(session.serverUrl, project) : null;
    const platformName = platformOf(project.platform).name;

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={<Button label="Save" loading={busy} onPress={() => void save()} />}
        >
            <Header title="Project settings" close />

            {actionError ? (
                <Text tone="down" variant="caption">
                    {actionError}
                </Text>
            ) : null}

            <Section title="General and alerts">
                <Text variant="caption" tone="secondary">
                    Platform
                </Text>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Platform: ${platformName}`}
                    onPress={() => setPlatformSheet(true)}
                    style={[styles.select, { borderColor: t.line, backgroundColor: t.surface }]}
                >
                    <Text style={styles.selectText}>{platformName}</Text>
                </Pressable>
                <ProjectForm form={form} onChange={setForm} monitors={monitors} channels={channels} nameError={attempted ? nameProblem(form.name) : null} />
                <Text variant="caption" tone="tertiary">
                    The slug is {project.slug} and does not change when the name does.
                </Text>
            </Section>

            <Section title="Client key (DSN)">
                <Text tone="secondary">Apps send errors to this address. Reset it only when the key has leaked, because the old one stops working at once.</Text>
                {links ? <CodeBlock title="DSN" code={links.dsn} /> : <Text tone="down">The server address on this phone is not valid. Sign in again.</Text>}
                <Button label="Reset DSN key" variant="secondary" disabled={busy} onPress={confirmReset} />
            </Section>

            <Section title="Source map upload">
                <Text tone="secondary">The build tools use an upload token to send source maps. It is shown once, when you create it.</Text>
                <Button label={project.hasToken ? "Replace upload token" : "Create upload token"} variant="secondary" disabled={busy} onPress={makeToken} />
            </Section>

            <Section title="Delete project">
                <Text tone="secondary">The project with its issues, events and source maps is deleted.</Text>
                <Button label="Delete project" variant="danger" disabled={busy} onPress={confirmDelete} />
            </Section>

            <OptionSheet<string>
                visible={platformSheet}
                title="Platform"
                options={PLATFORMS.map((platform) => ({ value: platform.id, label: platform.name }))}
                value={form.platform}
                onSelect={(platform) => setForm({ ...form, platform })}
                onClose={() => setPlatformSheet(false)}
            />

            <TokenSheet token={token} onClose={() => setToken(null)} />
        </Screen>
    );
}

/** Shows a new upload token once. Closing it clears the token from state. */
function TokenSheet({ token, onClose }: { token: string | null; onClose: () => void }) {
    const { t } = useTheme();
    return (
        <Modal visible={token !== null} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
            <View style={styles.backdrop}>
                <View style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: t.bg }]} />
                <Card style={styles.dialog}>
                    <Text variant="title" weight="medium">
                        Upload token
                    </Text>
                    <Text tone="secondary">Copy it now. It is shown once and cannot be seen again. If it is lost, create a new one.</Text>
                    {token ? <CodeBlock title="Upload token" code={token} /> : null}
                    <Button label="Done" onPress={onClose} />
                </Card>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    select: { minHeight: 48, justifyContent: "center", borderWidth: 1, borderRadius: radius.control, paddingHorizontal: space.md },
    selectText: { flex: 1 },
    backdrop: { flex: 1, justifyContent: "center", padding: space.lg },
    scrim: { opacity: 0.9 },
    dialog: { gap: space.md },
});
