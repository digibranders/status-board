import { useRouter } from "expo-router";
import { Globe, ShareNetwork } from "phosphor-react-native";
import { useState } from "react";
import { FlatList, Pressable, Share, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { monitorCount, overallBanner } from "@/core/pages/overview";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { usePublicPage } from "@/features/pages/usePublicPage";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const BANNER_DOT = { none: "unknown", operational: "up", partial: "pending", major: "down", maintenance: "pending" } as const;

function PageRow({ slug, title, refreshKey }: { slug: string; title: string; refreshKey: number }) {
    const { t } = useTheme();
    const router = useRouter();
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    const { page, beats, loading, error } = usePublicPage(slug, refreshKey);

    const banner = page && beats ? overallBanner(page.publicGroupList, beats.heartbeatList) : null;
    const count = page ? monitorCount(page.publicGroupList) : 0;
    const summary = banner ? `${banner.label}, ${count === 1 ? "1 monitor" : `${count} monitors`}` : "";

    return (
        <View style={[styles.row, { borderBottomColor: t.line }]}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={summary ? `${title}, ${banner?.label}` : title}
                onPress={() => router.push({ pathname: "/status-page/[slug]", params: { slug } })}
                style={styles.rowMain}
            >
                <Text variant="headline" weight="medium" numberOfLines={1}>
                    {title}
                </Text>
                <Text variant="caption" tone="tertiary" mono numberOfLines={1} ellipsizeMode="middle">
                    {`/status/${slug}`}
                </Text>
                {banner ? (
                    <View style={styles.state}>
                        <StatusDot state={BANNER_DOT[banner.kind]} size={8} />
                        <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.stateText}>
                            {summary}
                        </Text>
                    </View>
                ) : loading ? (
                    <Skeleton height={14} width={160} />
                ) : error ? (
                    <Text variant="caption" tone="tertiary">
                        Can&apos;t load this page&apos;s state
                    </Text>
                ) : null}
            </Pressable>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={`Share ${title}`}
                hitSlop={4}
                onPress={() => void Share.share({ message: `${serverUrl}/status/${slug}` }).catch(() => undefined)}
                style={styles.share}
            >
                <ShareNetwork size={22} color={t.textSecondary} />
            </Pressable>
        </View>
    );
}

/** Lists the status pages with their live state, and opens, creates and shares them. */
export default function PagesScreen() {
    const router = useRouter();
    const pages = useApp((s) => s.statusPages);
    const [refreshKey, setRefreshKey] = useState(0);
    const [refreshing, setRefreshing] = useState(false);

    // Each row loads its own page; the spinner only acknowledges the pull
    function refresh() {
        setRefreshing(true);
        setRefreshKey((key) => key + 1);
        setTimeout(() => setRefreshing(false), 700);
    }

    return (
        <Screen padded={false}>
            <FlatList
                data={pages}
                keyExtractor={(page) => String(page.id)}
                refreshing={refreshing}
                onRefresh={refresh}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <Text variant="largeTitle" weight="medium" style={styles.title}>
                            Status pages
                        </Text>
                        <ConnectionBanner />
                        {pages.length > 0 ? <Button variant="secondary" label="New page" onPress={() => router.push("/status-form/new")} /> : null}
                    </View>
                }
                renderItem={({ item }) => <PageRow slug={item.slug} title={item.title} refreshKey={refreshKey} />}
                ListEmptyComponent={
                    <EmptyState icon={Globe} title="Show your status to customers" description="Create a page that lists the monitors you choose.">
                        <Button label="Create a status page" onPress={() => router.push("/status-form/new")} />
                    </EmptyState>
                }
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md, gap: space.md },
    title: { marginBottom: space.xs },
    row: { flexDirection: "row", alignItems: "center", minHeight: 72, paddingLeft: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    rowMain: { flex: 1, gap: 2, paddingVertical: space.md },
    state: { flexDirection: "row", alignItems: "center", gap: space.sm },
    stateText: { flex: 1 },
    share: { width: 52, height: 52, alignItems: "center", justifyContent: "center" },
});
