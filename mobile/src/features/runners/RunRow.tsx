import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { eventLabel, LOOKS, lookOf, plural, runDuration, slowRatio, type RunLook } from "@/core/runners/format";
import type { CiRun, WorkflowRun } from "@/core/runners/types";
import { Card } from "@/ui/Card";
import { formatClock } from "@/ui/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { RunIcon } from "./RunIcon";

/** When a run belongs in a list ordered by time, in unix seconds. */
export function runTime(run: { startedAt: number | null; queuedAt: number | null; completedAt: number | null }): number | null {
    return run.startedAt ?? run.queuedAt ?? run.completedAt;
}

function Row({
    id,
    look,
    title,
    lines,
    flags,
    duration,
    time,
}: {
    id: number;
    look: RunLook;
    title: string;
    lines: string[];
    flags: string[];
    duration: string;
    time: number | null;
}) {
    const router = useRouter();
    const clock = time === null ? "" : formatClock(time * 1000);
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={[title, LOOKS[look].label, ...lines, duration === "-" ? "" : duration, clock, ...flags].filter(Boolean).join(", ")}
            onPress={() => router.push({ pathname: "/runners/run/[id]", params: { id: String(id) } })}
            style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
        >
            <View style={styles.icon}>
                <RunIcon look={look} />
            </View>
            <View style={styles.main}>
                <Text weight="medium" numberOfLines={2}>
                    {title}
                </Text>
                {lines.filter(Boolean).map((line) => (
                    <Text key={line} variant="caption" tone="secondary" numberOfLines={1}>
                        {line}
                    </Text>
                ))}
                {flags.length > 0 ? (
                    <Text variant="caption" weight="medium" tone="warn">
                        {flags.join(", ")}
                    </Text>
                ) : null}
            </View>
            <View style={styles.side}>
                <Text variant="caption" mono weight="medium">
                    {duration === "-" ? LOOKS[look].label : duration}
                </Text>
                <Text variant="micro" mono tone="tertiary">
                    {clock}
                </Text>
            </View>
        </Pressable>
    );
}

/** One run as GitHub lists it. It opens on the job the server picked. */
export function WorkflowRunRow({ run }: { run: WorkflowRun }) {
    const event = eventLabel(run.event);
    return (
        <Row
            id={run.id}
            look={lookOf(run)}
            title={run.title || run.workflowName || run.repo}
            lines={[
                run.repo,
                [run.title ? run.workflowName : "", run.number ? `#${run.number}` : ""].filter(Boolean).join(" "),
                [event && run.actor ? `${event} by ${run.actor}` : event, run.jobCount > 1 ? plural(run.jobCount, "job", "jobs") : ""].filter(Boolean).join(", "),
            ]}
            flags={run.heavy ? ["High memory"] : []}
            duration={runDuration(run.durationSeconds)}
            time={runTime(run)}
        />
    );
}

export function JobRunRow({ run }: { run: CiRun }) {
    const ratio = slowRatio(run);
    return (
        <Row
            id={run.id}
            look={lookOf(run)}
            title={run.jobName}
            lines={[run.repo, [run.workflowName, run.branch].filter(Boolean).join(", ")]}
            flags={[ratio ? `${ratio} usual` : "", run.heavy ? "High memory" : "", run.waited ? `Waited ${runDuration(run.waitSeconds)}` : ""].filter(Boolean)}
            duration={runDuration(run.durationSeconds)}
            time={runTime(run)}
        />
    );
}

/** Rows in one card with a line between them. */
export function RowGroup({ children }: { children: React.ReactNode[] }) {
    const { t } = useTheme();
    return (
        <Card style={styles.group}>
            {children.map((child, index) => (
                <View key={index} style={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line } : null}>
                    {child}
                </View>
            ))}
        </Card>
    );
}

const styles = StyleSheet.create({
    group: { paddingVertical: 0 },
    row: { flexDirection: "row", gap: space.md, paddingVertical: space.md, minHeight: 56 },
    pressed: { opacity: 0.6 },
    icon: { paddingTop: 1 },
    main: { flex: 1, minWidth: 0, gap: 2 },
    side: { alignItems: "flex-end", gap: 2, paddingTop: 2 },
});
