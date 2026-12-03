import { createContext, useContext, type ReactNode } from "react";
import { useColorScheme } from "react-native";
import { themes, type Theme } from "./tokens";

interface ThemeValue {
    t: Theme;
    scheme: "dark" | "light";
}

const ThemeContext = createContext<ThemeValue>({ t: themes.dark, scheme: "dark" });

/** Follows the phone's appearance setting and falls back to dark, the design's primary theme. */
export function ThemeProvider({ children }: { children: ReactNode }) {
    const scheme = useColorScheme() === "light" ? "light" : "dark";
    return <ThemeContext.Provider value={{ t: themes[scheme], scheme }}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeValue {
    return useContext(ThemeContext);
}
