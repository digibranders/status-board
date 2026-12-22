import { StyleSheet } from "react-native";
import { Card } from "./Card";
import { Text } from "./Text";
import { space } from "./tokens";

/** One number with its name. Put two in a row. */
export function StatTile({ label, value, hint }: { label: string; value: string; hint?: string }) {
    return (
        <Card style={styles.tile}>
            <Text variant="caption" tone="secondary">
                {label}
            </Text>
            <Text variant="title" weight="medium" mono>
                {value}
            </Text>
            {hint ? (
                <Text variant="micro" tone="tertiary">
                    {hint}
                </Text>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    tile: { flex: 1, padding: space.md, gap: 2 },
});
