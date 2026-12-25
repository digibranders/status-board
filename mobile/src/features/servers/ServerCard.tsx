import { useRouter } from "expo-router";
import { CaretRight, Clock, Warning } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { formatPercent, loadTone, pctBarWidth, serverTone, unixAgo } from "@/core/servers/format";
import type { FleetServer } from "@/core/servers/types";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";
import { ProjectIcon } from "./ProjectIcon";
import { Sparkline } from "./Sparkline";
import { StatusPill } from "./StatusPill";

const MAX_PROJECT_CHIPS = 4;

export function ServerCard({ server, loadDetail }: { server: FleetServer; loadDetail?: string | null }) {
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow();

    const hasReport =
        Number.isFinite(server.cpuPercent) || Number.isFinite(server.memPercent) || Number.isFinite(server.diskPercent);
    const hasSpark = hasReport && Array.isArray(server.cpuSpark) && server.cpuSpark.length > 0;
    const cpuTone = serverTone(server.cpuPercent);
    const sparkTone = cpuTone === "ok" ? "neutral" : cpuTone;

    // Load may pass 100: the bar stops at full and the text keeps the real value
    const bars = [
        { key: "load", label: "Load", value: server.loadPercent ?? null },
        { key: "cpu", label: "CPU", value: server.cpuPercent },
        { key: "mem", label: "Memory", value: server.memPercent },
        { key: "disk", label: "Disk", value: server.diskPercent },
    ];

    const projects = server.projects ?? [];
    const visibleProjects = projects.slice(0, MAX_PROJECT_CHIPS);
    const overflow = Math.max(0, projects.length - MAX_PROJECT_CHIPS);

    return (
        <Card tint={server.status === "down" ? "down" : undefined} style={styles.card}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Open server ${server.name}`}
                onPress={() => router.push({ pathname: "/server/[id]", params: { id: String(server.id) } })}
                style={styles.head}
            >
                <View style={styles.headText}>
                    <Text variant="headline" weight="medium" numberOfLines={1}>
                        {server.name}
                    </Text>
                    {server.lastSeen ? (
                        <View style={styles.seenRow}>
                            <Clock size={12} color={t.textTertiary} />
                            <Text variant="caption" mono tone="tertiary">
                                Last seen {unixAgo(server.lastSeen, now)}
                            </Text>
                        </View>
                    ) : null}
                </View>
                <StatusPill status={server.status} />
                <CaretRight size={18} color={t.textTertiary} />
            </Pressable>

            {hasReport ? (
                <View style={styles.metrics}>
                    {bars.map((bar) => {
                        const isLoad = bar.key === "load";
                        const tone = isLoad ? loadTone(bar.value) : serverTone(bar.value);
                        const fillColor = tone === "down" ? t.down : tone === "warn" ? t.warn : t.accent;
                        return (
                            <View key={bar.key} style={styles.meter}>
                                <View style={styles.meterTop}>
                                    <View style={styles.meterLabel}>
                                        <Text variant="caption" tone="secondary">
                                            {bar.label}
                                        </Text>
                                        {tone !== "ok" ? (
                                            <View style={styles.flag}>
                                                <Warning size={12} color={tone === "down" ? t.downText : t.warnText} weight="fill" />
                                                <Text variant="micro" weight="medium" tone={tone === "down" ? "down" : "warn"}>
                                                    {isLoad ? (tone === "down" ? "Overloaded" : "Busy") : tone === "down" ? "Critical" : "High"}
                                                </Text>
                                            </View>
                                        ) : null}
                                    </View>
                                    <Text variant="caption" mono weight="medium">
                                        {Number.isFinite(bar.value) ? formatPercent(bar.value) : "-"}
                                    </Text>
                                </View>
                                <View style={[styles.track, { backgroundColor: t.line }]}>
                                    <View style={[styles.fill, { width: `${pctBarWidth(bar.value)}%`, backgroundColor: fillColor }]} />
                                </View>
                                {isLoad && loadDetail ? (
                                    <Text variant="micro" mono tone="tertiary">
                                        {loadDetail}
                                    </Text>
                                ) : null}
                            </View>
                        );
                    })}
                </View>
            ) : (
                <View style={[styles.waiting, { borderColor: t.line }]}>
                    <Clock size={15} color={t.textTertiary} />
                    <Text variant="caption" tone="tertiary">
                        Waiting for the first report
                    </Text>
                </View>
            )}

            {hasSpark ? <Sparkline points={server.cpuSpark} height={30} tone={sparkTone} /> : null}

            {projects.length > 0 ? (
                <View style={styles.chips}>
                    {visibleProjects.map((project) => {
                        const dotColor =
                            project.status === "up"
                                ? t.up
                                : project.status === "down"
                                  ? t.down
                                  : project.status === "degraded" || project.status === "maintenance"
                                    ? t.warn
                                    : t.paused;
                        return (
                            <Pressable
                                key={project.id}
                                accessibilityRole="button"
                                accessibilityLabel={`Open ${project.name}`}
                                onPress={() =>
                                    router.push({
                                        pathname: "/server/project",
                                        params: { serverId: String(server.id), projectId: String(project.id) },
                                    })
                                }
                                style={[
                                    styles.chip,
                                    {
                                        backgroundColor: project.status === "down" ? t.downTint : t.surfaceHigh,
                                        borderColor: project.status === "down" ? t.down : t.line,
                                    },
                                ]}
                            >
                                <View style={[styles.chipDot, { backgroundColor: dotColor }]} />
                                <ProjectIcon url={project.iconUrl} name={project.name} size="sm" />
                                <Text variant="caption" numberOfLines={1} style={styles.chipName}>
                                    {project.name}
                                </Text>
                                {project.appsNeedingAttention && project.appsNeedingAttention > 0 ? (
                                    <Text variant="micro" mono tone="warn">
                                        {project.appsNeedingAttention}
                                    </Text>
                                ) : null}
                            </Pressable>
                        );
                    })}
                    {overflow > 0 ? (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => router.push({ pathname: "/server/[id]", params: { id: String(server.id), tab: "projects" } })}
                            style={[styles.chip, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                        >
                            <Text variant="caption" tone="secondary">
                                +{overflow} more
                            </Text>
                        </Pressable>
                    ) : null}
                </View>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.md },
    head: { flexDirection: "row", alignItems: "center", gap: space.sm },
    headText: { flex: 1, minWidth: 0, gap: 2 },
    seenRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    metrics: { gap: space.sm },
    meter: { gap: 4 },
    meterTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: space.sm },
    meterLabel: { flexDirection: "row", alignItems: "center", gap: space.xs },
    flag: { flexDirection: "row", alignItems: "center", gap: 3 },
    track: { height: 5, borderRadius: radius.pill, overflow: "hidden" },
    fill: { height: "100%", borderRadius: radius.pill },
    waiting: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        padding: space.md,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
    },
    chips: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    chip: {
        flexDirection: "row",
        alignItems: "center",
        gap: 6,
        minHeight: 44,
        paddingHorizontal: space.sm,
        paddingVertical: 4,
        borderRadius: radius.pill,
        borderWidth: StyleSheet.hairlineWidth,
        maxWidth: "100%",
    },
    chipDot: { width: 6, height: 6, borderRadius: 3 },
    chipName: { maxWidth: 140 },
});
