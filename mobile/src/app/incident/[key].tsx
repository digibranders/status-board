import { useFocusEffect, useLocalSearchParams, useRouter } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";
import { useApp, usePermissions, useRest } from "@/core/app/useApp";
import type { Delivery, IncidentItem } from "@/core/api/mobileRest";
import { messageOf } from "@/core/errors";
import { getIncidentDetail, incidentHeadline, type IncidentDetail } from "@/core/incidents";
import { SNOOZE_MINUTES } from "@/core/push/actions";
import { latestState } from "@/core/store/monitorState";
import { IncidentDetails } from "@/features/incidents/IncidentDetails";
import { IncidentNote } from "@/features/incidents/IncidentNote";
import { Button } from "@/ui/Button";
import { Card } from "@/ui/Card";
import { formatDuration, parseServerTime, timeAgo } from "@/ui/format";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { StatusDot } from "@/ui/StatusDot";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { space } from "@/ui/tokens";
import { useNow } from "@/ui/useNow";

const DELIVERY_LABEL: Record<Delivery["status"], { text: string; tone: "up" | "down" | "warn" }> = {
    ok: { text: "Delivered", tone: "up" },
    error: { text: "Failed", tone: "down" },
    timeout: { text: "Timed out", tone: "warn" },
};

/** The part of an incident key after the monitor id: when the outage started. */
function startedFromKey(key: string): string {
    return key.slice(key.indexOf("@") + 1);
}

export default function IncidentScreen() {
    const { key } = useLocalSearchParams<{ key: string }>();
    const router = useRouter();
    const rest = useRest();
    const { t } = useTheme();
    const { canRespond } = usePermissions();
    const request = useApp((s) => s.request);
    const outagesVersion = useApp((s) => s.outagesVersion);
    const live = useApp((s) => s.connectionState === "live");
    const now = useNow(1000);
    const monitorState = useApp((s) => s.monitorState);
    const alarmIncident = useApp((s) => s.alarm.incidents.find((i) => i.incidentKey === key));

    const [listed, setListed] = useState<IncidentItem | null>(null);
    const [detail, setDetail] = useState<IncidentDetail | null>(null);
    const [deliveries, setDeliveries] = useState<Delivery[]>([]);
    const [loaded, setLoaded] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [pressed, setPressed] = useState<"acknowledge" | "snooze" | null>(null);
    const [actionError, setActionError] = useState<string | null>(null);

    const monitorId = Number(key.split("@")[0]);
    const monitor = monitorState.monitors[monitorId];

    const load = useCallback(async () => {
        if (!rest) {
            return;
        }
        try {
            setError(null);
            const [page, sent] = await Promise.all([rest.listIncidents({ limit: 100 }), rest.deliveries(key)]);
            setListed(page.incidents.find((i) => i.incidentKey === key) ?? null);
            setDeliveries(sent);
            setLoaded(true);
        } catch (e) {
            setError(messageOf(e));
        }
    }, [rest, key]);

    useFocusEffect(
        useCallback(() => {
            void load();
        }, [load])
    );

    // The basics work over REST, so an old server or a lost socket only leaves the details out
    const loadDetail = useCallback(
        () =>
            getIncidentDetail(request, key)
                .then(setDetail)
                // Keep what is on screen
                .catch(() => undefined),
        [request, key]
    );
    useEffect(() => {
        if (live) {
            void loadDetail();
        }
    }, [live, loadDetail, outagesVersion]);

    const loadedVersion = useRef(outagesVersion);
    useEffect(() => {
        if (loadedVersion.current !== outagesVersion) {
            loadedVersion.current = outagesVersion;
            void load();
        }
    }, [outagesVersion, load]);

    async function press(which: "acknowledge" | "snooze") {
        if (!rest) {
            return;
        }
        setPressed(which);
        setActionError(null);
        try {
            if (which === "acknowledge") {
                await rest.acknowledge(key);
            } else {
                await rest.snooze(key, SNOOZE_MINUTES);
            }
            await Promise.all([load(), loadDetail()]);
        } catch (e) {
            setActionError(messageOf(e));
        } finally {
            setPressed(null);
        }
    }

    // The list has only the newest incidents. Without this one, the detail or the key still names it.
    const incident = detail?.incident ?? listed;
    const startedAt = incident?.startedAt ?? startedFromKey(key);
    const open = incident ? incident.resolvedAt === null : monitor ? latestState(monitorState, monitorId) === "down" : false;
    const slow = incident?.kind === "slow";
    const timeline = detail?.timeline ?? [];
    const start = parseServerTime(startedAt);
    const end = parseServerTime(incident?.resolvedAt) ?? now;
    const duration = start === null ? "" : formatDuration((end - start) / 1000);
    const ackedAt = incident?.ackedAt ?? alarmIncident?.ackedAt ?? null;
    const cause = incident?.cause || alarmIncident?.cause || "";
    const name = incident?.monitorName ?? monitor?.name ?? alarmIncident?.monitorName ?? "Incident";

    return (
        <Screen scroll edges={["top", "bottom"]}>
            <Header title={name} />

            {error ? (
                <View style={styles.block}>
                    <Text tone="down">{error}</Text>
                    <Button variant="secondary" label="Try again" onPress={() => void load()} />
                </View>
            ) : !loaded ? (
                <View style={styles.block}>
                    <Skeleton height={96} />
                    <Skeleton height={72} />
                    <Skeleton height={72} />
                </View>
            ) : (
                <>
                    <Card tint={!open ? undefined : slow ? "warn" : "down"}>
                        <View style={styles.state}>
                            <StatusDot state={!open ? "up" : slow ? "pending" : "down"} />
                            <Text variant="title" weight="medium" tone={!open ? "primary" : slow ? "warn" : "down"} numberOfLines={2} style={styles.stateText}>
                                {incidentHeadline({ kind: incident?.kind, resolvedAt: open ? null : (incident?.resolvedAt ?? "") }, duration)}
                            </Text>
                        </View>
                        {cause ? (
                            <Text variant="caption" mono tone="secondary" numberOfLines={3} style={styles.cause}>
                                {cause}
                            </Text>
                        ) : null}
                        <Text variant="caption" tone="tertiary" style={styles.cause}>
                            Started {timeAgo(startedAt, now)}
                        </Text>
                        {incident?.confirmState === "local" || incident?.confirmState === "confirmed" ? (
                            <Text variant="caption" tone="secondary" style={styles.cause}>
                                {incident.confirmState === "local" ? "Only failing from our server" : "Confirmed from other places"}
                            </Text>
                        ) : null}
                    </Card>

                    {open && !ackedAt && canRespond ? (
                        <View style={styles.buttons}>
                            <Button
                                label="Acknowledge"
                                onPress={() => void press("acknowledge")}
                                loading={pressed === "acknowledge"}
                                disabled={pressed !== null}
                                style={styles.button}
                            />
                            <Button
                                variant="secondary"
                                label="Snooze 1 h"
                                onPress={() => void press("snooze")}
                                loading={pressed === "snooze"}
                                disabled={pressed !== null}
                                style={styles.button}
                            />
                        </View>
                    ) : null}
                    {open && ackedAt ? (
                        <Text variant="caption" tone="secondary" style={styles.cause}>
                            Acknowledged {timeAgo(ackedAt, now)}
                        </Text>
                    ) : null}
                    {actionError ? (
                        <Text variant="caption" tone="down" style={styles.cause}>
                            {actionError}
                        </Text>
                    ) : null}

                    {detail ? <IncidentDetails detail={detail} /> : null}

                    {timeline.length > 0 ? (
                        <>
                            <Text variant="headline" weight="medium" accessibilityRole="header" style={styles.section}>
                                Timeline
                            </Text>
                            {timeline.map((row) => (
                                <View key={row.id} style={[styles.delivery, { borderBottomColor: t.line }]}>
                                    <View style={styles.deliveryTop}>
                                        <Text weight="medium" style={styles.deliveryName}>
                                            {row.label}
                                        </Text>
                                        <Text variant="caption" mono tone="tertiary">
                                            {timeAgo(row.at, now)}
                                        </Text>
                                    </View>
                                    {row.detail && row.mono ? (
                                        <ScrollView horizontal>
                                            <Text variant="caption" mono tone="secondary" selectable>
                                                {row.detail}
                                            </Text>
                                        </ScrollView>
                                    ) : row.detail ? (
                                        <Text variant="caption" tone="secondary" selectable>
                                            {row.detail}
                                        </Text>
                                    ) : null}
                                </View>
                            ))}
                        </>
                    ) : null}
                    {detail && canRespond ? <IncidentNote incidentId={detail.incident.id} onSaved={() => void loadDetail()} /> : null}

                    <Text variant="headline" weight="medium" accessibilityRole="header" style={styles.section}>
                        Alerts sent
                    </Text>
                    {deliveries.length === 0 ? (
                        <Text tone="tertiary">No alerts were sent for this incident.</Text>
                    ) : (
                        deliveries.map((delivery) => {
                            const label = DELIVERY_LABEL[delivery.status];
                            return (
                                <View key={delivery.id} style={[styles.delivery, { borderBottomColor: t.line }]}>
                                    <View style={styles.deliveryTop}>
                                        <Text weight="medium" numberOfLines={1} style={styles.deliveryName}>
                                            {delivery.name}
                                        </Text>
                                        <Text variant="caption" weight="medium" tone={label.tone}>
                                            {label.text}
                                        </Text>
                                        <Text variant="caption" mono tone="tertiary">
                                            {timeAgo(delivery.created_date, now)}
                                        </Text>
                                    </View>
                                    {delivery.status === "error" && delivery.error ? (
                                        <Text variant="caption" tone="down" numberOfLines={2}>
                                            {delivery.error}
                                        </Text>
                                    ) : null}
                                </View>
                            );
                        })
                    )}

                    {monitor ? (
                        <Button
                            variant="secondary"
                            label="Open monitor"
                            onPress={() => router.navigate({ pathname: "/monitor/[id]", params: { id: String(monitorId) } })}
                            style={styles.open}
                        />
                    ) : null}
                </>
            )}
        </Screen>
    );
}

const styles = StyleSheet.create({
    block: { gap: space.md, marginTop: space.md },
    state: { flexDirection: "row", alignItems: "center", gap: space.md },
    stateText: { flex: 1, minWidth: 0 },
    cause: { marginTop: space.sm },
    buttons: { flexDirection: "row", gap: space.sm, marginTop: space.md },
    button: { flex: 1, minWidth: 0, paddingHorizontal: space.sm },
    section: { marginTop: space.xl, marginBottom: space.sm },
    delivery: { gap: 2, minHeight: 56, justifyContent: "center", paddingVertical: space.sm, borderBottomWidth: StyleSheet.hairlineWidth },
    deliveryTop: { flexDirection: "row", alignItems: "center", gap: space.sm },
    deliveryName: { flex: 1, minWidth: 0 },
    open: { marginTop: space.xl },
});
