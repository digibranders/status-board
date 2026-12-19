import { useState } from "react";
import { Image, StyleSheet, View } from "react-native";
import { iconColorHex, iconInitial } from "@/core/servers/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";

const SIZES = {
    sm: { box: 18, fontSize: 10, radius: 5 },
    md: { box: 28, fontSize: 13, radius: 8 },
    lg: { box: 40, fontSize: 17, radius: 10 },
} as const;

export function ProjectIcon({
    url,
    name,
    size = "md",
}: {
    url?: string | null;
    name: string;
    size?: "sm" | "md" | "lg";
}) {
    const { t } = useTheme();
    const [failedUrl, setFailedUrl] = useState<string | null>(null);

    const dim = SIZES[size];
    const failed = Boolean(url && failedUrl === url);
    const showImage = Boolean(url && !failed);
    const tint = iconColorHex(name);

    return (
        <View
            style={[
                styles.box,
                {
                    width: dim.box,
                    height: dim.box,
                    borderRadius: dim.radius,
                    backgroundColor: showImage ? t.surfaceHigh : `${tint}22`,
                    borderColor: showImage ? t.line : `${tint}55`,
                },
            ]}
            accessibilityElementsHidden
            importantForAccessibility="no"
        >
            {showImage ? (
                <Image
                    source={{ uri: url! }}
                    style={{ width: dim.box - 2, height: dim.box - 2, borderRadius: dim.radius - 1 }}
                    resizeMode="cover"
                    onError={() => setFailedUrl(url ?? null)}
                />
            ) : (
                <Text weight="medium" style={{ fontSize: dim.fontSize, lineHeight: dim.fontSize + 2, color: tint }}>
                    {iconInitial(name)}
                </Text>
            )}
        </View>
    );
}

const styles = StyleSheet.create({
    box: { alignItems: "center", justifyContent: "center", borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", flexShrink: 0 },
});
