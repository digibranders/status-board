import { useState } from "react";
import { Linking, Pressable, StyleSheet, View } from "react-native";
import type { Activity, Breadcrumb, TagSummary } from "@/core/errors/types";
import { timeAgo } from "@/ui/format";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { activityLabel, crumbView, NOTE_MAX, noteProblem, tagShare, type Pair } from "./logic";

/** Names above values. Values are selectable so they can be copied. */
export function Pairs({ pairs, mono = false }: { pairs: Pair[]; mono?: boolean }) {
    return (
        <View style={styles.pairs}>
            {pairs.map((pair) => (
                <View key={pair.name} style={styles.pair}>
                    <Text variant="caption" tone="tertiary">
                        {pair.name}
                    </Text>
                    <Text variant={mono ? "caption" : "body"} mono={mono} selectable>
                        {pair.value}
                    </Text>
                </View>
            ))}
        </View>
    );
}

export function Breadcrumbs({ crumbs }: { crumbs: Breadcrumb[] }) {
    const { t } = useTheme();
    return (
        <View style={styles.crumbs}>
            {crumbs.map((crumb, index) => {
                const view = crumbView(crumb);
                return (
                    <View key={index} style={[styles.crumb, { borderLeftColor: { down: t.down, warn: t.warn, secondary: t.line }[view.tone] }]}>
                        <View style={styles.crumbTop}>
                            <Text variant="caption" weight="medium" tone={view.tone}>
                                {view.category}
                            </Text>
                            <Text variant="caption" mono tone="tertiary">
                                {view.time}
                            </Text>
                        </View>
                        {view.text ? (
                            <Text variant="caption" mono selectable>
                                {view.text}
                            </Text>
                        ) : null}
                    </View>
                );
            })}
        </View>
    );
}

/** The values a tag took among the newest events, as a share. The bar repeats the percentage that is written. */
export function TagBars({ tags }: { tags: TagSummary[] }) {
    const { t } = useTheme();
    return (
        <View style={styles.tags}>
            {tags.map((tag) => (
                <View key={tag.key} style={styles.tag}>
                    <Text variant="caption" weight="medium" tone="secondary">
                        {tag.key}
                    </Text>
                    {tag.values.map((entry) => {
                        const share = tagShare(entry.count, tag.total);
                        return (
                            <View key={entry.value} style={styles.share}>
                                <View style={styles.shareText}>
                                    <Text variant="caption" numberOfLines={1} style={styles.shareValue}>
                                        {entry.value}
                                    </Text>
                                    <Text variant="caption" mono tone="secondary">
                                        {share}%
                                    </Text>
                                </View>
                                <View accessibilityElementsHidden importantForAccessibility="no" style={[styles.bar, { width: `${share}%`, backgroundColor: t.accent }]} />
                            </View>
                        );
                    })}
                </View>
            ))}
            <Text variant="caption" tone="tertiary">
                Share among the newest 20 events.
            </Text>
        </View>
    );
}

/** The history of the issue and, with `onAdd`, a box to add a note. `onAdd` rejects with a message to show under the box. */
export function ActivityLog({ activity, now, onAdd }: { activity: Activity[]; now: number; onAdd?: (text: string) => Promise<void> }) {
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    async function submit() {
        const problem = noteProblem(note);
        if (problem) {
            setError(problem);
            return;
        }
        setBusy(true);
        try {
            await onAdd?.(note.trim());
            setNote("");
            setError(null);
        } catch (e) {
            setError(e instanceof Error ? e.message : "The note was not saved");
        } finally {
            setBusy(false);
        }
    }

    return (
        <View style={styles.activity}>
            {onAdd ? (
                <>
                    <Field
                        label="Add a note"
                        value={note}
                        onChangeText={setNote}
                        multiline
                        maxLength={NOTE_MAX}
                        error={error}
                        help={`${note.length} of ${NOTE_MAX}`}
                        style={styles.note}
                        textAlignVertical="top"
                    />
                    <Button label="Add note" variant="secondary" loading={busy} disabled={note.trim() === ""} onPress={() => void submit()} />
                </>
            ) : null}
            {activity.map((entry) => {
                const showNote = Boolean(entry.note) && (entry.kind === "note" || entry.kind === "autofix_pr" || entry.kind === "autofix_none" || entry.kind === "autofix_failed");
                const isUrl = entry.kind === "autofix_pr" && /^https?:\/\//i.test(entry.note.trim());
                return (
                    <View key={entry.id} style={styles.entry}>
                        <View style={styles.crumbTop}>
                            <Text variant="caption" weight="medium">
                                {activityLabel(entry.kind)}
                            </Text>
                            <Text variant="caption" tone="tertiary">
                                {timeAgo(entry.time, now)}
                            </Text>
                        </View>
                        {showNote ? (
                            isUrl ? (
                                <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(entry.note.trim()).catch(() => undefined)}>
                                    <Text tone="accent" selectable>
                                        {entry.note.trim()}
                                    </Text>
                                </Pressable>
                            ) : (
                                <Text selectable>{entry.note}</Text>
                            )
                        ) : null}
                    </View>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    pairs: { gap: space.md },
    pair: { gap: 2 },
    crumbs: { gap: space.sm },
    crumb: { gap: 2, borderLeftWidth: 3, paddingLeft: space.md },
    crumbTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    tags: { gap: space.md },
    tag: { gap: space.sm },
    share: { gap: 2 },
    shareText: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.md },
    shareValue: { flex: 1 },
    bar: { height: 3, borderRadius: radius.pill, minWidth: 2 },
    activity: { gap: space.md },
    note: { minHeight: 88, paddingTop: space.md },
    entry: { gap: 2 },
});
