import { Eye, EyeSlash } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

const REVEAL_SIZE = 44;

/**
 * Label above the input, help or error below. The label is never replaced by the placeholder.
 * `revealable` adds a show or hide button to a secure field; it is ignored when `secureTextEntry` is off.
 */
export function Field({
    label,
    help,
    error,
    mono = false,
    revealable = false,
    style,
    ...input
}: TextInputProps & { label: string; help?: string; error?: string | null; mono?: boolean; revealable?: boolean }) {
    const { t } = useTheme();
    const [hidden, setHidden] = useState(true);
    const canReveal = revealable && input.secureTextEntry === true;
    return (
        <View style={styles.wrap}>
            <Text variant="caption" tone="secondary">
                {label}
            </Text>
            <View>
                <TextInput
                    accessibilityLabel={label}
                    placeholderTextColor={t.textTertiary}
                    maxFontSizeMultiplier={2}
                    {...input}
                    secureTextEntry={canReveal ? hidden : input.secureTextEntry}
                    style={[
                        styles.input,
                        {
                            color: t.text,
                            backgroundColor: t.surface,
                            borderColor: error ? t.down : t.line,
                            fontFamily: mono ? "IBMPlexMono_400Regular" : "IBMPlexSans_400Regular",
                        },
                        canReveal && styles.withReveal,
                        style,
                    ]}
                />
                {canReveal ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={hidden ? "Show password" : "Hide password"}
                        accessibilityState={{ checked: !hidden }}
                        onPress={() => setHidden((h) => !h)}
                        style={styles.reveal}
                    >
                        {hidden ? <EyeSlash size={22} color={t.textSecondary} /> : <Eye size={22} color={t.textSecondary} />}
                    </Pressable>
                ) : null}
            </View>
            {error ? (
                <Text variant="caption" tone="down">
                    {error}
                </Text>
            ) : help ? (
                <Text variant="caption" tone="tertiary">
                    {help}
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { gap: space.xs + 2 },
    input: { minHeight: 48, borderWidth: 1, borderRadius: radius.control, paddingHorizontal: space.md, fontSize: 15 },
    withReveal: { paddingRight: REVEAL_SIZE },
    reveal: { position: "absolute", top: 0, right: 0, bottom: 0, width: REVEAL_SIZE, alignItems: "center", justifyContent: "center" },
});
