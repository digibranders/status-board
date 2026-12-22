import { Gauge } from "phosphor-react-native";
import { useCallback, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { listProjects } from "@/core/errors/api";
import { getVitals, VITAL_RANGES, VITALS, vitalText, type VitalRating, type Vitals, type VitalSet } from "@/core/vitals";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { EmptyState } from "@/ui/EmptyState";
import { FilterChip } from "@/ui/FilterChip";
import { Header } from "@/ui/Header";
import { LoadFailed } from "@/ui/LoadFailed";
import { OptionSheet } from "@/ui/OptionSheet";
import { Screen } from "@/ui/Screen";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useLoad } from "@/ui/useLoad";

const PAGE_SIZE = 25;
const RATINGS: Record<VitalRating, { label: string; tone: "up" | "warn" | "down" }> = {
    good: { label: "Good", tone: "up" },
    fair: { label: "Needs work", tone: "warn" },
    poor: { label: "Poor", tone: "down" },
};

/** How fast the pages of a site were for its visitors. */
export default function PageSpeedScreen() {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [chosen, setChosen] = useState<number | null>(null);
    const [choosing, setChoosing] = useState(false);
    const [days, setDays] = useState(7);

    const projects = useLoad(
        useCallback(() => listProjects(request), [request]),
        live
    );
    const project = projects.data?.find(({ id }) => id === chosen) ?? projects.data?.[0];
    const projectId = project?.id ?? 0;
    const vitals = useLoad(
        useCallback(() => getVitals(request, projectId, days), [request, projectId, days]),
        live && projectId !== 0
    );
    const failed = projects.data ? vitals : projects;

    return (
        <Screen scroll edges={["top", "bottom"]} onRefresh={failed.reload} refreshing={failed.refreshing}>
            <Header title="Page speed" left="menu" />
            <ConnectionBanner />
            {projects.data?.length === 0 ? (
                <EmptyState icon={Gauge} title="No error projects yet" description="Page speed uses the key of an error project. Add one first." />
            ) : (
                <View style={styles.content}>
                    {project ? (
                        <View style={styles.chip}>
                            <FilterChip group="Project" label={project.name} active={false} onPress={() => setChoosing(true)} />
                        </View>
                    ) : null}
                    <SegmentedControl label="Time range" options={VITAL_RANGES} value={days} onChange={setDays} />
                    {failed.error ? <LoadFailed error={failed.error} busy={failed.refreshing} onRetry={failed.reload} /> : null}
                    {vitals.data ? <Results key={`${projectId}-${days}`} vitals={vitals.data} /> : null}
                    {!vitals.data && !failed.error ? (
                        <>
                            <Skeleton height={88} />
                            <Skeleton height={88} />
                            <Skeleton height={88} />
                        </>
                    ) : null}
                </View>
            )}
            <OptionSheet
                visible={choosing}
                title="Project"
                options={(projects.data ?? []).map(({ id, name }) => ({ value: id, label: name }))}
                value={projectId}
                onSelect={setChosen}
                onClose={() => setChoosing(false)}
            />
        </Screen>
    );
}

function Results({ vitals }: { vitals: Vitals }) {
    const [shown, setShown] = useState(PAGE_SIZE);
    const [showDays, setShowDays] = useState(false);

    if (vitals.pages.length === 0) {
        return (
            <EmptyState
                icon={Gauge}
                title="No visits measured yet"
                description="Add the script from the Page speed screen of the web app to the site. A visit counts when the visitor leaves the page."
            />
        );
    }
    return (
        <>
            {VITALS.map(({ key, label, help }) => {
                const summary = vitals.total[key];
                return (
                    <Card key={key} style={styles.metric}>
                        <Text variant="caption" tone="secondary">
                            {label}
                        </Text>
                        <View style={styles.value}>
                            <Text variant="title" weight="medium" mono>
                                {vitalText(key, summary)}
                            </Text>
                            <Rating rating={summary?.rating} />
                        </View>
                        <Text variant="caption" tone="secondary">
                            {help}
                        </Text>
                    </Card>
                );
            })}

            <Text variant="headline" weight="medium" accessibilityRole="header" style={styles.section}>
                Speed per page
            </Text>
            <Text variant="caption" tone="secondary">
                Three in four visits were at least this fast.
            </Text>
            {vitals.pages.slice(0, shown).map((page) => (
                <VitalRow key={page.path} title={page.path} detail={page.visits === 1 ? "1 visit" : `${page.visits} visits`} set={page} />
            ))}
            {vitals.pages.length > shown ? <Button variant="secondary" label="Show more" onPress={() => setShown((n) => n + PAGE_SIZE)} /> : null}

            {vitals.daily.length > 1 ? (
                <Button variant="secondary" label={showDays ? "Hide each day" : "Show each day"} onPress={() => setShowDays((on) => !on)} style={styles.section} />
            ) : null}
            {showDays ? [...vitals.daily].reverse().map((day) => <VitalRow key={day.ts} title={`${new Date(day.ts * 1000).toISOString().slice(0, 10)} (UTC)`} set={day} />) : null}
        </>
    );
}

function VitalRow({ title, detail, set }: { title: string; detail?: string; set: VitalSet }) {
    return (
        <Card style={styles.row}>
            <Text mono>{title}</Text>
            {detail ? (
                <Text variant="caption" tone="secondary">
                    {detail}
                </Text>
            ) : null}
            <View style={styles.cells}>
                {VITALS.map(({ key }) => (
                    <View key={key} style={styles.cell} accessible>
                        <Text variant="micro" tone="secondary">
                            {key.toUpperCase()}
                        </Text>
                        <Text variant="caption" weight="medium" mono>
                            {vitalText(key, set[key])}
                        </Text>
                        <Rating rating={set[key]?.rating} />
                    </View>
                ))}
            </View>
        </Card>
    );
}

function Rating({ rating }: { rating: VitalRating | undefined }) {
    return rating ? (
        <Text variant="caption" weight="medium" tone={RATINGS[rating].tone}>
            {RATINGS[rating].label}
        </Text>
    ) : null;
}

const styles = StyleSheet.create({
    content: { gap: space.md, paddingTop: space.sm },
    chip: { alignItems: "flex-start" },
    metric: { gap: 2 },
    value: { flexDirection: "row", alignItems: "baseline", flexWrap: "wrap", gap: space.sm },
    section: { marginTop: space.md },
    row: { gap: space.xs },
    cells: { flexDirection: "row", gap: space.sm, marginTop: space.xs },
    cell: { flex: 1, gap: 2 },
});
