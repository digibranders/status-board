import { Pressable, StyleSheet, View } from "react-native";
import { checkForUpdates, installedVersion, updateStore, useUpdate } from "@/core/update/updateStore";
import { updateAvailable, updateRowText } from "@/core/update/update";
import { Button } from "@/ui/Button";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { installStatusText } from "./progressText";

/**
 * The "Check for updates" row of Settings. Tapping it checks again. When a newer release exists it also offers the
 * Update button, and it shows progress while an install runs.
 * @returns The row
 */
export function UpdateRow() {
    const { t } = useTheme();
    const info = useUpdate((s) => s.info);
    const checking = useUpdate((s) => s.checking);
    const checkFailed = useUpdate((s) => s.checkFailed);
    const phase = useUpdate((s) => s.phase);
    const progress = useUpdate((s) => s.progress);
    const error = useUpdate((s) => s.error);

    const installed = installedVersion();
    const available = updateAvailable(installed, info) !== null;
    const busy = phase === "downloading" || phase === "verifying" || phase === "opening";
    const status = phase === "failed" ? error : (installStatusText(phase, progress) ?? updateRowText({ checking, failed: checkFailed, info, installed }));

    return (
        <View>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel="Check for updates"
                accessibilityState={{ disabled: checking || busy, busy: checking }}
                disabled={checking || busy}
                onPress={() => void checkForUpdates()}
                style={[styles.row, { borderBottomColor: t.line }]}
            >
                <Text>Check for updates</Text>
                <Text tone={phase === "failed" ? "down" : "secondary"} numberOfLines={2} style={styles.status}>
                    {status}
                </Text>
            </Pressable>
            {available && (
                <View style={styles.action}>
                    <Button
                        label={busy ? "Updating" : "Update"}
                        loading={busy}
                        onPress={() => void updateStore.getState().install()}
                        accessibilityLabel={info ? `Update to version ${info.version}` : "Update"}
                    />
                </View>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    row: {
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        gap: space.lg,
        minHeight: 52,
        borderBottomWidth: StyleSheet.hairlineWidth,
    },
    status: { flexShrink: 1, textAlign: "right" },
    action: { paddingVertical: space.md },
});
