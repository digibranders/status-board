import { useLocalSearchParams, useRouter } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { postFollowUp } from "@/core/pages/api";
import { UPDATE_STATES } from "@/core/pages/overview";
import type { UpdateState } from "@/core/pages/types";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { FilterChip } from "@/ui/FilterChip";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

const templateOf = (state: UpdateState): string => UPDATE_STATES.find(({ value }) => value === state)?.template ?? "";

export default function FollowUpScreen() {
    const params = useLocalSearchParams<{ slug: string; id: string; title?: string; state?: string }>();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const first = UPDATE_STATES.find(({ value }) => value === params.state)?.value ?? "investigating";
    const [state, setState] = useState<UpdateState>(first);
    const [body, setBody] = useState(templateOf(first));
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    function choose(next: UpdateState) {
        // Only swap the suggested text, never what the user wrote
        if (body.trim() === "" || body === templateOf(state)) {
            setBody(templateOf(next));
        }
        setState(next);
    }

    async function submit() {
        setBusy(true);
        setError(null);
        try {
            await postFollowUp(request, params.slug, Number(params.id), { state, body });
            router.back();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen scroll edges={["top", "bottom"]} footer={<Button label="Post update" onPress={() => void submit()} loading={busy} disabled={body.trim() === ""} />}>
            <Header title="Add follow-up" close />
            <View style={styles.form}>
                {params.title ? <Text tone="secondary">{params.title}</Text> : null}
                <View style={styles.states}>
                    {UPDATE_STATES.map(({ value, label }) => (
                        <FilterChip key={value} label={label} active={state === value} onPress={() => choose(value)} />
                    ))}
                </View>
                <Field label="Message" value={body} onChangeText={setBody} multiline numberOfLines={5} textAlignVertical="top" style={styles.message} error={error} />
                {state === "resolved" ? (
                    <Text variant="caption" tone="secondary">
                        This also closes the update and moves it to past updates.
                    </Text>
                ) : null}
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    form: { gap: space.md, paddingTop: space.md },
    states: { flexDirection: "row", flexWrap: "wrap", columnGap: space.sm },
    message: { minHeight: 120, paddingTop: space.md },
});
