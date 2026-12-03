export interface Theme {
    bg: string;
    surface: string;
    surfaceHigh: string;
    line: string;
    text: string;
    textSecondary: string;
    textTertiary: string;
    accent: string;
    /** Fills for dots and bars. Not for text, because the bright light-theme fills fail 4.5:1 on white. */
    up: string;
    down: string;
    warn: string;
    paused: string;
    /** Readable status colors for text */
    upText: string;
    downText: string;
    warnText: string;
    downTint: string;
    warnTint: string;
    primaryFill: string;
    primaryLabel: string;
}

/**
 * Color carries meaning only: status colors are for status, the single accent is for selection and links, and the
 * primary button is monochrome so a green or red element always means state.
 */
export const themes: Record<"dark" | "light", Theme> = {
    dark: {
        bg: "#0B0D10",
        surface: "#12151A",
        surfaceHigh: "#181C22",
        line: "#232830",
        text: "#ECEFF3",
        textSecondary: "#9AA3AF",
        textTertiary: "#7D8794",
        accent: "#6B9AFF",
        up: "#34C77B",
        down: "#F2575A",
        warn: "#E9A63A",
        paused: "#4A525E",
        upText: "#34C77B",
        downText: "#F2575A",
        warnText: "#E9A63A",
        downTint: "#1B1113",
        warnTint: "#1D1710",
        primaryFill: "#ECEFF3",
        primaryLabel: "#0B0D10",
    },
    light: {
        bg: "#F6F7F9",
        surface: "#FFFFFF",
        surfaceHigh: "#FFFFFF",
        line: "#E3E6EB",
        text: "#0E1116",
        textSecondary: "#5A6472",
        textTertiary: "#687180",
        accent: "#2F66E0",
        up: "#22A861",
        down: "#E5484D",
        warn: "#E39B1D",
        paused: "#A3ABB6",
        upText: "#167A45",
        downText: "#C62F34",
        warnText: "#9A6208",
        downTint: "#FDECEC",
        warnTint: "#FDF3E2",
        primaryFill: "#0E1116",
        primaryLabel: "#FFFFFF",
    },
};

export const radius = { control: 12, card: 16, sheet: 24, pill: 999 } as const;

/** 4 point grid */
export const space = { xs: 4, sm: 8, md: 12, lg: 16, xl: 24, xxl: 32 } as const;

/** Two weights only. Sizes are in points and scale with the OS text size. */
export const type = {
    largeTitle: { fontSize: 28, lineHeight: 34 },
    title: { fontSize: 20, lineHeight: 26 },
    headline: { fontSize: 16, lineHeight: 22 },
    body: { fontSize: 15, lineHeight: 22 },
    caption: { fontSize: 12, lineHeight: 16 },
    micro: { fontSize: 11, lineHeight: 14 },
} as const;

export type TypeStyle = keyof typeof type;
