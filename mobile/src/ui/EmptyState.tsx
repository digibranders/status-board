import type { Icon } from "phosphor-react-native";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { space } from "./tokens";

/** A headline that names the space, one sentence, and one action. An invitation, not an apology. */
export function EmptyState({ icon: IconComponent, title, description, children }: { icon: Icon; title: string; description: string; children?: ReactNode }) {
    const { t } = useTheme();
    return (
        <View style={styles.wrap}>
            <IconComponent size={32} color={t.textTertiary} weight="regular" />
            <Text variant="title" weight="medium" style={styles.center}>
                {title}
            </Text>
            <Text tone="secondary" style={styles.center}>
                {description}
            </Text>
            {children ? <View style={styles.action}>{children}</View> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { alignItems: "center", gap: space.sm, paddingVertical: space.xxl, paddingHorizontal: space.lg },
    center: { textAlign: "center" },
    action: { marginTop: space.md, alignSelf: "stretch" },
});
