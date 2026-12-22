import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { describeAlarm, ringingIncidents } from "@/core/alarm/alarmState";
import { appStore, useApp, usePermissions, useRest } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { SNOOZE_MINUTES } from "@/core/push/actions";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatDuration } from "@/ui/format";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

type Pressed = "acknowledge" | "snooze";

/** The ringing emergency, with the two buttons that stop the ringing. Shown above every tab while something rings. */
export function EmergencyCard() {
    const { canRespond } = usePermissions();
    const alarm = useApp((s) => s.alarm);
    const rest = useRest();
    const now = useNow(1000);
    const [pressed, setPressed] = useState<Pressed | null>(null);
    const [error, setError] = useState<string | null>(null);

    const text = describeAlarm(alarm, now);
    const sessionId = alarm.session?.id;
    if (!text || sessionId === undefined || ringingIncidents(alarm).length === 0) {
        return null;
    }

    async function press(which: Pressed) {
        if (!rest || sessionId === undefined) {
            return;
        }
        setPressed(which);
        setError(null);
        try {
            if (which === "acknowledge") {
                await rest.acknowledgeSession(sessionId);
            } else {
                await rest.snoozeSession(sessionId, SNOOZE_MINUTES);
            }
            // The socket sends the new state too, but it may not be live
            appStore.getState().setAlarm(await rest.getAlarm());
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setPressed(null);
        }
    }

    return (
        <Card tint="down" style={styles.card}>
            <View accessibilityRole="alert" style={styles.content}>
                <View style={styles.top}>
                    <StatusDot state="down" />
                    <Text variant="caption" weight="medium" tone="down" numberOfLines={1} style={styles.label}>
                        Emergency, not acknowledged
                    </Text>
                    <Text variant="caption" mono tone="down">
                        {formatDuration(text.downSeconds)}
                    </Text>
                </View>
                <Text variant="title" weight="medium" numberOfLines={2}>
                    {text.title}
                </Text>
                <Text variant="caption" mono tone="down" numberOfLines={2}>
                    {text.detail}
                </Text>
                {canRespond ? (
                    <View style={styles.buttons}>
                        <Button
                            label="Acknowledge"
                            onPress={() => void press("acknowledge")}
                            loading={pressed === "acknowledge"}
                            disabled={pressed !== null}
                            style={styles.button}
                        />
                        <Button
                            variant="secondary"
                            label="Snooze 1 h"
                            onPress={() => void press("snooze")}
                            loading={pressed === "snooze"}
                            disabled={pressed !== null}
                            style={styles.button}
                        />
                    </View>
                ) : null}
                {error ? (
                    <Text variant="caption" tone="down">
                        {error}
                    </Text>
                ) : null}
                {text.nextRingSeconds !== null ? (
                    <Text variant="caption" tone="secondary">
                        Rings again in {formatDuration(text.nextRingSeconds)} until someone acknowledges.
                    </Text>
                ) : null}
            </View>
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { padding: space.md },
    content: { gap: space.sm },
    top: { flexDirection: "row", alignItems: "center", gap: space.sm },
    label: { flex: 1, minWidth: 0 },
    buttons: { flexDirection: "row", gap: space.sm },
    button: { flex: 1, minWidth: 0, paddingHorizontal: space.sm },
});
