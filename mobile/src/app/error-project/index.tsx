import { useFocusEffect, useRouter } from "expo-router";
import { Bug, Plus } from "phosphor-react-native";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { listProjects } from "@/core/errors/api";
import type { ErrorProject } from "@/core/errors/types";
import { ProjectRow } from "@/features/errors/ProjectRow";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

/** Error projects, one per app. Each row opens its setup guide, which also shows whether events have arrived. */
export default function ProjectsScreen() {
    const { t } = useTheme();
    const router = useRouter();
    const now = useNow();
    const request = useApp((s) => s.request);
    const errorsVersion = useApp((s) => s.errorsVersion);
    const [projects, setProjects] = useState<ErrorProject[] | null>(null);
    const [error, setError] = useState<string | null>(null);
    const [refreshing, setRefreshing] = useState(false);
    // Only the newest request may change the list, as on the issue list
    const latest = useRef(0);

    const load = useCallback(async () => {
        const attempt = ++latest.current;
        try {
            const list = await listProjects(request);
            if (attempt === latest.current) {
                setProjects(list);
                setError(null);
            }
        } catch (e) {
            if (attempt === latest.current) {
                setError(messageOf(e));
            }
        }
    }, [request]);

    // Reload when the screen comes back into view, for example after a project was saved or deleted
    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    // And when the server reports a new event, so "Finish setup" turns into counts without a reload
    const loadedVersion = useRef(errorsVersion);
    useEffect(() => {
        if (loadedVersion.current !== errorsVersion) {
            loadedVersion.current = errorsVersion;
            void load();
        }
    }, [errorsVersion, load]);

    async function refresh() {
        setRefreshing(true);
        await load();
        setRefreshing(false);
    }

    const { isAdmin } = usePermissions();
    const addButton = isAdmin ? (
        <Button
            label="Add project"
            variant="secondary"
            icon={<Plus size={20} color={t.text} />}
            onPress={() => router.push("/error-project/new")}
        />
    ) : null;

    const header = (
        <View style={styles.header}>
            {addButton}
            {error ? (
                <View style={styles.errorBox}>
                    <Text tone="down" variant="caption">
                        {error}
                    </Text>
                    <Button label="Retry" variant="secondary" onPress={() => void load()} />
                </View>
            ) : null}
        </View>
    );

    let empty: ReactNode;
    if (projects === null) {
        empty = error ? undefined : (
            <View style={styles.skeletons}>
                <Skeleton height={72} />
                <Skeleton height={72} />
            </View>
        );
    } else {
        empty = (
            <EmptyState icon={Bug} title="No error projects yet" description="Create a project for each app. Its setup guide shows how to send errors to it." />
        );
    }

    return (
        <Screen padded={false}>
            <Header
                title="Error projects"
                left="menu"
                right={isAdmin ? (
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="Add error project"
                        hitSlop={8}
                        onPress={() => router.push("/error-project/new")}
                        style={[styles.addBtn, { backgroundColor: t.surfaceHigh, borderColor: t.line }]}
                    >
                        <Plus size={19} color={t.text} weight="bold" />
                    </Pressable>
                ) : undefined}
            />
            <FlatList
                data={projects ?? []}
                keyExtractor={(project) => String(project.id)}
                ListHeaderComponent={header}
                ListEmptyComponent={empty}
                refreshing={refreshing}
                onRefresh={() => void refresh()}
                renderItem={({ item }) => (
                    <ProjectRow project={item} now={now} onPress={() => router.push({ pathname: "/error-project/[id]", params: { id: String(item.id) } })} />
                )}
                contentContainerStyle={styles.list}
            />
        </Screen>
    );
}

const styles = StyleSheet.create({
    addBtn: {
        width: 36,
        height: 36,
        borderRadius: radius.control,
        borderWidth: StyleSheet.hairlineWidth,
        alignItems: "center",
        justifyContent: "center",
    },
    list: { paddingHorizontal: space.lg, paddingBottom: space.xxl },
    header: { paddingTop: space.sm, paddingBottom: space.md, gap: space.md },
    errorBox: { gap: space.sm },
    skeletons: { gap: space.sm },
});
