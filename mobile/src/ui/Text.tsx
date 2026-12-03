import { Text as NativeText, type TextProps as NativeTextProps } from "react-native";
import { useTheme } from "./theme";
import { type } from "./tokens";
import type { Theme, TypeStyle } from "./tokens";

type Tone = "primary" | "secondary" | "tertiary" | "accent" | "up" | "down" | "warn" | "onPrimary";

const TONE_KEY: Record<Tone, keyof Theme> = {
    primary: "text",
    secondary: "textSecondary",
    tertiary: "textTertiary",
    accent: "accent",
    up: "upText",
    down: "downText",
    warn: "warnText",
    onPrimary: "primaryLabel",
};

const FONT = {
    sans: { regular: "IBMPlexSans_400Regular", medium: "IBMPlexSans_500Medium" },
    mono: { regular: "IBMPlexMono_400Regular", medium: "IBMPlexMono_500Medium" },
} as const;

export interface TextProps extends NativeTextProps {
    variant?: TypeStyle;
    tone?: Tone;
    weight?: "regular" | "medium";
    /** Hosts, numbers, durations and causes */
    mono?: boolean;
}

/** All app text goes through here: two weights, scalable up to 200 percent, colors from the theme. */
export function Text({ variant = "body", tone = "primary", weight = "regular", mono = false, style, ...rest }: TextProps) {
    const { t } = useTheme();
    return (
        <NativeText
            maxFontSizeMultiplier={2}
            {...rest}
            style={[{ ...type[variant], color: t[TONE_KEY[tone]], fontFamily: FONT[mono ? "mono" : "sans"][weight] }, style]}
        />
    );
}
