import { useRouter } from "expo-router";
import { Plus } from "phosphor-react-native";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { usePermissions } from "@/core/app/useApp";
import { ConnectionBanner } from "@/features/ConnectionBanner";
import { AllProjectsView } from "@/features/servers/AllProjectsView";
import { Header } from "@/ui/Header";
import { OptionSheet } from "@/ui/OptionSheet";
import { Screen } from "@/ui/Screen";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

type CreateTarget = "server" | "error-project" | "monitor" | "status-page";

const CREATE_OPTIONS: { value: CreateTarget; label: string }[] = [
    { value: "server", label: "Add server (VPS / Docker host)" },
    { value: "error-project", label: "Create error tracking project" },
    { value: "monitor", label: "Add uptime monitor" },
    { value: "status-page", label: "New status page" },
];

export default function ProjectsScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const { canEdit, isAdmin } = usePermissions();
    const [createOpen, setCreateOpen] = useState(false);

    function handleCreate(target: CreateTarget) {
        if (target === "server") {
            router.push("/server/new");
        } else if (target === "error-project") {
            router.push("/error-project/new");
        } else if (target === "monitor") {
            router.push("/monitor/new");
        } else {
            router.push("/status-form/new");
        }
    }

    return (
        <Screen padded={false} edges={["top", "bottom"]}>
            <Header
                title="Projects"
                left="menu"
                right={canEdit ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Create project or resource"
                        hitSlop={8}
                        onPress={() => setCreateOpen(true)}
                        style={[styles.addBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                    >
                        <Plus size={19} color={t.text} weight="bold" />
                    </Pressable>
                ) : undefined}
            />
            <AllProjectsView
                ListTopComponent={
                    <View style={styles.top}>
                        <ConnectionBanner />
                    </View>
                }
            />
            <OptionSheet
                visible={createOpen}
                title="Create new"
                options={isAdmin ? CREATE_OPTIONS : CREATE_OPTIONS.filter(({ value }) => value === "monitor")}
                value={"server" as CreateTarget}
                onSelect={handleCreate}
                onClose={() => setCreateOpen(false)}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    top: { paddingTop: space.xs },
    addBtn: {
        width: 36,
        height: 36,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
});
