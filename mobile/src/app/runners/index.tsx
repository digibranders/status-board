import { useLocalSearchParams, useRouter } from "expo-router";
import { Plus } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { usePermissions } from "@/core/app/useApp";
import type { RunFilters } from "@/core/runners/types";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { Overview } from "@/features/runners/Overview";
import { Runs } from "@/features/runners/Runs";
import { Usage } from "@/features/runners/Usage";
import { Header } from "@/ui/Header";
import { SegmentedControl } from "@/ui/SegmentedControl";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";

type Tab = "overview" | "runs" | "usage";

const TABS: { value: Tab; label: string }[] = [
    { value: "overview", label: "Overview" },
    { value: "runs", label: "Runs" },
    { value: "usage", label: "Usage" },
];

const NO_FILTERS: RunFilters = { view: "runs", repo: null, result: null, flag: null };

/** The machines that run GitHub Actions jobs. With `repo` it opens on the runs of that repo. */
export default function RunnersScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const { isAdmin } = usePermissions();
    const { repo } = useLocalSearchParams<{ repo?: string }>();
    const [tab, setTab] = useState<Tab>(repo ? "runs" : "overview");
    const [filters, setFilters] = useState<RunFilters>({ ...NO_FILTERS, repo: repo || null });

    function showRuns(wanted: Partial<RunFilters>) {
        setFilters({ ...NO_FILTERS, ...wanted });
        setTab("runs");
    }

    const top = (
        <View style={styles.top}>
            <Header
                title="Runners"
                left={repo ? "back" : "menu"}
                right={
                    isAdmin ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="Add runner"
                            onPress={() => router.push({ pathname: "/server/new", params: { runner: "1" } })}
                            style={styles.add}
                        >
                            <Plus size={22} color={t.text} />
                        </Pressable>
                    ) : null
                }
            />
            <ConnectionBanner />
            <SegmentedControl label="Runners section" options={TABS} value={tab} onChange={setTab} />
        </View>
    );

    switch (tab) {
        case "overview":
            return <Overview top={top} onShowRuns={showRuns} />;
        case "runs":
            return <Runs top={top} filters={filters} onFilters={setFilters} />;
        case "usage":
            return <Usage top={top} onShowRuns={showRuns} />;
    }
}

const styles = StyleSheet.create({
    top: { gap: space.md },
    add: { width: 44, height: 44, alignItems: "center", justifyContent: "center" },
});
