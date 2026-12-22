import { CheckCircle, CircleIcon } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import type { Issue } from "@/core/errors/types";
import { issueMarks } from "@/core/errors/view";
import { CountBars } from "@/ui/CountBars";
import { timeAgo } from "@/ui/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { levelTone } from "./logic";

function Mark({ label, tone }: { label: string; tone: "up" | "down" | "warn" | "secondary" }) {
    const { t } = useTheme();
    const border = { up: t.up, down: t.down, warn: t.warn, secondary: t.line }[tone];
    return (
        <View style={[styles.mark, { borderColor: border }]}>
            <Text variant="micro" tone={tone} weight="medium">
                {label}
            </Text>
        </View>
    );
}

/** One issue in the list. In select mode it shows a check shape that is filled when the issue is chosen. */
export function IssueRow({
    issue,
    now,
    assignee,
    selecting,
    selected,
    onPress,
    onLongPress,
}: {
    issue: Issue;
    now: number;
    /** Name of who works on it */
    assignee?: string;
    selecting: boolean;
    selected: boolean;
    onPress: () => void;
    /** Without it, long press does nothing and the row has no select hint */
    onLongPress?: () => void;
}) {
    const { t } = useTheme();
    const marks = issueMarks(issue, now);
    const tone = levelTone(issue.level);
    const levelColor = { down: t.down, warn: t.warn, secondary: t.paused }[tone];
    const level = issue.level.charAt(0).toUpperCase() + issue.level.slice(1);
    const high = issue.priority === "high";
    const ready = issue.stage === "pr";
    const flags = [marks.isNew ? "new" : "", marks.regressed ? "regressed" : "", marks.unhandled ? "unhandled" : "", high ? "high priority" : "", issue.escalating ? "escalating" : "", ready ? "fix ready" : "", assignee ? `assigned to ${assignee}` : ""].filter(Boolean).join(", ");
    const label = `${level}, ${issue.type}, ${issue.value}, ${issue.projectName}, ${issue.count} events, ${issue.users} users, last seen ${timeAgo(issue.lastSeen, now)}${flags ? `, ${flags}` : ""}`;
    const Check = selected ? CheckCircle : CircleIcon;

    return (
        <Pressable
            accessibilityRole={selecting ? "checkbox" : "button"}
            accessibilityState={selecting ? { checked: selected } : undefined}
            accessibilityLabel={label}
            accessibilityHint={selecting || !onLongPress ? undefined : "Press and hold to select several"}
            onPress={onPress}
            onLongPress={onLongPress}
            style={[styles.row, { borderBottomColor: t.line, backgroundColor: selected ? t.surfaceHigh : "transparent" }]}
        >
            <View style={[styles.level, { backgroundColor: levelColor }]} />
            {selecting ? <Check size={24} color={selected ? t.accent : t.textTertiary} weight={selected ? "fill" : "regular"} /> : null}
            <View style={styles.body}>
                <View style={styles.top}>
                    <Text variant="caption" tone={tone} weight="medium">
                        {level}
                    </Text>
                    {marks.isNew ? <Mark label="New" tone="secondary" /> : null}
                    {marks.regressed ? <Mark label="Regressed" tone="warn" /> : null}
                    {marks.unhandled ? <Mark label="Unhandled" tone="down" /> : null}
                    <Text variant="caption" tone="tertiary" style={styles.seen}>
                        {timeAgo(issue.lastSeen, now)}
                    </Text>
                </View>
                <Text variant="headline" weight="medium" numberOfLines={1}>
                    {issue.type}
                </Text>
                <Text tone="secondary" numberOfLines={2}>
                    {issue.value}
                </Text>
                {issue.culprit ? (
                    <Text variant="caption" mono tone="tertiary" numberOfLines={1}>
                        {issue.culprit}
                    </Text>
                ) : null}
                {high || issue.escalating || ready || assignee ? (
                    <View style={styles.marks}>
                        {high ? <Mark label="High priority" tone="warn" /> : null}
                        {issue.escalating ? <Mark label="Escalating" tone="down" /> : null}
                        {ready ? <Mark label="Fix ready" tone="up" /> : null}
                        {assignee ? (
                            <Text variant="caption" tone="secondary" numberOfLines={1}>
                                {assignee}
                            </Text>
                        ) : null}
                    </View>
                ) : null}
                <View style={styles.bottom}>
                    <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.project}>
                        {issue.projectName}
                    </Text>
                    <Text variant="caption" mono tone="secondary">
                        {issue.count} {issue.count === 1 ? "event" : "events"}
                    </Text>
                    <Text variant="caption" mono tone="secondary">
                        {issue.users} {issue.users === 1 ? "user" : "users"}
                    </Text>
                    <CountBars values={issue.trend} height={16} barWidth={2} />
                </View>
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, paddingRight: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    level: { alignSelf: "stretch", width: 3, borderTopRightRadius: radius.pill, borderBottomRightRadius: radius.pill },
    body: { flex: 1, gap: 2 },
    top: { flexDirection: "row", alignItems: "center", gap: space.sm },
    marks: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
    seen: { marginLeft: "auto" },
    mark: { borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 1 },
    bottom: { flexDirection: "row", alignItems: "center", gap: space.md, marginTop: space.xs },
    project: { flexShrink: 1, marginRight: "auto" },
});
