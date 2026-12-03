import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { editPageUpdate, postPageUpdate } from "@/core/pages/api";
import { UPDATE_STYLES, validateUpdate } from "@/core/pages/edit";
import type { UpdateStyle } from "@/core/pages/types";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export default function StatusUpdateScreen() {
    const params = useLocalSearchParams<{ slug: string; id?: string; title?: string; content?: string; style?: string }>();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const editing = params.id !== undefined && params.id !== "";

    const [title, setTitle] = useState(params.title ?? "");
    const [content, setContent] = useState(params.content ?? "");
    const [style, setStyle] = useState<UpdateStyle>(UPDATE_STYLES.find((option) => option.value === params.style)?.value ?? "info");
    const [errors, setErrors] = useState<{ title?: string; content?: string }>({});
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function submit() {
        const problems = validateUpdate({ title: title.trim(), content: content.trim() });
        setErrors(problems);
        setError(null);
        if (problems.title || problems.content) {
            return;
        }
        setBusy(true);
        try {
            const input = { title, content, style };
            if (editing) {
                await editPageUpdate(request, params.slug, Number(params.id), input);
            } else {
                await postPageUpdate(request, params.slug, input);
            }
            router.back();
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
                    <Button label={editing ? "Save update" : "Post update"} onPress={() => void submit()} loading={busy} />
                </>
            }
        >
            <Header title={editing ? "Edit update" : "Post an update"} close />
            <View style={styles.form}>
                <Field label="Title" value={title} onChangeText={setTitle} placeholder="Payments are delayed" error={errors.title} />
                <Field label="Message" value={content} onChangeText={setContent} multiline numberOfLines={5} textAlignVertical="top" style={styles.message} error={errors.content} />
                <View style={styles.group}>
                    <Text variant="caption" tone="secondary">
                        Style
                    </Text>
                    <SegmentedControl label="Style" options={UPDATE_STYLES} value={style} onChange={setStyle} />
                </View>
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    form: { gap: space.lg, paddingTop: space.md },
    group: { gap: space.xs + 2 },
    message: { minHeight: 120, paddingTop: space.md },
    error: { marginBottom: space.sm },
});
