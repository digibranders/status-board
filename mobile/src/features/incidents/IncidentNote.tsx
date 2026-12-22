import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { addIncidentNote } from "@/core/incidents";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { space } from "@/ui/tokens";

const NOTE_MAX = 10000;

/** A box to write down what was found, during the incident or after it. */
export function IncidentNote({ incidentId, onSaved }: { incidentId: number; onSaved: () => void }) {
    const request = useApp((s) => s.request);
    const [kind, setKind] = useState<"comment" | "postmortem">("comment");
    const [text, setText] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function save() {
        setSaving(true);
        setError(null);
        try {
            await addIncidentNote(request, incidentId, kind, text.trim());
            setText("");
            onSaved();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setSaving(false);
        }
    }

    return (
        <View style={styles.wrap}>
            <SegmentedControl
                label="Kind of note"
                options={[
                    { value: "comment", label: "Note" },
                    { value: "postmortem", label: "Post-mortem" },
                ]}
                value={kind}
                onChange={setKind}
            />
            <Field
                label={kind === "postmortem" ? "Post-mortem" : "Add a note"}
                value={text}
                onChangeText={setText}
                multiline
                maxLength={NOTE_MAX}
                error={error}
                textAlignVertical="top"
                style={styles.input}
            />
            <Button variant="secondary" label="Save" loading={saving} disabled={text.trim() === ""} onPress={() => void save()} />
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { gap: space.md, marginTop: space.md },
    input: { minHeight: 88, paddingTop: space.md },
});
