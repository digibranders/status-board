import { useRouter } from "expo-router";
import { CaretRight } from "phosphor-react-native";
import { Pressable, StyleSheet } from "react-native";
import { quietIncidents, quietLabel } from "@/core/alarm/alarmState";
import { useApp } from "@/core/app/useApp";
import { incidentRoute } from "@/core/push/actions";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

/** One line for incidents that are open but no longer ringing. Opens the first one. */
export function AcknowledgedStrip() {
    const alarm = useApp((s) => s.alarm);
    const router = useRouter();
    const { t } = useTheme();
    const now = useNow(30_000);

    const quiet = quietIncidents(alarm);
    const first = quiet[0];
    if (!first) {
        return null;
    }
    const summary = `${first.monitorName} is down. ${quietLabel(first, now)}.`;

    return (
        <Pressable
            accessibilityRole="button"
            accessibilityLabel={quiet.length > 1 ? `${summary} Plus ${quiet.length - 1} more.` : summary}
            onPress={() => router.navigate(incidentRoute(first.incidentKey))}
            style={[styles.strip, { backgroundColor: t.warnTint, borderColor: t.warn }]}
        >
            <StatusDot state="pending" />
            <Text variant="caption" weight="medium" numberOfLines={1} style={styles.text}>
                {summary}
            </Text>
            {quiet.length > 1 ? (
                <Text variant="caption" mono tone="secondary">{`+${quiet.length - 1}`}</Text>
            ) : null}
            <CaretRight size={16} color={t.textSecondary} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    strip: {
        flexDirection: "row",
        alignItems: "center",
        gap: space.sm,
        minHeight: 44,
        paddingHorizontal: space.md,
        borderRadius: radius.card,
        borderWidth: StyleSheet.hairlineWidth,
    },
    text: { flex: 1, minWidth: 0 },
});
