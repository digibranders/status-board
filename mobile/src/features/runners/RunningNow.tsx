import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { percentOf, percentText, plural, runDuration, SLOW_FACTOR } from "@/core/runners/format";
import type { CiOverview } from "@/core/runners/types";
import { formatBytes, unixAgo } from "@/core/servers/format";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";
import { Meter } from "./Meter";
import { RunIcon } from "./RunIcon";

/** The job on the runner and the ones waiting for it. */
export function RunningNow({ overview: { running, queue, idleSince } }: { overview: CiOverview }) {
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow(1000);
    const open = (id: number) => router.push({ pathname: "/runners/run/[id]", params: { id: String(id) } });

    // Counted from the start, so it runs on between two answers of the server
    const elapsed = running?.startedAt ? Math.max(0, now / 1000 - running.startedAt) : (running?.elapsedSeconds ?? 0);
    const usual = running?.usualSeconds ?? null;
    const late = usual !== null && elapsed > usual * SLOW_FACTOR;
    const cpu = running ? percentOf(running.cpuMillicores, (running.cpuCount ?? 0) * 1000) : null;

    return (
        <Card style={styles.card}>
            {running ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Open the running job ${running.jobName} of ${running.repo}`} onPress={() => open(running.id)} style={styles.running}>
                    <View style={styles.head}>
                        <RunIcon look="running" size={22} />
                        <View style={styles.grow}>
                            <Text variant="headline" weight="medium" numberOfLines={2}>
                                {running.jobName}
                            </Text>
                            <Text variant="caption" tone="secondary" numberOfLines={1}>
                                {running.repo}
                            </Text>
                        </View>
                    </View>
                    {usual !== null ? <Meter percent={percentOf(elapsed, usual)} color={late ? "warn" : "accent"} /> : null}
                    <Text variant="caption" mono tone={late ? "warn" : "primary"}>
                        {runDuration(elapsed)}
                        {usual === null ? " so far" : ` of about ${runDuration(usual)}`}
                        {late ? ", longer than usual" : ""}
                    </Text>
                    {cpu !== null || running.memBytes !== null ? (
                        <Text variant="caption" mono tone="secondary">
                            {[cpu === null ? "" : `CPU ${percentText(cpu)}`, running.memBytes === null ? "" : `Memory ${formatBytes(running.memBytes)}`].filter(Boolean).join(", ")}
                        </Text>
                    ) : null}
                </Pressable>
            ) : (
                <View>
                    <Text variant="headline" weight="medium">
                        Nothing is running
                    </Text>
                    <Text variant="caption" tone="secondary">
                        {idleSince === null ? "No job has ended on this runner yet." : `Last job ended ${unixAgo(idleSince, now)}.`}
                    </Text>
                </View>
            )}
            {queue.length > 0 ? (
                <View style={[styles.queue, { borderTopColor: t.line }]}>
                    <Text variant="caption" weight="medium" tone="warn">
                        {plural(queue.length, "job waiting", "jobs waiting")}
                    </Text>
                    {queue.map((job) => (
                        <Pressable
                            key={job.id}
                            accessibilityRole="button"
                            accessibilityLabel={`Open the waiting job ${job.jobName} of ${job.repo}`}
                            onPress={() => open(job.id)}
                            style={styles.waiting}
                        >
                            <Text numberOfLines={1}>{job.jobName}</Text>
                            <Text variant="caption" tone="secondary" numberOfLines={2}>
                                {job.repo}, waited {runDuration(job.waitedSeconds)}
                                {job.startsInSeconds === null ? "" : job.startsInSeconds < 60 ? ", starts soon" : `, starts in about ${runDuration(job.startsInSeconds)}`}
                            </Text>
                        </Pressable>
                    ))}
                </View>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.md },
    running: { gap: space.sm },
    head: { flexDirection: "row", gap: space.md, alignItems: "flex-start" },
    grow: { flex: 1, minWidth: 0 },
    queue: { borderTopWidth: StyleSheet.hairlineWidth, paddingTop: space.md, gap: space.xs },
    waiting: { minHeight: 48, justifyContent: "center" },
});
