import { StyleSheet, View } from "react-native";
import { Button } from "./Button";
import { Text } from "./Text";
import { space } from "./tokens";

export function LoadFailed({ error, busy, onRetry }: { error: string; busy: boolean; onRetry: () => void }) {
    return (
        <View style={styles.box}>
            <Text tone="down">{error}</Text>
            <Button variant="secondary" label="Try again" loading={busy} onPress={onRetry} />
        </View>
    );
}

const styles = StyleSheet.create({
    box: { gap: space.sm },
});
