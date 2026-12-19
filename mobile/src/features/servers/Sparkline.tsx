import { useId, useState } from "react";
import { StyleSheet, View } from "react-native";
import Svg, { Defs, LinearGradient, Path, Stop } from "react-native-svg";
import { useTheme } from "@/ui/theme";

export function Sparkline({
    points,
    height = 28,
    tone = "neutral",
}: {
    points: number[];
    height?: number;
    tone?: "neutral" | "warn" | "down" | "up";
}) {
    const { t } = useTheme();
    const rawId = useId();
    const gradId = `spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, "")}`;
    const [width, setWidth] = useState(0);
    const valid = points.filter((v) => Number.isFinite(v));
    if (valid.length === 0) {
        return <View style={{ height }} />;
    }

    const color = tone === "down" ? t.down : tone === "warn" ? t.warn : tone === "up" ? t.up : t.accent;
    const min = Math.min(0, ...valid);
    const max = Math.max(1, ...valid);
    const span = max - min || 1;
    const padY = 2;
    const innerH = Math.max(4, height - padY * 2);

    let linePath = "";
    let areaPath = "";
    if (width > 0) {
        const coords = valid.map((val, idx) => {
            const x = valid.length === 1 ? width / 2 : (idx / (valid.length - 1)) * width;
            const y = padY + innerH - ((val - min) / span) * innerH;
            return { x, y };
        });
        linePath = coords.map((p, idx) => `${idx === 0 ? "M" : "L"} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
        if (coords.length > 1) {
            const first = coords[0]!;
            const last = coords[coords.length - 1]!;
            areaPath = `${linePath} L ${last.x.toFixed(1)} ${height} L ${first.x.toFixed(1)} ${height} Z`;
        }
    }

    return (
        <View
            style={[styles.wrap, { height }]}
            onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
            accessibilityElementsHidden
            importantForAccessibility="no"
        >
            {width > 0 ? (
                <Svg width={width} height={height}>
                    <Defs>
                        <LinearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                            <Stop offset="0" stopColor={color} stopOpacity={0.28} />
                            <Stop offset="1" stopColor={color} stopOpacity={0.02} />
                        </LinearGradient>
                    </Defs>
                    {areaPath ? <Path d={areaPath} fill={`url(#${gradId})`} /> : null}
                    <Path d={linePath} fill="none" stroke={color} strokeWidth={1.6} strokeLinejoin="round" strokeLinecap="round" />
                </Svg>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    wrap: { width: "100%", overflow: "hidden" },
});
