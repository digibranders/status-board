import { Check } from "phosphor-react-native";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { Option } from "./SegmentedControl";
import { Text } from "./Text";
import { useTheme } from "./theme";
import { radius, space } from "./tokens";

/** A list in a bottom sheet to pick one value. Pressing outside it or the system back button closes it. */
export function OptionSheet<T extends string | number>({
    visible,
    title,
    options,
    value,
    onSelect,
    onClose,
}: {
    visible: boolean;
    title: string;
    options: Option<T>[];
    value: T;
    onSelect: (value: T) => void;
    onClose: () => void;
}) {
    const { t } = useTheme();
    return (
        <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
            <View style={styles.root}>
                <Pressable accessibilityRole="button" accessibilityLabel="Close" style={[StyleSheet.absoluteFill, styles.scrim, { backgroundColor: t.bg }]} onPress={onClose} />
                <SafeAreaView edges={["bottom"]} style={[styles.sheet, { backgroundColor: t.surface, borderColor: t.line }]}>
                    <Text variant="headline" weight="medium" style={styles.title}>
                        {title}
                    </Text>
                    <ScrollView style={styles.list} keyboardShouldPersistTaps="handled">
                        {options.map((option) => {
                            const selected = option.value === value;
                            return (
                                <Pressable
                                    key={String(option.value)}
                                    accessibilityRole="radio"
                                    accessibilityState={{ selected }}
                                    accessibilityLabel={option.label}
                                    onPress={() => {
                                        onSelect(option.value);
                                        onClose();
                                    }}
                                    style={[styles.item, { borderTopColor: t.line }]}
                                >
                                    <Text weight={selected ? "medium" : "regular"} numberOfLines={2} style={styles.label}>
                                        {option.label}
                                    </Text>
                                    {selected ? <Check size={20} color={t.accent} weight="bold" /> : null}
                                </Pressable>
                            );
                        })}
                    </ScrollView>
                </SafeAreaView>
            </View>
        </Modal>
    );
}

const styles = StyleSheet.create({
    root: { flex: 1, justifyContent: "flex-end" },
    scrim: { opacity: 0.7 },
    sheet: { borderTopLeftRadius: radius.sheet, borderTopRightRadius: radius.sheet, borderWidth: StyleSheet.hairlineWidth, maxHeight: "70%", paddingTop: space.lg },
    title: { paddingHorizontal: space.lg, paddingBottom: space.md },
    list: { flexGrow: 0 },
    item: { minHeight: 52, flexDirection: "row", alignItems: "center", gap: space.md, paddingHorizontal: space.lg, borderTopWidth: StyleSheet.hairlineWidth },
    label: { flex: 1 },
});
