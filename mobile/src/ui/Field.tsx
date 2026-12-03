import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

/** Label above the input, help or error below. The label is never replaced by the placeholder. */
export function Field({
    label,
    help,
    error,
    mono = false,
    style,
    ...input
}: TextInputProps & { label: string; help?: string; error?: string | null; mono?: boolean }) {
    const { t } = useTheme();
    return (
        <View style={styles.wrap}>
            <Text variant="caption" tone="secondary">
                {label}
            </Text>
            <TextInput
                accessibilityLabel={label}
                placeholderTextColor={t.textTertiary}
                maxFontSizeMultiplier={2}
                {...input}
                style={[
                    styles.input,
                    {
                        color: t.text,
                        backgroundColor: t.surface,
                        borderColor: error ? t.down : t.line,
                        fontFamily: mono ? "IBMPlexMono_400Regular" : "IBMPlexSans_400Regular",
                    },
                    style,
                ]}
            />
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
});
