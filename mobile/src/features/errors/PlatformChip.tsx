import { StyleSheet, View } from "react-native";
import { platformOf } from "@/core/errors/shared";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/** The short code of a project's platform, such as NX or PY. The full name is read out by the row that holds it. */
export function PlatformChip({ id }: { id: string }) {
    const { t } = useTheme();
    return (
        <View style={[styles.chip, { borderColor: t.line }]}>
            <Text variant="micro" tone="secondary" weight="medium">
                {platformOf(id).short}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    chip: { minWidth: 28, alignItems: "center", borderWidth: 1, borderRadius: radius.pill, paddingHorizontal: space.sm, paddingVertical: 1 },
});
