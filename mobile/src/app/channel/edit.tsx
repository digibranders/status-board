import { useLocalSearchParams, useRouter } from "expo-router";
import { BellRinging } from "phosphor-react-native";
import { useState } from "react";
import { useApp } from "@/core/app/useApp";
import { CHANNEL_TYPES, isEditableChannelType, valuesFromConfig } from "@/core/channels/forms";
import { ChannelForm } from "@/features/channels/ChannelForm";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";

export default function EditChannelScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const channelId = Number(id);
    const router = useRouter();
    const channel = useApp((s) => s.channels.find((c) => c.id === channelId));

    // Read once when the screen opens, so a notificationList push while typing does not reset the form
    const [initial] = useState(() => (channel && isEditableChannelType(channel.type) ? valuesFromConfig(channel.type, channel.config) : null));

    if (!channel || !isEditableChannelType(channel.type) || !initial) {
        return (
            <Screen scroll edges={["top", "bottom"]}>
                <Header title="Edit channel" close />
                <EmptyState icon={BellRinging} title="This channel cannot be edited here" description="Edit it on the web app. You can still test and delete it." />
            </Screen>
        );
    }

    const title = CHANNEL_TYPES.find((item) => item.type === channel.type)?.title ?? "";

    return (
        <ChannelForm
            title={`Edit ${title} channel`}
            type={channel.type}
            initialName={channel.name}
            initialValues={initial}
            initialIsDefault={channel.isDefault}
            base={channel.config}
            channelId={channel.id}
            submitLabel="Save changes"
            onSaved={() => router.back()}
        />
    );
}
