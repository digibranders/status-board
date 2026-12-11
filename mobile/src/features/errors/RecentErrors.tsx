import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { listIssues } from "@/core/errors/api";
import type { Issue } from "@/core/errors/types";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";
import { IssueRow } from "./IssueRow";
import { RECENT_ERRORS_COUNT, recentErrorsFilter } from "./projectLogic";

/**
 * The unresolved errors of the projects linked to a monitor, from the last day. It renders nothing when there are none,
 * and also when the server cannot answer (an older server does not know the event), so the monitor screen stays as it was.
 */
export function RecentErrors({ monitorId }: { monitorId: number }) {
    const router = useRouter();
    const now = useNow();
    const request = useApp((s) => s.request);
    const errorsVersion = useApp((s) => s.errorsVersion);
    const [issues, setIssues] = useState<Issue[]>([]);

    useEffect(() => {
        let active = true;
        listIssues(request, recentErrorsFilter(monitorId))
            .then((result) => active && setIssues(result.issues.slice(0, RECENT_ERRORS_COUNT)))
            .catch(() => active && setIssues([]));
        return () => {
            active = false;
        };
    }, [request, monitorId, errorsVersion]);

    if (issues.length === 0) {
        return null;
    }

    return (
        <View>
            <Text variant="caption" tone="secondary" style={styles.heading}>
                Recent errors
            </Text>
            {issues.map((issue) => (
                <IssueRow
                    key={issue.id}
                    issue={issue}
                    now={now}
                    selecting={false}
                    selected={false}
                    onPress={() => router.push({ pathname: "/error/[id]", params: { id: String(issue.id) } })}
                />
            ))}
        </View>
    );
}

const styles = StyleSheet.create({
    heading: { marginTop: space.xl, marginBottom: space.sm },
});
