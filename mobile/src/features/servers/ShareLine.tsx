import { StyleSheet, View } from "react-native";
import { formatPct } from "@/core/servers/format";
import { Text } from "@/ui/Text";

export function ShareLine({
    value,
    serverPct,
    usedPct,
}: {
    value: string;
    serverPct?: number | null;
    usedPct?: number | null;
}) {
    const serverLabel = formatPct(serverPct);
    const usedLabel = formatPct(usedPct);

    return (
        <View style={styles.wrap}>
            <View style={styles.main}>
                <Text variant="caption" mono weight="medium">
                    {value || "-"}
                </Text>
                {serverLabel !== "-" ? (
                    <Text variant="micro" mono tone="secondary">
                        ({serverLabel} of server)
                    </Text>
                ) : null}
            </View>
            {usedLabel !== "-" ? (
                <Text variant="micro" tone="tertiary">
                    {usedLabel} of what is in use
                </Text>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { gap: 1 },
    main: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: 4 },
});
