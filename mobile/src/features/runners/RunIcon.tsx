import { CheckCircle, Clock, PlayCircle, Prohibit, Question, SkipForwardCircle, XCircle, type Icon } from "phosphor-react-native";
import { LOOKS, type RunLook, type RunTone } from "@/core/runners/format";
import { useTheme } from "@/ui/theme";
import type { Theme } from "@/ui/tokens";

const ICONS: Record<RunLook, Icon> = {
    waiting: Clock,
    running: PlayCircle,
    passed: CheckCircle,
    failed: XCircle,
    cancelled: Prohibit,
    skipped: SkipForwardCircle,
    unknown: Question,
};

/** Fills for bars and marks. Text takes its colour from the tone itself. */
export const FILLS: Record<RunTone, keyof Theme> = { up: "up", down: "down", warn: "warn", accent: "accent", secondary: "paused" };
const ICON_COLORS: Record<RunTone, keyof Theme> = { up: "upText", down: "downText", warn: "warnText", accent: "accent", secondary: "textSecondary" };

/** The result of a run as an icon. The row or page around it says the result in words. */
export function RunIcon({ look, size = 20 }: { look: RunLook; size?: number }) {
    const { t } = useTheme();
    const IconComponent = ICONS[look];
    return <IconComponent size={size} color={t[ICON_COLORS[LOOKS[look].tone]]} weight="fill" />;
}
