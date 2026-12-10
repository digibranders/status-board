import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

/** A titled block of the issue screen, set apart by a hairline instead of a card. */
export function Section({ title, children }: { title: string; children: ReactNode }) {
    const { t } = useTheme();
    return (
        <View style={[styles.section, { borderTopColor: t.line }]}>
            <Text variant="headline" weight="medium" accessibilityRole="header">
                {title}
            </Text>
            {children}
        </View>
    );
}

const styles = StyleSheet.create({
    section: { gap: space.md, paddingTop: space.lg, marginTop: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
});
