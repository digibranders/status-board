import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { listUpdates, type UpdateHistory } from "@/core/pages/api";
import { updateStateLabel } from "@/core/pages/overview";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatDay } from "@/ui/format";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";
import { FollowUps } from "./FollowUps";

/** Earlier updates of a page. `version` changes when the page was loaded again. */
export function PastUpdates({ slug, currentId, version }: { slug: string; /** The update already shown at the top */ currentId?: number; version: number | null }) {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const now = useNow();
    const [history, setHistory] = useState<UpdateHistory | null>(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        if (!live) {
            return undefined;
        }
        let active = true;
        listUpdates(request, slug)
            .then((result) => {
                if (active) {
                    setHistory(result);
                    setError(null);
                }
            })
            .catch((e: unknown) => active && setError(messageOf(e)));
        return () => {
            active = false;
        };
    }, [request, live, slug, version]);

    async function loadMore(cursor: string | null) {
        setBusy(true);
        setError(null);
        try {
            const older = await listUpdates(request, slug, cursor);
            setHistory((shown) => ({ ...older, incidents: [...(shown?.incidents ?? []), ...older.incidents] }));
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    const past = (history?.incidents ?? []).filter(({ id }) => id !== currentId);
    if (past.length === 0 && !history?.hasMore && !error) {
        return null;
    }
    return (
        <View style={styles.list}>
            <Text variant="caption" tone="secondary">
                Past updates
            </Text>
            {past.map((update) => (
                <Card key={update.id} style={styles.update}>
                    <Text variant="caption" tone="secondary">
                        {updateStateLabel(update)}
                        {update.createdDate ? `, ${formatDay(update.createdDate)}` : ""}
                    </Text>
                    <Text variant="headline" weight="medium">
                        {update.title}
                    </Text>
                    <FollowUps items={update.updates ?? []} now={now} />
                    <Text selectable>{update.content}</Text>
                </Card>
            ))}
            {error ? (
                <Text variant="caption" tone="down">
                    {error}
                </Text>
            ) : null}
            {history?.hasMore ? <Button label="Load more" variant="secondary" loading={busy} onPress={() => void loadMore(history.nextCursor)} /> : null}
        </View>
    );
}

const styles = StyleSheet.create({
    list: { gap: space.sm },
    update: { gap: space.sm },
});
