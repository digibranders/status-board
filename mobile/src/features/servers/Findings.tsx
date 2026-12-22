import { useCallback, useEffect, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp, usePermissions } from "@/core/app/useApp";
import { ApiError } from "@/core/api/socketClient";
import { messageOf } from "@/core/errors";
import { findingFix, findingTitle, listFindings, setFinding, type Finding } from "@/core/servers/findings";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatDay } from "@/ui/format";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

/** What the agent found that makes this server less safe. Hidden until the server answers, which older ones never do. */
export function Findings({ serverId }: { serverId: number }) {
    const request = useApp((s) => s.request);
    const version = useApp((s) => s.serversVersion);
    const { canEdit } = usePermissions();
    const [findings, setFindings] = useState<Finding[] | null>(null);
    const [showAccepted, setShowAccepted] = useState(false);
    const [busy, setBusy] = useState<number | null>(null);
    const [error, setError] = useState<string | null>(null);

    const load = useCallback(
        () =>
            listFindings(request, serverId)
                .then((list) => {
                    setFindings(list);
                    setError(null);
                })
                .catch((e: unknown) => {
                    if (e instanceof ApiError && e.code === "server") {
                        setError(messageOf(e));
                    }
                }),
        [request, serverId]
    );
    useEffect(() => {
        void load();
    }, [load, version]);

    async function change(finding: Finding, action: "accept" | "reopen") {
        setBusy(finding.id);
        setError(null);
        try {
            await setFinding(request, serverId, finding.id, action);
            await load();
        } catch (e) {
            setError(messageOf(e));
        } finally {
            setBusy(null);
        }
    }

    if (!findings && !error) {
        return null;
    }
    const open = (findings ?? []).filter(({ state }) => state === "open");
    const accepted = (findings ?? []).filter(({ state }) => state === "accepted");

    return (
        <Card style={styles.card}>
            <Text variant="headline" weight="medium">
                Security
            </Text>
            {findings && open.length === 0 ? <Text tone="secondary">Nothing to fix</Text> : null}
            {open.map((finding) => {
                const urgent = finding.severity === "high";
                return (
                    <View key={finding.id} style={styles.finding}>
                        <View style={styles.severity}>
                            <StatusDot state={urgent ? "down" : "pending"} />
                            <Text variant="caption" weight="medium" tone={urgent ? "down" : "warn"}>
                                {urgent ? "Urgent" : "Fix soon"}
                            </Text>
                            <Text variant="caption" tone="tertiary">
                                Since {formatDay(finding.firstSeen)}
                            </Text>
                        </View>
                        <Text weight="medium">{findingTitle(finding)}</Text>
                        {findingFix(finding.kind) ? (
                            <Text variant="caption" tone="secondary">
                                {findingFix(finding.kind)}
                            </Text>
                        ) : null}
                        {canEdit ? (
                            <Button
                                label="Accept risk"
                                variant="secondary"
                                loading={busy === finding.id}
                                disabled={busy !== null}
                                onPress={() => void change(finding, "accept")}
                            />
                        ) : null}
                    </View>
                );
            })}
            {accepted.length > 0 ? (
                <Button
                    label={showAccepted ? "Hide accepted" : `Accepted (${accepted.length})`}
                    variant="ghost"
                    onPress={() => setShowAccepted((shown) => !shown)}
                />
            ) : null}
            {showAccepted
                ? accepted.map((finding) => (
                      <View key={finding.id} style={styles.finding}>
                          <Text>{findingTitle(finding)}</Text>
                          {canEdit ? (
                              <Button
                                  label="Reopen"
                                  variant="secondary"
                                  loading={busy === finding.id}
                                  disabled={busy !== null}
                                  onPress={() => void change(finding, "reopen")}
                              />
                          ) : null}
                      </View>
                  ))
                : null}
            {error ? (
                <Text variant="caption" tone="down">
                    {error}
                </Text>
            ) : null}
        </Card>
    );
}

const styles = StyleSheet.create({
    card: { gap: space.md },
    finding: { gap: space.xs },
    severity: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
