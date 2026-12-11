import { Modal, Platform, StyleSheet, View } from "react-native";
import { installedVersion, updateStore, useUpdate } from "@/core/update/updateStore";
import { shouldShowPopup } from "@/core/update/update";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { installStatusText } from "./progressText";

/**
 * Shows once when a newer release exists and the user has not chosen Later on that version. It stays open while an
 * install runs, and it shows a failure so the user can try again.
 * @returns The popup, or nothing
 */
export function UpdatePopup() {
    const { t } = useTheme();
    const info = useUpdate((s) => s.info);
    const dismissedVersion = useUpdate((s) => s.dismissedVersion);
    const phase = useUpdate((s) => s.phase);
    const progress = useUpdate((s) => s.progress);
    const error = useUpdate((s) => s.error);

    const installed = installedVersion();
    const visible = info !== null && (shouldShowPopup({ installed, info, dismissedVersion }) || phase !== "idle");
    if (!visible || info === null) {
        return null;
    }

    const busy = phase === "downloading" || phase === "verifying" || phase === "opening";
    const status = phase === "failed" ? error : installStatusText(phase, progress);
    const android = Platform.OS === "android";

    return (
        <Modal transparent animationType="fade" visible onRequestClose={() => void updateStore.getState().later()}>
            <View style={styles.layer}>
                <View style={[StyleSheet.absoluteFill, { backgroundColor: t.bg, opacity: 0.85 }]} />
                <Card style={styles.card}>
                    <Text variant="title" weight="medium">
                        Update available
                    </Text>
                    <Text tone="secondary" style={styles.body}>
                        Status Board {info.version} is ready. This phone runs {installed}.
                    </Text>
                    {status !== null && (
                        <Text variant="caption" tone={phase === "failed" ? "down" : "secondary"} style={styles.body}>
                            {status}
                        </Text>
                    )}
                    <View style={styles.actions}>
                        <Button
                            variant="secondary"
                            label="Later"
                            disabled={busy}
                            onPress={() => void updateStore.getState().later()}
                            style={styles.action}
                        />
                        <Button
                            label={android ? "Update" : "Open release page"}
                            loading={busy}
                            onPress={() => void updateStore.getState().install()}
                            accessibilityLabel={android ? `Update to version ${info.version}` : "Open the release page"}
                            style={styles.action}
                        />
                    </View>
                </Card>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    layer: { flex: 1, justifyContent: "center", padding: space.xl },
    card: { gap: space.sm },
    body: { marginTop: space.xs },
    actions: { flexDirection: "row", gap: space.md, marginTop: space.lg },
    action: { flex: 1 },
});
