import { useCallback, useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { deleteView, listViews, saveView } from "@/core/errors/api";
import type { SavedView } from "@/core/errors/types";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { FilterChip } from "@/ui/FilterChip";
import { OptionSheet } from "@/ui/OptionSheet";
import { space } from "@/ui/tokens";
import { filterOfView, sameFilter, viewQuery, type ListFilterState } from "./logic";

const SAVE = "save";

/** Filters kept under a name, shared with the web app. */
export function useSavedViews(filter: ListFilterState, onOpen: (filter: ListFilterState) => void) {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [views, setViews] = useState<SavedView[]>([]);
    const [choosing, setChoosing] = useState(false);
    const [naming, setNaming] = useState(false);
    const [name, setName] = useState("");
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const current = views.find((view) => sameFilter(filterOfView(view.query), filter));

    const load = useCallback(
        () =>
            listViews(request)
                .then(setViews)
                .catch(() => undefined),
        [request]
    );
    useEffect(() => {
        if (live) {
            void load();
        }
    }, [live, load]);

    async function save() {
        setSaving(true);
        setError(null);
        try {
            await saveView(request, name.trim(), viewQuery(filter));
            setNaming(false);
            setName("");
            await load();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setSaving(false);
        }
    }

    function confirmDelete(view: SavedView) {
        Alert.alert(`Delete the view "${view.name}"?`, "The errors stay.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () =>
                    void deleteView(request, view.id)
                        .then(load)
                        .catch((e: unknown) => Alert.alert("The view was not deleted", messageOf(e))),
            },
        ]);
    }

    function choose(value: string) {
        if (value === SAVE) {
            setNaming(true);
        } else {
            const view = views.find(({ id }) => String(id) === value);
            if (view) {
                onOpen(filterOfView(view.query));
            }
        }
    }

    return {
        chip: (
            <>
                <FilterChip group="Saved views" label={current?.name ?? "Saved views"} active={current !== undefined} onPress={() => setChoosing(true)} />
                {current ? <FilterChip label="Delete view" active={false} onPress={() => confirmDelete(current)} /> : null}
            </>
        ),
        form: naming ? (
            <View style={styles.form}>
                <Field
                    label="View name"
                    help="Keeps the filters you see now. Only you see your views. A name you already used is replaced."
                    value={name}
                    onChangeText={setName}
                    maxLength={60}
                    error={error}
                    autoFocus
                />
                <View style={styles.buttons}>
                    <Button variant="secondary" label="Cancel" disabled={saving} onPress={() => setNaming(false)} style={styles.button} />
                    <Button label="Save" loading={saving} disabled={name.trim() === ""} onPress={() => void save()} style={styles.button} />
                </View>
            </View>
        ) : null,
        sheet: (
            <OptionSheet
                visible={choosing}
                title="Saved views"
                options={[
                    ...views.map((view) => ({ value: String(view.id), label: view.name })),
                    { value: SAVE, label: "Save these filters" },
                ]}
                value={current ? String(current.id) : ""}
                onSelect={choose}
                onClose={() => setChoosing(false)}
            />
        ),
    };
}

const styles = StyleSheet.create({
    form: { gap: space.md },
    buttons: { flexDirection: "row", gap: space.sm },
    button: { flex: 1 },
});
