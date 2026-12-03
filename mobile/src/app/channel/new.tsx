import { useRouter } from "expo-router";
import { EnvelopeSimple, MicrosoftTeamsLogo, WebhooksLogo, type Icon } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { CHANNEL_TYPES, defaultValues, type ChannelType } from "@/core/channels/forms";
import { ChannelForm } from "@/features/channels/ChannelForm";
import { Card } from "@/ui/Card";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

const ICONS: Record<ChannelType, Icon> = { Brevo: EnvelopeSimple, smtp: EnvelopeSimple, teams: MicrosoftTeamsLogo, webhook: WebhooksLogo };

export default function NewChannelScreen() {
    const router = useRouter();
    const { t } = useTheme();
    const [type, setType] = useState<ChannelType | null>(null);

    if (!type) {
        return (
            <Screen scroll edges={["top", "bottom"]}>
                <Header title="New channel" close />
                <View style={styles.intro}>
                    <Text variant="title" weight="medium">
                        Where should alerts go?
                    </Text>
                    <Text tone="secondary">Pick a type. You can test it before you save.</Text>
                </View>
                <View style={styles.types}>
                    {CHANNEL_TYPES.map((item) => {
                        const TypeIcon = ICONS[item.type];
                        return (
                            <Pressable key={item.type} accessibilityRole="button" accessibilityLabel={`${item.title}. ${item.help}`} onPress={() => setType(item.type)}>
                                <Card style={styles.typeRow}>
                                    <TypeIcon size={24} color={t.textSecondary} />
                                    <View style={styles.typeText}>
                                        <Text variant="headline" weight="medium">
                                            {item.title}
                                        </Text>
                                        <Text variant="caption" tone="secondary">
                                            {item.help}
                                        </Text>
                                    </View>
                                </Card>
                            </Pressable>
                        );
                    })}
                </View>
            </Screen>
        );
    }

    const title = CHANNEL_TYPES.find((item) => item.type === type)?.title ?? "";

    return (
        <ChannelForm
            title={`New ${title} channel`}
            type={type}
            initialName=""
            initialValues={defaultValues(type)}
            initialIsDefault={false}
            channelId={null}
            submitLabel="Save channel"
            onSaved={(id) => router.replace({ pathname: "/channel/[id]", params: { id: String(id) } })}
        />
    );
}

const styles = StyleSheet.create({
    intro: { gap: space.xs, paddingVertical: space.lg },
    types: { gap: space.sm },
    typeRow: { flexDirection: "row", alignItems: "center", gap: space.md },
    typeText: { flex: 1, gap: 2 },
});
