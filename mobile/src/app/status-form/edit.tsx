import { useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import type { StatusPageSummary } from "@/core/api/connection";
import type { Requester } from "@/core/api/socketClient";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { loadPageConfig, saveStatusPageEdits } from "@/core/pages/api";
import { PAGE_THEMES, selectedIds } from "@/core/pages/edit";
import { createPublicPageClient } from "@/core/pages/publicClient";
import type { PageTheme } from "@/core/pages/types";
import { MonitorPicker } from "@/features/pages/MonitorPicker";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

interface Initial {
    title: string;
    theme: PageTheme;
    selected: number[];
}

// A monitor added to the page on the web between opening and saving is removed, because only the picked monitors are kept.
export default function EditStatusPageScreen() {
    const { slug } = useLocalSearchParams<{ slug: string }>();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    const token = useApp((s) => s.session?.token);
    const upsertStatusPage = useApp((s) => s.upsertStatusPage);
    const client = useMemo(() => createPublicPageClient(serverUrl, fetch, token), [serverUrl, token]);

    const [initial, setInitial] = useState<Initial | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);

    useEffect(() => {
        let cancelled = false;
        Promise.all([loadPageConfig(request, slug), client.getPage(slug)])
            .then(([config, page]) => {
                if (!cancelled) {
                    const theme = PAGE_THEMES.find((option) => option.value === config.theme)?.value ?? "auto";
                    setInitial({ title: config.title, theme, selected: selectedIds(page.publicGroupList) });
                }
            })
            .catch((e: unknown) => {
                if (!cancelled) {
                    setLoadError(messageOf(e));
                }
            });
        return () => {
            cancelled = true;
        };
    }, [request, client, slug, attempt]);

    const retry = useCallback(() => {
        setLoadError(null);
        setAttempt((n) => n + 1);
    }, []);

    if (!initial) {
        return (
            <Screen edges={["top", "bottom"]}>
                <Header title="Edit page" close />
                <View style={styles.form}>
                    {loadError ? (
                        <>
                            <Text tone="down">{loadError}</Text>
                            <Button variant="secondary" label="Try again" onPress={retry} />
                        </>
                    ) : (
                        <>
                            <Skeleton height={48} />
                            <Skeleton height={48} />
                            <Skeleton height={160} />
                        </>
                    )}
                </View>
            </Screen>
        );
    }

    return <EditForm slug={slug} initial={initial} client={client} request={request} onSaved={upsertStatusPage} onDone={() => router.back()} />;
}

function EditForm({
    slug,
    initial,
    client,
    request,
    onSaved,
    onDone,
}: {
    slug: string;
    initial: Initial;
    client: ReturnType<typeof createPublicPageClient>;
    request: Requester;
    onSaved: (page: StatusPageSummary) => void;
    onDone: () => void;
}) {
    const [title, setTitle] = useState(initial.title);
    const [theme, setTheme] = useState<PageTheme>(initial.theme);
    const [selected, setSelected] = useState<number[]>(initial.selected);
    const [titleError, setTitleError] = useState<string | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function save() {
        setError(null);
        if (title.trim() === "") {
            setTitleError("Enter a title");
            return;
        }
        setTitleError(null);
        setBusy(true);
        try {
            const page = await client.getPage(slug);
            onSaved(await saveStatusPageEdits(request, slug, page.publicGroupList, { title, theme, selected }));
            onDone();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={
                <>
                    {error ? (
                        <Text variant="caption" tone="down" style={styles.error}>
                            {error}
                        </Text>
                    ) : null}
                    <Button label="Save changes" onPress={() => void save()} loading={busy} />
                </>
            }
        >
            <Header title="Edit page" close />
            <View style={styles.form}>
                <Field label="Title" value={title} onChangeText={setTitle} error={titleError} />
                <Text variant="caption" tone="tertiary">
                    The address cannot be changed here
                </Text>
                <View style={styles.group}>
                    <Text variant="caption" tone="secondary">
                        Theme
                    </Text>
                    <SegmentedControl label="Theme" options={PAGE_THEMES} value={theme} onChange={setTheme} />
                </View>
                <View style={styles.group}>
                    <Text variant="caption" tone="secondary">
                        Monitors to show
                    </Text>
                    <MonitorPicker selected={selected} onChange={setSelected} />
                </View>
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    form: { gap: space.lg, paddingTop: space.md },
    group: { gap: space.xs + 2 },
    error: { marginBottom: space.sm },
});
