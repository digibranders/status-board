import { useRouter } from "expo-router";
import { useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { createStatusPage } from "@/core/pages/api";
import { PAGE_THEMES, normalizeSlug, slugFromTitle, validateNewPage } from "@/core/pages/edit";
import type { PageTheme } from "@/core/pages/types";
import { MonitorPicker } from "@/features/pages/MonitorPicker";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export default function NewStatusPageScreen() {
    const router = useRouter();
    const request = useApp((s) => s.request);
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    const upsertStatusPage = useApp((s) => s.upsertStatusPage);

    const [title, setTitle] = useState("");
    const [slugInput, setSlugInput] = useState("");
    const [slugTouched, setSlugTouched] = useState(false);
    const [theme, setTheme] = useState<PageTheme>("auto");
    const [monitorIds, setMonitorIds] = useState<number[]>([]);
    const [errors, setErrors] = useState<{ title?: string; slug?: string }>({});
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    // The address follows the title until the user types their own
    const slug = slugTouched ? slugInput : slugFromTitle(title);

    async function submit() {
        const address = normalizeSlug(slug);
        const problems = validateNewPage({ title, slug: address });
        setErrors(problems);
        setError(null);
        if (problems.title || problems.slug) {
            return;
        }
        setBusy(true);
        try {
            const result = await createStatusPage(request, { title, slug: address, theme, monitorIds });
            upsertStatusPage(result.page);
            if (result.warning) {
                Alert.alert("Page created", result.warning);
            }
            router.replace({ pathname: "/status-page/[slug]", params: { slug: address } });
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
                    <Button label="Create page" onPress={() => void submit()} loading={busy} />
                </>
            }
        >
            <Header title="New status page" close />
            <View style={styles.form}>
                <Field label="Title" value={title} onChangeText={setTitle} placeholder="Payments status" error={errors.title} />
                <Field
                    label="Address"
                    value={slug}
                    onChangeText={(value) => {
                        setSlugTouched(true);
                        setSlugInput(value);
                    }}
                    autoCapitalize="none"
                    autoCorrect={false}
                    mono
                    help={`${serverUrl}/status/${normalizeSlug(slug)}`}
                    error={errors.slug}
                />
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
                    <MonitorPicker selected={monitorIds} onChange={setMonitorIds} />
                    <Text variant="caption" tone="tertiary">
                        Nothing is public until you pick monitors.
                    </Text>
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
