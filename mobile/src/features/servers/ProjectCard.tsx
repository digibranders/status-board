import { useRouter } from "expo-router";
import { ArrowCounterClockwise, CaretRight, WarningCircle } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { appsToShow, formatBytes, formatCores, formatPct, pctBarWidth, serverTone } from "@/core/servers/format";
import type { ServerProjectSummary } from "@/core/servers/types";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { AppRow } from "./AppRow";
import { ProjectIcon } from "./ProjectIcon";
import { ShareLine } from "./ShareLine";
import { Sparkline } from "./Sparkline";
import { StatusPill } from "./StatusPill";

export function ProjectCard({ project, serverId }: { project: ServerProjectSummary; serverId: number }) {
    const { t } = useTheme();
    const router = useRouter();
    const openProject = () =>
        router.push({ pathname: "/server/project", params: { serverId: String(serverId), projectId: String(project.id) } });

    const tone = serverTone(project.cpuServerPct);
    const barColor = tone === "down" ? t.down : tone === "warn" ? t.warn : t.accent;
    const sparkTone = project.status === "down" ? "down" : project.status === "degraded" ? "warn" : tone === "ok" ? "neutral" : tone;
    const visibleApps = appsToShow(project.apps ?? [], 4);

    return (
        <Card tint={project.status === "down" ? "down" : undefined} style={styles.card}>
            <Pressable accessibilityRole="button" accessibilityLabel={`Open project ${project.name}`} onPress={openProject} style={styles.head}>
                <ProjectIcon url={project.iconUrl} name={project.name} size="md" />
                <Text variant="headline" weight="medium" numberOfLines={1} style={styles.name}>
                    {project.name}
                </Text>
                <StatusPill status={project.status} />
                <CaretRight size={18} color={t.textTertiary} />
            </Pressable>

            {project.status !== "up" && project.reason ? (
                <Text variant="caption" tone={project.status === "down" ? "down" : "warn"}>
                    {project.reason}
                </Text>
            ) : null}

            {project.spark.length > 0 ? <Sparkline points={project.spark} height={28} tone={sparkTone} /> : null}

            <View style={styles.share}>
                <View style={styles.shareTop}>
                    <Text variant="caption" tone="secondary">
                        % of server
                    </Text>
                    <Text variant="caption" mono weight="medium">
                        {formatPct(project.cpuServerPct)}
                    </Text>
                </View>
                <View style={[styles.track, { backgroundColor: t.line }]}>
                    <View style={[styles.fill, { width: `${pctBarWidth(project.cpuServerPct)}%`, backgroundColor: barColor }]} />
                </View>
                {formatPct(project.cpuUsedPct) !== "-" ? (
                    <Text variant="micro" tone="tertiary">
                        {formatPct(project.cpuUsedPct)} of what is in use
                    </Text>
                ) : null}
            </View>

            <View style={styles.stats}>
                <View style={styles.stat}>
                    <Text variant="micro" tone="tertiary">
                        CPU
                    </Text>
                    <ShareLine value={formatCores(project.cpu)} serverPct={project.cpuServerPct} usedPct={project.cpuUsedPct} />
                </View>
                <View style={styles.stat}>
                    <Text variant="micro" tone="tertiary">
                        Memory
                    </Text>
                    <ShareLine value={formatBytes(project.mem)} serverPct={project.memServerPct} usedPct={project.memUsedPct} />
                </View>
            </View>

            {project.restarts24h > 0 || project.oom24h > 0 ? (
                <View style={styles.badges}>
                    {project.restarts24h > 0 ? (
                        <View style={[styles.badge, { backgroundColor: t.warnTint }]}>
                            <ArrowCounterClockwise size={12} color={t.warnText} />
                            <Text variant="caption" mono tone="warn">
                                {project.restarts24h} Restarts (24h)
                            </Text>
                        </View>
                    ) : null}
                    {project.oom24h > 0 ? (
                        <View style={[styles.badge, { backgroundColor: t.downTint }]}>
                            <WarningCircle size={12} color={t.downText} weight="fill" />
                            <Text variant="caption" mono tone="down">
                                {project.oom24h} OOM (24h)
                            </Text>
                        </View>
                    ) : null}
                </View>
            ) : null}

            {visibleApps.shown.length > 0 ? (
                <View style={styles.apps}>
                    {visibleApps.shown.map((app) => (
                        <AppRow key={app.id} app={app} compact />
                    ))}
                    {visibleApps.more > 0 ? (
                        <Pressable accessibilityRole="button" onPress={openProject} style={styles.moreBtn}>
                            <Text variant="caption" tone="accent" weight="medium">
                                +{visibleApps.more} more apps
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
    name: { flex: 1, minWidth: 0 },
    share: { gap: 4 },
    shareTop: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    track: { height: 5, borderRadius: radius.pill, overflow: "hidden" },
    fill: { height: "100%", borderRadius: radius.pill },
    stats: { flexDirection: "row", gap: space.md },
    stat: { flex: 1, minWidth: 0, gap: 2 },
    badges: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    badge: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: space.sm, paddingVertical: 3, borderRadius: radius.pill },
    apps: { gap: space.xs },
    moreBtn: { paddingVertical: 4 },
});
