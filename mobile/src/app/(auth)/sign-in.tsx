import * as WebBrowser from "expo-web-browser";
import { useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { appStore } from "@/core/app/useApp";
import { signIn, verifyTotp } from "@/core/auth/signIn";
import { messageOf } from "@/core/errors";
import { registerThisDevice } from "@/core/push/register";
import { Button } from "@/ui/Button";
import { Field } from "@/ui/Field";
import { Screen } from "@/ui/Screen";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export default function SignInScreen() {
    const { server } = useLocalSearchParams<{ server: string }>();
    const serverUrl = String(server ?? "");
    const [username, setUsername] = useState("");
    const [password, setPassword] = useState("");
    const [code, setCode] = useState("");
    const [needsCode, setNeedsCode] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    async function finish(token: string) {
        const session = { serverUrl, username: username.trim(), token };
        await appStore.getState().signIn(session);
        // Alerts matter most, so ask for notification permission right after signing in. A refusal is shown on the Alerts screen.
        void registerThisDevice(session).catch(() => undefined);
    }

    async function submit() {
        setError(null);
        setBusy(true);
        try {
            if (needsCode) {
                await finish(await verifyTotp({ serverUrl, code: code.trim() }));
            } else {
                const result = await signIn({ serverUrl, username: username.trim(), password });
                if (result.status === "two-factor") {
                    setNeedsCode(true);
                } else {
                    await finish(result.token);
                }
            }
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    const ready = needsCode ? code.trim().length >= 6 : username.trim() !== "" && password !== "";

    return (
        <Screen scroll edges={["top", "bottom"]} footer={<Button label={needsCode ? "Verify" : "Sign in"} onPress={submit} loading={busy} disabled={!ready} />}>
            <View style={styles.header}>
                <Text variant="largeTitle" weight="medium">
                    {needsCode ? "Enter your code" : "Sign in"}
                </Text>
                <Text tone="secondary" mono numberOfLines={1}>
                    {serverUrl.replace(/^https?:\/\//, "")}
                </Text>
            </View>

            <View style={styles.form}>
                {needsCode ? (
                    <Field
                        label="Authenticator code"
                        value={code}
                        onChangeText={setCode}
                        keyboardType="number-pad"
                        textContentType="oneTimeCode"
                        autoComplete="one-time-code"
                        maxLength={8}
                        error={error}
                        mono
                    />
                ) : (
                    <>
                        <Field label="Username" value={username} onChangeText={setUsername} autoCapitalize="none" autoCorrect={false} textContentType="username" autoComplete="username" />
                        <Field
                            label="Password"
                            value={password}
                            onChangeText={setPassword}
                            secureTextEntry
                            revealable
                            textContentType="password"
                            autoComplete="password"
                            error={error}
                            onSubmitEditing={submit}
                        />
                        <Button
                            variant="ghost"
                            label="Forgot password"
                            onPress={() => void WebBrowser.openBrowserAsync(`${serverUrl}/reset-password`)}
                        />
                    </>
                )}
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    header: { gap: space.sm, paddingTop: space.xxl, paddingBottom: space.xl },
    form: { gap: space.lg },
});
