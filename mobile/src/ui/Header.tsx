import { useRouter } from "expo-router";
import { CaretLeft, X } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { space } from "./tokens";

/** Top bar of a pushed screen: a back or close control and a centered title. */
export function Header({ title, close = false }: { title: string; close?: boolean }) {
    const router = useRouter();
    const { t } = useTheme();
    const Icon = close ? X : CaretLeft;
    return (
        <View style={styles.bar}>
            <Pressable accessibilityRole="button" accessibilityLabel={close ? "Close" : "Back"} hitSlop={12} onPress={() => router.back()} style={styles.side}>
                <Icon size={24} color={t.text} />
            </Pressable>
            <Text variant="headline" weight="medium" numberOfLines={1} style={styles.title}>
                {title}
            </Text>
            <View style={styles.side} />
        </View>
    );
}

const styles = StyleSheet.create({
    bar: { flexDirection: "row", alignItems: "center", minHeight: 48, paddingHorizontal: space.sm },
    side: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
    title: { flex: 1, textAlign: "center" },
});
