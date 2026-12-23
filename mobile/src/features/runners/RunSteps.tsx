import { useRouter } from "expo-router";
import { CaretDown, CaretRight } from "phosphor-react-native";
import { useCallback, useDeferredValue, useMemo, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { getJobLog } from "@/core/runners/api";
import { firstLineToShow, LOOKS, lookOf, markMatches, plural, runDuration, searchLog } from "@/core/runners/format";
import type { LogLine, LogStep, RunStep } from "@/core/runners/types";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { Field } from "@/ui/Field";
import { LoadFailed } from "@/ui/LoadFailed";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useLoad } from "@/ui/useLoad";
import { RunIcon } from "./RunIcon";
import { Section } from "./Section";

/** A phone lays every line out at once, so a log starts short and grows on request */
const FIRST_LINES = 20;
const MORE_LINES = 200;

const LEVELS: Record<string, { label: string; tone: "down" | "warn" | "accent" }> = {
    error: { label: "Error", tone: "down" },
    warning: { label: "Warning", tone: "warn" },
    notice: { label: "Notice", tone: "accent" },
};

/**
 * The steps of a job. For admins a step opens to its log once the job ended, and the failed one opens by itself.
 * Give it the job as `key`, so nothing of one job shows in another.
 */
export function RunSteps({
    jobId,
    serverId,
    steps,
    connected,
    ended,
}: {
    jobId: number;
    serverId: number;
    steps: RunStep[];
    /** Whether the machine has a GitHub token, null while GitHub has not answered */
    connected: boolean | null;
    ended: boolean;
}) {
    const { t } = useTheme();
    const router = useRouter();
    const { isAdmin } = usePermissions();
    const request = useApp((s) => s.request);
    const online = useApp((s) => s.connectionState === "live");
    const [toggled, setToggled] = useState<Record<number, boolean>>({});
    const [query, setQuery] = useState("");
    const [closedInSearch, setClosedInSearch] = useState<number[]>([]);
    const applied = useDeferredValue(query);

    const canOpen = isAdmin && connected === true && ended;
    const failed = steps.find((step) => lookOf(step) === "failed")?.number;
    const isToggled = (number: number) => toggled[number] ?? number === failed;
    const wanted = canOpen && (query.trim() !== "" || steps.some((step) => isToggled(step.number)));

    // The log of an ended job never changes, and useLoad asks again whenever a step is opened after all were closed
    const kept = useRef<LogStep[] | null>(null);
    const log = useLoad(
        useCallback(async () => {
            kept.current ??= await getJobLog(request, jobId);
            return kept.current;
        }, [request, jobId]),
        wanted && online
    );
    const byStep = useMemo(() => new Map((log.data ?? []).map((step) => [step.number, step])), [log.data]);
    const found = useMemo(() => searchLog(log.data ?? [], applied), [log.data, applied]);
    const searching = applied.trim() !== "" && log.data !== null;
    const matches = [...found.values()].reduce((sum, { count }) => sum + count, 0);
    const shown = searching ? steps.filter((step) => found.has(step.number)) : steps;

    function toggle(number: number) {
        if (searching) {
            setClosedInSearch((closed) => (closed.includes(number) ? closed.filter((n) => n !== number) : [...closed, number]));
        } else {
            setToggled((last) => ({ ...last, [number]: !isToggled(number) }));
        }
    }

    return (
        <Section title="Steps">
            {connected === false && isAdmin ? (
                <Card style={styles.note}>
                    <Text tone="secondary">Logs need a read-only GitHub token.</Text>
                    <Button variant="secondary" label="Add it to the machine" onPress={() => router.push({ pathname: "/server/[id]", params: { id: String(serverId) } })} />
                </Card>
            ) : null}
            {connected && !ended && steps.length > 0 ? (
                <Text variant="caption" tone="secondary">
                    {isAdmin ? "Steps update while the job runs. Logs open when it ends." : "Steps update while the job runs."}
                </Text>
            ) : null}
            {canOpen && steps.length > 0 ? (
                <Field
                    label="Search the log"
                    value={query}
                    onChangeText={(text) => {
                        setQuery(text);
                        setClosedInSearch([]);
                    }}
                    autoCapitalize="none"
                    autoCorrect={false}
                    clearButtonMode="while-editing"
                    returnKeyType="search"
                />
            ) : null}
            {searching ? (
                <Text variant="caption" tone="secondary" accessibilityLiveRegion="polite">
                    {matches === 0 ? "No matching lines." : `${plural(matches, "matching line", "matching lines")}.`}
                    {log.data?.some((step) => step.total > step.lines.length) ? " Only the last lines of long steps are searched." : ""}
                </Text>
            ) : null}
            {wanted && log.error ? <LoadFailed error={log.error} busy={log.refreshing} onRetry={log.reload} /> : null}
            {steps.length === 0 ? <Text tone="secondary">{ended ? "GitHub sent no steps for this job." : connected ? "Steps show up when the job starts." : "Steps show up when the job ends."}</Text> : null}

            {shown.length > 0 ? (
                <Card style={styles.list}>
                    {shown.map((step, index) => {
                        const look = lookOf(step);
                        const opens = canOpen && look !== "skipped";
                        const open = opens && (searching ? !closedInSearch.includes(step.number) : isToggled(step.number));
                        const time = look === "skipped" || look === "waiting" ? LOOKS[look].label : runDuration(step.seconds);
                        const Caret = open ? CaretDown : CaretRight;
                        return (
                            <View key={step.number} style={index > 0 ? { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: t.line } : null}>
                                <Pressable
                                    accessibilityRole={opens ? "button" : "text"}
                                    accessibilityState={opens ? { expanded: open } : undefined}
                                    accessibilityLabel={`${step.name}, ${LOOKS[look].label}, ${time}${step.slow ? ", slower than usual" : ""}`}
                                    disabled={!opens}
                                    onPress={() => toggle(step.number)}
                                    style={styles.step}
                                >
                                    <RunIcon look={look} size={18} />
                                    <View style={styles.name}>
                                        <Text tone={look === "skipped" ? "secondary" : "primary"}>{step.name}</Text>
                                        {step.slow ? (
                                            <Text variant="caption" tone="warn">
                                                Usual {runDuration(step.usualSeconds)}
                                            </Text>
                                        ) : null}
                                    </View>
                                    <Text variant="caption" mono tone={step.slow ? "warn" : "secondary"}>
                                        {time}
                                    </Text>
                                    {opens ? <Caret size={16} color={t.textSecondary} /> : null}
                                </Pressable>
                                {open && !log.data && !log.error ? (
                                    <View style={styles.loading}>
                                        <Skeleton height={64} />
                                    </View>
                                ) : null}
                                {open && log.data ? searching ? <Matches found={found.get(step.number)!} query={applied} /> : <StepLog step={byStep.get(step.number)} /> : null}
                            </View>
                        );
                    })}
                </Card>
            ) : null}
        </Section>
    );
}

function StepLog({ step }: { step: LogStep | undefined }) {
    const [more, setMore] = useState(0);
    if (!step || step.lines.length === 0) {
        return (
            <Text variant="caption" tone="secondary" style={styles.empty}>
                This step wrote nothing.
            </Text>
        );
    }
    const from = Math.max(0, firstLineToShow(step.lines, FIRST_LINES) - more);
    return (
        <LogBox>
            {from > 0 ? <Button variant="ghost" label={`Show ${Math.min(from, MORE_LINES)} earlier lines`} onPress={() => setMore((n) => n + MORE_LINES)} /> : null}
            {from === 0 && step.total > step.lines.length ? (
                <Text variant="micro" tone="secondary">
                    Showing the last {step.lines.length} of {step.total} lines.
                </Text>
            ) : null}
            {step.lines.slice(from).map((line) => (
                <Line key={line.n} line={line} />
            ))}
        </LogBox>
    );
}

function Matches({ found, query }: { found: { count: number; lines: LogLine[] }; query: string }) {
    return (
        <LogBox>
            {found.count > found.lines.length ? (
                <Text variant="micro" tone="secondary">
                    Showing the first {found.lines.length} of {found.count} matches.
                </Text>
            ) : null}
            {found.lines.map((line) => (
                <Line key={line.n} line={line} query={query} />
            ))}
        </LogBox>
    );
}

function LogBox({ children }: { children: React.ReactNode }) {
    const { t } = useTheme();
    return <View style={[styles.log, { backgroundColor: t.bg }]}>{children}</View>;
}

function Line({ line, query = "" }: { line: LogLine; query?: string }) {
    const { t } = useTheme();
    const level = LEVELS[line.kind ?? ""];
    return (
        <View style={styles.line}>
            <Text variant="micro" mono tone="tertiary" style={styles.number}>
                {line.n}
            </Text>
            <Text variant="micro" mono selectable tone={level?.tone ?? "primary"} style={styles.text}>
                {level ? `${level.label}: ` : ""}
                {query === ""
                    ? line.text
                    : markMatches(line.text, query).map((piece, index) =>
                          piece.hit ? (
                              <Text key={index} variant="micro" mono weight="medium" tone="warn" style={{ backgroundColor: t.warnTint }}>
                                  {piece.text}
                              </Text>
                          ) : (
                              piece.text
                          )
                      )}
            </Text>
        </View>
    );
}

const styles = StyleSheet.create({
    note: { gap: space.md },
    list: { paddingVertical: 0 },
    step: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48, paddingVertical: space.sm },
    name: { flex: 1, minWidth: 0 },
    loading: { paddingBottom: space.md },
    empty: { paddingBottom: space.md },
    log: { marginHorizontal: -space.sm, marginBottom: space.md, padding: space.sm, borderRadius: 8, gap: 2 },
    line: { flexDirection: "row", gap: space.sm },
    number: { minWidth: 32, textAlign: "right" },
    text: { flex: 1 },
});
