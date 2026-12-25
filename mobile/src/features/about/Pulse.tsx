import { useEffect, useState } from "react";
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from "react-native";
import Svg, { Path } from "react-native-svg";
import { useTheme } from "@/ui/theme";

const HEIGHT = 48;
const BEATS = 2;
const SWEEP_MS = 3200;
/** The lit stretch, as a share of the width */
const LIT = 0.3;

/** The line of the app icon, drawn once per beat over the whole width. */
function pulsePath(width: number): string {
    const mid = HEIGHT / 2;
    const step = width / BEATS;
    const beats = Array.from({ length: BEATS }, (_, i) => `H${(i * step + step * 0.5).toFixed(1)} l8 -16 l10 34 l8 -26 l7 8 H${((i + 1) * step).toFixed(1)}`);
    return `M0 ${mid} ${beats.join(" ")}`;
}

/**
 * Statusboard's own pulse. Decoration only, so screen readers skip it. A lit stretch travels along the line, and the
 * whole line is lit and still when the phone asks for less motion.
 */
export function Pulse() {
    const { t } = useTheme();
    const [width, setWidth] = useState(0);
    const [still, setStill] = useState(true);
    const [sweep] = useState(() => new Animated.Value(0));

    useEffect(() => {
        let active = true;
        void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => active && setStill(reduced));
        const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setStill);
        return () => {
            active = false;
            subscription.remove();
        };
    }, []);

    useEffect(() => {
        if (still) {
            return;
        }
        sweep.setValue(0);
        const loop = Animated.loop(Animated.timing(sweep, { toValue: 1, duration: SWEEP_MS, easing: Easing.linear, useNativeDriver: true }));
        loop.start();
        return () => loop.stop();
    }, [still, sweep]);

    const lit = width * LIT;
    const line = (color: string) => (
        <Svg width={width} height={HEIGHT}>
            <Path d={pulsePath(width)} fill="none" stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
        </Svg>
    );

    return (
        <View style={styles.box} onLayout={(event) => setWidth(event.nativeEvent.layout.width)} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            {width > 0 ? line(still ? t.accent : t.line) : null}
            {width > 0 && !still ? (
                // A window slides along while the line inside slides back, so only the lit part of a fixed line shows
                <Animated.View style={[styles.window, { width: lit, transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-lit, width] }) }] }]}>
                    <Animated.View style={{ width, transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [lit, -width] }) }] }}>{line(t.accent)}</Animated.View>
                </Animated.View>
            ) : null}
        </View>
    );
}

const styles = StyleSheet.create({
    box: { height: HEIGHT, overflow: "hidden" },
    window: { position: "absolute", left: 0, top: 0, height: HEIGHT, overflow: "hidden" },
});
