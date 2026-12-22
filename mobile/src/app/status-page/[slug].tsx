import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Alert, Share, StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { deleteStatusPage, resolvePageUpdate, unpinPageUpdates } from "@/core/pages/api";
import { pinnedUpdate } from "@/core/pages/overview";
import { PastUpdates } from "@/features/pages/PastUpdates";
import { PageBody } from "@/features/pages/PageBody";
import { usePublicPage } from "@/features/pages/usePublicPage";
import { Button } from "@/ui/Button";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export default function StatusPageScreen() {
    const { slug } = useLocalSearchParams<{ slug: string }>();
    const router = useRouter();
    const request = useApp((s) => s.request);
    const serverUrl = useApp((s) => s.session?.serverUrl ?? "");
    const removeStatusPage = useApp((s) => s.removeStatusPage);
    const { page, beats, loading, refreshing, error, updatedAt, reload } = usePublicPage(slug);

    const { canEdit, isAdmin } = usePermissions();
    const [actionError, setActionError] = useState<string | null>(null);
    const [updateBusy, setUpdateBusy] = useState(false);

    // The forms change the page while this screen is covered, so reload when it comes back
    const firstFocus = useRef(true);
    useFocusEffect(
        useCallback(() => {
            if (firstFocus.current) {
                firstFocus.current = false;
                return;
            }
            void reload();
        }, [reload])
    );

    const link = `${serverUrl}/status/${slug}`;
    const update = page ? pinnedUpdate(page.incidents) : null;

    async function updateAction(action: () => Promise<unknown>) {
        setActionError(null);
        setUpdateBusy(true);
        try {
            await action();
            await reload();
        } catch (e) {
            setActionError(messageOf(e));
        } finally {
            setUpdateBusy(false);
        }
    }

    function editUpdate() {
        if (update) {
            router.push({
                pathname: "/status-form/update",
                params: { slug, id: String(update.id), title: update.title, content: update.content, style: update.style },
            });
        }
    }

    function confirmDelete() {
        Alert.alert("Delete this page?", "The page and its updates are removed. Your monitors are not deleted. This cannot be undone.", [
            { text: "Cancel", style: "cancel" },
            {
                text: "Delete",
                style: "destructive",
                onPress: () => {
                    setActionError(null);
                    deleteStatusPage(request, slug)
                        .then(() => {
                            removeStatusPage(slug);
                            router.back();
                        })
                        .catch((e: unknown) => setActionError(messageOf(e)));
                },
            },
        ]);
    }

    return (
        <Screen scroll edges={["top", "bottom"]} onRefresh={() => void reload()} refreshing={refreshing}>
            <Header title={page?.config.title ?? "Status page"} />
            <View style={styles.content}>
                {loading ? (
                    <>
                        <Skeleton height={64} />
                        <Skeleton height={120} />
                        <Skeleton height={120} />
                    </>
                ) : null}
                {error && !page ? (
                    <>
                        <Text tone="down">{error}</Text>
                        <Button variant="secondary" label="Try again" onPress={() => void reload()} />
                    </>
                ) : null}
                {error && page ? (
                    <Text variant="caption" tone="tertiary">
                        Can&apos;t reach your server. Showing the last data.
                    </Text>
                ) : null}
                {page && beats ? (
                    <PageBody
                        page={page}
                        beats={beats}
                        updatedAt={updatedAt}
                        updateBusy={updateBusy}
                        onFollowUp={() =>
                            update && router.push({ pathname: "/status-form/follow-up", params: { slug, id: String(update.id), title: update.title, state: update.state } })
                        }
                        onEditUpdate={editUpdate}
                        onResolveUpdate={() => update && void updateAction(() => resolvePageUpdate(request, slug, update.id))}
                        onUnpinUpdate={() => void updateAction(() => unpinPageUpdates(request, slug))}
                    />
                ) : null}
                {page ? <PastUpdates slug={slug} currentId={update?.id} version={updatedAt} /> : null}

                <Text variant="caption" tone="secondary">
                    Link
                </Text>
                <Text mono selectable>
                    {link}
                </Text>
                <Button variant="secondary" label="Share link" onPress={() => void Share.share({ message: link }).catch(() => undefined)} />
                {actionError ? (
                    <Text variant="caption" tone="down">
                        {actionError}
                    </Text>
                ) : null}
                {canEdit ? <Button label="Post an update" onPress={() => router.push({ pathname: "/status-form/update", params: { slug } })} /> : null}
                {isAdmin ? <Button variant="secondary" label="Edit page" onPress={() => router.push({ pathname: "/status-form/edit", params: { slug } })} /> : null}
                {isAdmin ? <Button variant="danger" label="Delete page" onPress={confirmDelete} /> : null}
            </View>
        </Screen>
    );
}

const styles = StyleSheet.create({
    content: { gap: space.md, paddingTop: space.md },
});
