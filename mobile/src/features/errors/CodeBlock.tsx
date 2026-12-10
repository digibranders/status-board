import { ShareNetwork } from "phosphor-react-native";
import { Pressable, ScrollView, Share, StyleSheet, View } from "react-native";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/** A piece of setup code or a value to copy. It scrolls sideways, its text can be selected, and it can be shared. */
export function CodeBlock({ title, code }: { title: string; code: string }) {
    const { t } = useTheme();
    return (
        <View style={[styles.wrap, { borderColor: t.line, backgroundColor: t.surface }]}>
            <View style={styles.head}>
                <Text variant="caption" tone="secondary" numberOfLines={1} style={styles.title}>
                    {title}
                </Text>
                <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Share ${title}`}
                    hitSlop={8}
                    onPress={() => void Share.share({ message: code }).catch(() => undefined)}
                    style={styles.share}
                >
                    <ShareNetwork size={20} color={t.textSecondary} />
                </Pressable>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={styles.body}>
                <Text variant="caption" mono selectable>
                    {code}
                </Text>
            </ScrollView>
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control, overflow: "hidden" },
    head: { flexDirection: "row", alignItems: "center", paddingLeft: space.md, paddingRight: space.xs },
    title: { flex: 1 },
    share: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    body: { paddingHorizontal: space.md, paddingBottom: space.md },
});
