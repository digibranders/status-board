import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Skeleton } from "@/ui/Skeleton";
import { LoadFailed } from "@/ui/LoadFailed";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
    return (
        <View style={styles.section}>
            <View>
                <Text variant="headline" weight="medium" accessibilityRole="header">
                    {title}
                </Text>
                {note ? (
                    <Text variant="caption" tone="secondary">
                        {note}
                    </Text>
                ) : null}
            </View>
            {children}
        </View>
    );
}

/** What a part shows before its first answer: placeholders, or the error with a way to ask again. */
export function Pending({ load, heights }: { load: { error: string | null; refreshing: boolean; reload: () => void }; heights: number[] }) {
    if (load.error) {
        return <LoadFailed error={load.error} busy={load.refreshing} onRetry={load.reload} />;
    }
    return (
        <View style={styles.section}>
            {heights.map((height, index) => (
                <Skeleton key={index} height={height} />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    section: { gap: space.sm },
});
