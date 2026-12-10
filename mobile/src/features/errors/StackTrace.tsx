import { CaretDown, CaretUp } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import type { Frame } from "@/core/errors/types";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { firstOwnKey, foldFrames, sourceLines, valueText } from "./logic";

function FrameView({ frame, open, onToggle }: { frame: Frame; open: boolean; onToggle: () => void }) {
    const { t } = useTheme();
    const lines = sourceLines(frame);
    const vars = Object.entries(frame.vars ?? {});
    const where = `${frame.filename || frame.module || frame.abs_path || "?"}${frame.lineno ? `:${frame.lineno}` : ""}`;
    const Caret = open ? CaretUp : CaretDown;
    return (
        <View style={[styles.frame, { borderColor: t.line }]}>
            <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: open }}
                accessibilityLabel={`${where}${frame.function ? ` in ${frame.function}` : ""}${frame.in_app === false ? ", library code" : ", your code"}`}
                onPress={onToggle}
                style={styles.head}
            >
                <View style={styles.where}>
                    <Text variant="caption" mono weight="medium" tone={frame.in_app === false ? "secondary" : "primary"} numberOfLines={2}>
                        {where}
                    </Text>
                    {frame.function ? (
                        <Text variant="caption" mono tone="tertiary" numberOfLines={1}>
                            in {frame.function}
                        </Text>
                    ) : null}
                </View>
                {frame.in_app === false ? null : (
                    <Text variant="micro" tone="accent" weight="medium">
                        In app
                    </Text>
                )}
                <Caret size={16} color={t.textSecondary} />
            </Pressable>
            {open ? (
                <View style={styles.detail}>
                    {lines.length > 0 ? (
                        <ScrollView horizontal showsHorizontalScrollIndicator={false} accessibilityLabel="Source code">
                            <View>
                                {lines.map((line) => (
                                    <View key={line.number} style={[styles.line, line.hit ? { backgroundColor: t.downTint } : null]}>
                                        <Text variant="caption" mono tone={line.hit ? "down" : "tertiary"} weight={line.hit ? "medium" : "regular"} style={styles.marker}>
                                            {line.hit ? ">" : " "}
                                        </Text>
                                        <Text variant="caption" mono tone="tertiary" style={styles.number}>
                                            {line.number}
                                        </Text>
                                        <Text
                                            variant="caption"
                                            mono
                                            selectable
                                            weight={line.hit ? "medium" : "regular"}
                                            accessibilityLabel={line.hit ? `Failing line ${line.number}: ${line.text}` : undefined}
                                        >
                                            {line.text}
                                        </Text>
                                    </View>
                                ))}
                            </View>
                        </ScrollView>
                    ) : vars.length === 0 ? (
                        <Text variant="caption" tone="tertiary">
                            No source for this line. Upload source maps to see it.
                        </Text>
                    ) : null}
                    {vars.length > 0 ? (
                        <View style={styles.vars}>
                            <Text variant="caption" tone="secondary" weight="medium">
                                Local variables
                            </Text>
                            {vars.map(([name, value]) => (
                                <View key={name} style={styles.variable}>
                                    <Text variant="caption" mono tone="secondary">
                                        {name}
                                    </Text>
                                    <Text variant="caption" mono selectable>
                                        {valueText(value)}
                                    </Text>
                                </View>
                            ))}
                        </View>
                    ) : null}
                </View>
            ) : null}
        </View>
    );
}

/** Frames newest call first. The first of the app's own frames starts open and runs of library frames are folded. */
export function StackTrace({ frames }: { frames: Frame[] }) {
    const { t } = useTheme();
    const [open, setOpen] = useState<Record<number, boolean>>({});
    const [shown, setShown] = useState<Record<number, boolean>>({});
    const firstOwn = firstOwnKey(frames);
    return (
        <View style={styles.stack}>
            {foldFrames(frames).map((group) =>
                group.library && !shown[group.key] ? (
                    <Pressable
                        key={group.key}
                        accessibilityRole="button"
                        accessibilityLabel={`Show library frames: ${group.frames.length}`}
                        onPress={() => setShown((current) => ({ ...current, [group.key]: true }))}
                        style={[styles.fold, { borderColor: t.line }]}
                    >
                        <Text variant="caption" tone="accent">
                            Show library frames: {group.frames.length}
                        </Text>
                    </Pressable>
                ) : (
                    group.frames.map(({ key, frame }) => (
                        <FrameView key={key} frame={frame} open={open[key] ?? key === firstOwn} onToggle={() => setOpen((current) => ({ ...current, [key]: !(current[key] ?? key === firstOwn) }))} />
                    ))
                )
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    stack: { gap: space.sm },
    frame: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, overflow: "hidden" },
    head: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: space.sm, paddingHorizontal: space.md, paddingVertical: space.sm },
    where: { flex: 1, gap: 2 },
    detail: { gap: space.md, paddingBottom: space.md },
    line: { flexDirection: "row", alignItems: "center", gap: space.sm, paddingRight: space.md },
    marker: { width: 16, textAlign: "center" },
    number: { width: 36, textAlign: "right" },
    vars: { gap: space.xs, paddingHorizontal: space.md },
    variable: { gap: 2 },
    fold: { minHeight: 44, alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, borderStyle: "dashed" },
});
