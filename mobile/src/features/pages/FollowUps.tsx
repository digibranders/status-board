import { StyleSheet, View } from "react-native";
import { UPDATE_STATES } from "@/core/pages/overview";
import type { FollowUp } from "@/core/pages/types";
import { timeAgo } from "@/ui/format";
import { Text } from "@/ui/Text";

/** The thread below an update, newest first. */
export function FollowUps({ items, now }: { items: FollowUp[]; now: number }) {
    return [...items].reverse().map((item) => (
        <View key={item.id} style={styles.item}>
            <Text variant="caption" tone="secondary">
                {UPDATE_STATES.find(({ value }) => value === item.state)?.label ?? item.state}, {timeAgo(item.createdDate, now)}
            </Text>
            <Text selectable>{item.body}</Text>
        </View>
    ));
}

const styles = StyleSheet.create({
    item: { gap: 2 },
});
