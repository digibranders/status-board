import { Bug, CaretRight, Globe, HardDrives, Pulse } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { UNGROUPED_ID, type BrandGroup } from "@/core/servers/brands";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { ProjectIcon } from "./ProjectIcon";
import { StatusPill } from "./StatusPill";

function problemLine(brand: BrandGroup): string {
    const names = [...new Set(brand.items.filter((i) => i.status === "down" || i.status === "degraded").map((i) => i.name))];
    if (names.length === 0) {
        return "";
    }
    const shown = names.slice(0, 2).join(", ");
    const rest = names.length - 2;
    return rest > 0 ? `${shown} +${rest} more` : shown;
}

export function BrandCard({ brand, onPress }: { brand: BrandGroup; onPress: () => void }) {
    const { t } = useTheme();
    const isUngrouped = brand.id === UNGROUPED_ID;
    const countLabel = brand.items.length === 1 ? "1 service" : `${brand.items.length} services`;
    const problem = problemLine(brand);

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Open project ${brand.name}`}
            onPress={onPress}
            style={styles.wrap}
        >
            <Card tint={brand.downCount > 0 ? "down" : undefined} style={styles.card}>
                <View style={styles.head}>
                    <ProjectIcon url={brand.iconUrl} name={brand.name} size="md" />
                    <View style={styles.titleCol}>
                        <Text variant="headline" weight="medium" tone={isUngrouped ? "secondary" : "primary"} numberOfLines={1}>
                            {brand.name}
                        </Text>
                        <Text variant="caption" tone="tertiary" numberOfLines={1}>
                            {countLabel}
                        </Text>
                    </View>
                    <StatusPill status={brand.status} />
                    <CaretRight size={18} color={t.textTertiary} />
                </View>

                {problem ? (
                    <Text variant="caption" tone={brand.downCount > 0 ? "down" : "warn"} numberOfLines={1}>
                        {problem}
                    </Text>
                ) : null}

                <View style={styles.facts}>
                    {brand.counts.uptime > 0 ? (
                        <View style={[styles.factPill, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                            <Pulse size={12} color={t.textSecondary} />
                            <Text variant="micro" mono tone="secondary">
                                {brand.counts.uptime} {brand.counts.uptime === 1 ? "check" : "checks"}
                            </Text>
                        </View>
                    ) : null}
                    {brand.counts.errors > 0 ? (
                        <View
                            style={[
                                styles.factPill,
                                {
                                    backgroundColor: brand.unresolved > 0 ? t.warnTint : t.surfaceHigh,
                                    borderColor: t.line,
                                },
                            ]}
                        >
                            <Bug size={12} color={brand.unresolved > 0 ? t.warnText : t.textSecondary} />
                            <Text variant="micro" mono tone={brand.unresolved > 0 ? "warn" : "secondary"}>
                                {brand.unresolved} unresolved
                            </Text>
                        </View>
                    ) : null}
                    {brand.serverNames.length > 0 ? (
                        <View style={[styles.factPill, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                            <HardDrives size={12} color={t.textSecondary} />
                            <Text variant="micro" mono tone="secondary" numberOfLines={1}>
                                {brand.serverNames.join(", ")}
                            </Text>
                        </View>
                    ) : null}
                    {brand.counts.statusPage > 0 ? (
                        <View style={[styles.factPill, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}>
                            <Globe size={12} color={t.textSecondary} />
                            <Text variant="micro" mono tone="secondary">
                                {brand.counts.statusPage} {brand.counts.statusPage === 1 ? "page" : "pages"}
                            </Text>
                        </View>
                    ) : null}
                </View>
            </Card>
        </Pressable>
    );
}

const styles = StyleSheet.create({
    wrap: { paddingHorizontal: space.lg, marginBottom: space.md },
    card: { gap: space.sm },
    head: { flexDirection: "row", alignItems: "center", gap: space.sm },
    titleCol: { flex: 1, minWidth: 0, gap: 2 },
    facts: { flexDirection: "row", flexWrap: "wrap", gap: space.xs },
    factPill: {
        flexDirection: "row",
        alignItems: "center",
        gap: 5,
        paddingHorizontal: 8,
        paddingVertical: 4,
        borderRadius: radius.pill,
        borderWidth: StyleSheet.hairlineWidth,
        maxWidth: "100%",
    },
});
