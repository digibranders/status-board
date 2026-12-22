import { StyleSheet, View } from "react-native";
import { usePermissions } from "@/core/app/useApp";
import { healthOf, overallBanner, pinnedUpdate, updateStateLabel, uptime24 } from "@/core/pages/overview";
import type { PublicHeartbeats, PublicPage } from "@/core/pages/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatClock, formatUptime, timeAgo } from "@/ui/format";
import { SparkBars } from "@/ui/SparkBars";
import { StatusDot, healthLabel } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { useNow } from "@/ui/useNow";
import { space } from "@/ui/tokens";
import { FollowUps } from "./FollowUps";

const BANNER_DOT = { none: "unknown", operational: "up", partial: "pending", major: "down", maintenance: "pending" } as const;

/** The status page as visitors see it: overall banner, the pinned update, groups with uptime and recent checks. */
export function PageBody({
    page,
    beats,
    updatedAt,
    onFollowUp,
    onEditUpdate,
    onResolveUpdate,
    onUnpinUpdate,
    updateBusy,
}: {
    page: PublicPage;
    beats: PublicHeartbeats;
    updatedAt: number | null;
    onFollowUp: () => void;
    onEditUpdate: () => void;
    onResolveUpdate: () => void;
    onUnpinUpdate: () => void;
    updateBusy: boolean;
}) {
    const { t } = useTheme();
    const now = useNow();
    const { canEdit } = usePermissions();
    const banner = overallBanner(page.publicGroupList, beats.heartbeatList);
    const update = pinnedUpdate(page.incidents);

    return (
        <View style={styles.stack}>
            <Card tint={banner.kind === "major" ? "down" : banner.kind === "partial" || banner.kind === "maintenance" ? "warn" : undefined} style={styles.banner}>
                <StatusDot state={BANNER_DOT[banner.kind]} />
                <Text variant="title" weight="medium" style={styles.fill}>
                    {banner.label}
                </Text>
            </Card>

            {update ? (
                <Card tint={update.style === "danger" ? "down" : update.style === "warning" ? "warn" : undefined} style={styles.update}>
                    <Text variant="caption" tone="secondary">
                        {`${updateStateLabel(update)}, ${timeAgo(update.createdDate, now)}`}
                    </Text>
                    <Text variant="headline" weight="medium">
                        {update.title}
                    </Text>
                    <FollowUps items={update.updates ?? []} now={now} />
                    <Text selectable>{update.content}</Text>
                    {canEdit ? (
                        <View style={styles.updateButtons}>
                            {/* An older server has no state and cannot take follow-ups */}
                            {update.state !== undefined ? <Button label="Add follow-up" onPress={onFollowUp} disabled={updateBusy} style={styles.grow} /> : null}
                            <Button variant="secondary" label="Edit" onPress={onEditUpdate} disabled={updateBusy} style={styles.grow} />
                            <Button variant="secondary" label="Mark resolved" onPress={onResolveUpdate} disabled={updateBusy} style={styles.grow} />
                            <Button variant="secondary" label="Unpin" onPress={onUnpinUpdate} disabled={updateBusy} style={styles.grow} />
                        </View>
                    ) : null}
                </Card>
            ) : null}

            {page.publicGroupList.length === 0 ? (
                <Text tone="tertiary">No monitors on this page yet.</Text>
            ) : (
                page.publicGroupList.map((group, groupIndex) => (
                    <View key={group.id ?? `g${groupIndex}`} style={styles.group}>
                        <Text variant="caption" tone="secondary">
                            {group.name}
                        </Text>
                        <Card style={styles.groupCard}>
                            {group.monitorList.map((monitor, index) => {
                                const list = beats.heartbeatList[String(monitor.id)] ?? [];
                                const health = healthOf(list);
                                const uptime = formatUptime(uptime24(beats.uptimeList, monitor.id));
                                return (
                                    <View
                                        key={monitor.id}
                                        accessible
                                        accessibilityLabel={`${monitor.name}, ${healthLabel(health)}, ${uptime} uptime`}
                                        style={[styles.row, index > 0 ? [styles.rowDivider, { borderTopColor: t.line }] : null]}
                                    >
                                        <View style={styles.rowTop}>
                                            <StatusDot state={health} />
                                            <Text variant="headline" numberOfLines={1} style={styles.fill}>
                                                {monitor.name}
                                            </Text>
                                            <Text variant="caption" tone="secondary" mono>
                                                {uptime}
                                            </Text>
                                        </View>
                                        <View style={styles.bars}>
                                            <SparkBars beats={list} count={45} />
                                        </View>
                                    </View>
                                );
                            })}
                        </Card>
                    </View>
                ))
            )}

            {updatedAt !== null ? (
                <Text variant="caption" tone="tertiary">
                    {`Updated ${formatClock(updatedAt)}`}
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    stack: { gap: space.md },
    fill: { flex: 1 },
    grow: { flexGrow: 1 },
    banner: { flexDirection: "row", alignItems: "center", gap: space.md },
    update: { gap: space.sm },
    updateButtons: { flexDirection: "row", flexWrap: "wrap", gap: space.sm, marginTop: space.xs },
    group: { gap: space.xs },
    groupCard: { paddingVertical: 0 },
    row: { gap: space.sm, paddingVertical: space.md },
    rowDivider: { borderTopWidth: StyleSheet.hairlineWidth },
    rowTop: { flexDirection: "row", alignItems: "center", gap: space.sm },
    bars: { overflow: "hidden" },
});
