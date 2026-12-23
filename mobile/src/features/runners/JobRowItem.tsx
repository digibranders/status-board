import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { percentText, plural, runDuration } from "@/core/runners/format";
import type { JobRow } from "@/core/runners/types";
import { Sparkline } from "@/features/servers/Sparkline";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

/** A job over all its runs in the period, with the length of the last ones as a line. */
export function JobRowItem({ job, showRepo = true }: { job: JobRow; showRepo?: boolean }) {
    const router = useRouter();
    const where = [showRepo ? job.repo : "", job.workflowName].filter(Boolean).join(", ");
    const facts = [plural(job.runs, "run", "runs"), `worst ${runDuration(job.worstSeconds)}`, `${percentText(job.failedShare)} failed`].join(", ");
    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${job.jobName}, ${where}, usual ${runDuration(job.usualSeconds)}, ${facts}${job.heavy ? ", high memory" : ""}`}
            onPress={() => router.push({ pathname: "/runners/workflow", params: { repo: job.repo, workflow: job.workflowName, job: job.jobName } })}
            style={({ pressed }) => [styles.row, pressed ? styles.pressed : null]}
        >
            <View style={styles.main}>
                <Text weight="medium" numberOfLines={2}>
                    {job.jobName}
                </Text>
                {where ? (
                    <Text variant="caption" tone="secondary" numberOfLines={1}>
                        {where}
                    </Text>
                ) : null}
                <Text variant="caption" tone="secondary">
                    {facts}
                </Text>
                {job.heavy ? (
                    <Text variant="caption" weight="medium" tone="warn">
                        High memory
                    </Text>
                ) : null}
            </View>
            <View style={styles.side}>
                <Text mono weight="medium">
                    {runDuration(job.usualSeconds)}
                </Text>
                <Sparkline points={job.trend.filter((seconds) => seconds !== null)} height={24} />
            </View>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", gap: space.md, paddingVertical: space.md },
    pressed: { opacity: 0.6 },
    main: { flex: 1, minWidth: 0, gap: 2 },
    side: { width: 84, alignItems: "flex-end", gap: space.xs },
});
