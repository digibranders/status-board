import Constants from "expo-constants";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { defaultServerAddress } from "@/core/api/defaultServer";
import { probeServer } from "@/core/api/probe";
import { normalizeServerUrl } from "@/core/api/serverUrl";
import { sessionStorage } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export default function ConnectScreen() {
    const router = useRouter();
    const [address, setAddress] = useState(() => defaultServerAddress(Constants.expoConfig?.extra));
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        void sessionStorage.lastServerUrl().then((last) => last && setAddress(last));
    }, []);

    async function next() {
        setError(null);
        setBusy(true);
        try {
            const serverUrl = normalizeServerUrl(address);
            await probeServer(serverUrl);
            router.push({ pathname: "/sign-in", params: { server: serverUrl } });
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    return (
        <Screen
            scroll
            edges={["top", "bottom"]}
            footer={<Button label="Continue" onPress={next} loading={busy} disabled={address.trim() === ""} />}
        >
            <View style={styles.header}>
                <Text variant="largeTitle" weight="medium">
                    Connect to your server
                </Text>
                <Text tone="secondary">Enter the address you use to open Status Board in a browser.</Text>
            </View>
            <Field
                label="Server address"
                value={address}
                onChangeText={setAddress}
                placeholder="status.example.com"
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
                textContentType="URL"
                returnKeyType="go"
                onSubmitEditing={next}
                error={error}
                mono
            />
        </Screen>
    );
}

const styles = StyleSheet.create({ header: { gap: space.sm, paddingTop: space.xxl, paddingBottom: space.xl } });
