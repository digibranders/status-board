import * as WebBrowser from "expo-web-browser";
import { Globe } from "phosphor-react-native";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { EmptyState } from "@/ui/EmptyState";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

/**
 * Lists the status pages. A tap opens the public page in the system browser for now. Native rendering, creating and
 * editing pages and posting updates are the next milestone.
 */
export default function PagesScreen() {
    const { t } = useTheme();
    const pages = useApp((s) => s.statusPages);
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");

    return (
        <Screen padded={false}>
            <FlatList
                data={pages}
                keyExtractor={(page) => String(page.id)}
                ListHeaderComponent={
                    <View style={styles.header}>
                        <Text variant="largeTitle" weight="medium" style={styles.title}>
                            Status pages
                        </Text>
                        <ConnectionBanner />
                    </View>
                }
                renderItem={({ item }) => (
                    <Pressable
                        accessibilityRole="link"
                        accessibilityLabel={`${item.title}, opens in the browser`}
                        onPress={() => void WebBrowser.openBrowserAsync(`${serverUrl}/status/${item.slug}`)}
                        style={[styles.row, { borderBottomColor: t.line }]}
                    >
                        <Text variant="headline" weight="medium" numberOfLines={1}>
                            {item.title}
                        </Text>
                        <Text variant="caption" tone="tertiary" mono numberOfLines={1} ellipsizeMode="middle">
                            {`/status/${item.slug}`}
                        </Text>
                    </Pressable>
                )}
                ListEmptyComponent={<EmptyState icon={Globe} title="No status pages yet" description="Pages you create on the web app show up here." />}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    header: { paddingHorizontal: space.lg, paddingTop: space.md, paddingBottom: space.md },
    title: { marginBottom: space.md },
    row: { gap: 2, minHeight: 64, justifyContent: "center", paddingVertical: space.md, paddingHorizontal: space.lg, borderBottomWidth: StyleSheet.hairlineWidth },
});
