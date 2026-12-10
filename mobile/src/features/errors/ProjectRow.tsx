import { CaretRight } from "phosphor-react-native";
import { Pressable, StyleSheet, View } from "react-native";
import type { ErrorProject } from "@/core/errors/types";
import { platformOf } from "@/core/errors/shared";
import { hasReceivedEvent } from "./projectLogic";
import { CountBars } from "@/ui/CountBars";
import { timeAgo } from "@/ui/format";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { PlatformChip } from "./PlatformChip";

/** One project in the list: its name and platform, and either its counts or a prompt to finish setup. */
export function ProjectRow({ project, now, onPress }: { project: ErrorProject; now: number; onPress: () => void }) {
    const { t } = useTheme();
    const received = hasReceivedEvent(project);
    const platform = platformOf(project.platform).name;
    const label = received
        ? `${project.name}, ${platform}, ${project.unresolved} open issues, ${project.events} events, last event ${timeAgo(project.lastSeen, now)}`
        : `${project.name}, ${platform}, waiting for the first event`;
    return (
        <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={[styles.row, { borderBottomColor: t.line }]}>
            <View style={styles.main}>
                <View style={styles.top}>
                    <Text variant="headline" weight="medium" numberOfLines={1} style={styles.name}>
                        {project.name}
                    </Text>
                    <PlatformChip id={project.platform} />
                </View>
                {received ? (
                    <>
                        <Text variant="caption" mono tone="secondary">
                            {project.unresolved} open, {project.events} {project.events === 1 ? "event" : "events"}
                        </Text>
                        <Text variant="caption" tone="tertiary">
                            Last event {timeAgo(project.lastSeen, now)}
                        </Text>
                    </>
                ) : (
                    <Text variant="caption" weight="medium" tone="warn">
                        Finish setup
                    </Text>
                )}
            </View>
            {received ? <CountBars values={project.trend} height={28} barWidth={3} /> : null}
            <CaretRight size={18} color={t.textTertiary} />
        </Pressable>
    );
}

const styles = StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: space.md, paddingVertical: space.md, borderBottomWidth: StyleSheet.hairlineWidth, minHeight: 44 },
    main: { flex: 1, gap: 2 },
    top: { flexDirection: "row", alignItems: "center", gap: space.sm },
    name: { flexShrink: 1 },
});
