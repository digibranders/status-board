import { useRouter } from "expo-router";
import { ArrowSquareOut, Globe, PencilSimple, Plus, ShareNetwork } from "phosphor-react-native";
import { useMemo, useState } from "react";
import { FlatList, Pressable, Share, StyleSheet, View } from "react-native";
import type { StatusPageSummary } from "@/core/api/connection";
import { useApp, usePermissions } from "@/core/app/useApp";
import { monitorCount, overallBanner } from "@/core/pages/overview";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { usePublicPage } from "@/features/pages/usePublicPage";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

const BANNER_DOT = { none: "unknown", operational: "up", partial: "pending", major: "down", maintenance: "pending" } as const;

function PageCard({ item, refreshKey }: { item: StatusPageSummary; refreshKey: number }) {
    const { t } = useTheme();
    const router = useRouter();
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    const { isAdmin } = usePermissions();
    const { page, beats, loading, error } = usePublicPage(item.slug, refreshKey);

    const banner = page && beats ? overallBanner(page.publicGroupList, beats.heartbeatList) : null;
    const count = page ? monitorCount(page.publicGroupList) : 0;
    const summary = banner ? `${banner.label} · ${count === 1 ? "1 monitor" : `${count} monitors`}` : "";
    const published = item.published !== false;
    const cardTint = banner?.kind === "major" ? "down" : undefined;

    return (
        <View style={styles.cardWrap}>
            <Card tint={cardTint} style={styles.card}>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={summary ? `${item.title}, ${banner?.label}` : item.title}
                    onPress={() => router.push({ pathname: "/status-page/[slug]", params: { slug: item.slug } })}
                    style={styles.cardHead}
                >
                    <View style={styles.headText}>
                        <Text variant="headline" weight="medium" numberOfLines={1}>
                            {item.title}
                        </Text>
                        <Text variant="caption" tone="tertiary" mono numberOfLines={1} ellipsizeMode="middle">
                            {`/status/${item.slug}`}
                        </Text>
                    </View>
                    <View
                        style={[
                            styles.pubPill,
                            {
                                backgroundColor: published ? t.surfaceHigh : t.warnTint,
                                borderColor: t.line,
                            },
                        ]}
                    >
                        <Text variant="micro" weight="medium" style={{ color: published ? t.upText : t.warnText }}>
                            {published ? "Published" : "Draft"}
                        </Text>
                    </View>
                </Pressable>

                {item.description ? (
                    <Text variant="caption" tone="secondary" numberOfLines={2}>
                        {item.description}
                    </Text>
                ) : null}

                {banner ? (
                    <View style={styles.state}>
                        <StatusDot state={BANNER_DOT[banner.kind]} size={8} />
                        <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.stateText}>
                            {summary}
                        </Text>
                    </View>
                ) : loading ? (
                    <Skeleton height={14} width={170} />
                ) : error ? (
                    <Text variant="caption" tone="tertiary">
                        Could not load live page summary
                    </Text>
                ) : null}

                <View style={[styles.actions, { borderTopColor: t.line }]}>
                    <Pressable
                        accessibilityRole="button"
                        onPress={() => router.push({ pathname: "/status-page/[slug]", params: { slug: item.slug } })}
                        style={styles.actionBtn}
                    >
                        <ArrowSquareOut size={16} color={t.accent} />
                        <Text variant="caption" weight="medium" style={{ color: t.accent }}>
                            Open
                        </Text>
                    </Pressable>
                    {isAdmin ? (
                        <Pressable
                            accessibilityRole="button"
                            onPress={() => router.push({ pathname: "/status-form/edit", params: { slug: item.slug } })}
                            style={styles.actionBtn}
                        >
                            <PencilSimple size={16} color={t.textSecondary} />
                            <Text variant="caption" weight="medium" tone="secondary">
                                Edit
                            </Text>
                        </Pressable>
                    ) : null}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={`Share ${item.title}`}
                        onPress={() => void Share.share({ message: `${serverUrl}/status/${item.slug}` }).catch(() => undefined)}
                        style={styles.actionBtn}
                    >
                        <ShareNetwork size={16} color={t.textSecondary} />
                        <Text variant="caption" weight="medium" tone="secondary">
                            Share
                        </Text>
                    </Pressable>
                </View>
            </Card>
        </View>
    );
}

/** Lists the status pages with their live state, and opens, creates, edits, and shares them. */
export default function PagesScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const pages = useApp((s) => s.statusPages);
    const { isAdmin } = usePermissions();
    const [refreshKey, setRefreshKey] = useState(0);
    const [refreshing, setRefreshing] = useState(false);

    const stats = useMemo(() => {
        const published = pages.filter((p) => p.published !== false).length;
        return {
            total: pages.length,
            published,
            drafts: pages.length - published,
        };
    }, [pages]);

    function refresh() {
        setRefreshing(true);
        setRefreshKey((key) => key + 1);
        setTimeout(() => setRefreshing(false), 700);
    }

    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header
                title="Status pages"
                left="menu"
                right={isAdmin ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="New status page"
                        hitSlop={8}
                        onPress={() => router.push("/status-form/new")}
                        style={[styles.addBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                    >
                        <Plus size={19} color={t.text} weight="bold" />
                    </Pressable>
                ) : undefined}
            />
            <FlatList
                data={pages}
                keyExtractor={(page) => String(page.id)}
                refreshing={refreshing}
                onRefresh={refresh}
                contentContainerStyle={styles.list}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <ConnectionBanner />
                        {pages.length > 0 ? (
                            <View style={styles.tiles}>
                                <Card style={styles.tile}>
                                    <Text variant="micro" tone="tertiary">
                                        Total pages
                                    </Text>
                                    <Text variant="headline" weight="medium" mono>
                                        {stats.total}
                                    </Text>
                                </Card>
                                <Card style={styles.tile}>
                                    <Text variant="micro" tone="tertiary">
                                        Published
                                    </Text>
                                    <Text variant="headline" weight="medium" mono tone="up">
                                        {stats.published}
                                    </Text>
                                </Card>
                                <Card style={styles.tile}>
                                    <Text variant="micro" tone="tertiary">
                                        Drafts
                                    </Text>
                                    <Text variant="headline" weight="medium" mono tone={stats.drafts > 0 ? "warn" : "primary"}>
                                        {stats.drafts}
                                    </Text>
                                </Card>
                            </View>
                        ) : null}
                    </View>
                }
                renderItem={({ item }) => <PageCard item={item} refreshKey={refreshKey} />}
                ListEmptyComponent={
                    <EmptyState icon={Globe} title="Show your status to customers" description="Create a page that lists the monitors you choose.">
                        {isAdmin ? <Button label="Create a status page" onPress={() => router.push("/status-form/new")} /> : null}
                    </EmptyState>
                }
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    addBtn: {
        width: 36,
        height: 36,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    list: { paddingBottom: space.xxl },
    header: { paddingHorizontal: space.lg, paddingTop: space.xs, paddingBottom: space.md, gap: space.md },
    tiles: { flexDirection: "row", gap: space.sm },
    tile: { flex: 1, padding: space.md, gap: 2 },
    cardWrap: { paddingHorizontal: space.lg, marginBottom: space.md },
    card: { gap: space.sm },
    cardHead: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: space.sm },
    headText: { flex: 1, minWidth: 0, gap: 2 },
    pubPill: { paddingHorizontal: 8, paddingVertical: 3, borderRadius: radius.pill, borderWidth: StyleSheet.hairlineWidth },
    state: { flexDirection: "row", alignItems: "center", gap: space.sm },
    stateText: { flex: 1 },
    actions: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        paddingTop: space.sm,
        borderTopWidth: StyleSheet.hairlineWidth,
        gap: space.sm,
    },
    actionBtn: {
        flex: 1,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "center",
        gap: 6,
        minHeight: 34,
    },
});
