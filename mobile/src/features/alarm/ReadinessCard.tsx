import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { AppState, StyleSheet, View } from "react-native";
import { readReadiness, openSettingsFor } from "@/core/alarm/readReadiness";
import { readinessRows, type ReadinessFacts } from "@/core/alarm/readiness";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Skeleton } from "@/ui/Skeleton";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

/** What the alarm still needs from this phone, one row per permission, each with a button to the page that fixes it. */
export function ReadinessCard() {
    const { t } = useTheme();
    const [facts, setFacts] = useState<ReadinessFacts | null>(null);

    const load = useCallback(async () => {
        setFacts(await readReadiness());
    }, []);

    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    // Read again when the app returns from the settings page, so a grant shows up at once
    useEffect(() => {
        const subscription = AppState.addEventListener("change", (state) => {
            if (state === "active") {
                void load();
            }
        });
        return () => subscription.remove();
    }, [load]);

    const rows = facts ? readinessRows(facts) : [];
    const problems = rows.filter((row) => !row.ok).length;

    return (
        <Card style={styles.card}>
            <View style={styles.header}>
                <Text variant="headline" weight="medium">
                    Alarm readiness
                </Text>
                {facts ? (
                    <Text variant="caption" weight="medium" tone={problems === 0 ? "up" : "warn"}>
                        {problems === 0 ? "All set" : `${problems} to fix`}
                    </Text>
                ) : null}
            </View>
            {facts === null ? (
                <View style={styles.skeletons}>
                    <Skeleton height={44} />
                    <Skeleton height={44} />
                    <Skeleton height={44} />
                </View>
            ) : (
                rows.map((row) => (
                    <View key={row.key} style={[styles.row, { borderBottomColor: t.line }]}>
                        <View style={styles.rowTop}>
                            <StatusDot state={row.ok ? "up" : "down"} />
                            <View style={styles.rowText}>
                                <Text weight="medium">{row.label}</Text>
                                <Text variant="caption" tone="secondary">
                                    {row.detail}
                                </Text>
                            </View>
                        </View>
                        {row.action ? (
                            <Button
                                variant="secondary"
                                label="Open settings"
                                accessibilityLabel={`Open settings for ${row.label}`}
                                onPress={() => void openSettingsFor(row.action ?? row.key)}
                            />
                        ) : null}
                    </View>
                ))
            )}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { marginBottom: space.md },
    header: { flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", gap: space.md },
    skeletons: { gap: space.sm, marginTop: space.md },
    row: { gap: space.sm, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth },
    rowTop: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 44 },
    rowText: { flex: 1, gap: 2 },
});
