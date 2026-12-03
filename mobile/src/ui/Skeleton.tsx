import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, type DimensionValue, type ViewStyle } from "react-native";
import { useTheme } from "./theme";
import { radius } from "./tokens";

/** Placeholder with the final layout's shape. It only pulses when the OS allows motion. */
export function Skeleton({ height, width = "100%", style }: { height: number; width?: DimensionValue; style?: ViewStyle }) {
    const { t } = useTheme();
    const [opacity] = useState(() => new Animated.Value(0.5));

    useEffect(() => {
        let loop: Animated.CompositeAnimation | null = null;
        let active = true;
        void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
            if (!active || reduced) {
                return;
            }
            loop = Animated.loop(
                Animated.sequence([
                    Animated.timing(opacity, { toValue: 1, duration: 800, useNativeDriver: true }),
                    Animated.timing(opacity, { toValue: 0.5, duration: 800, useNativeDriver: true }),
                ])
            );
            loop.start();
        });
        return () => {
            active = false;
            loop?.stop();
        };
    }, [opacity]);

    return <Animated.View accessibilityElementsHidden importantForAccessibility="no" style={[{ height, width, opacity, backgroundColor: t.line, borderRadius: radius.control }, style]} />;
}
