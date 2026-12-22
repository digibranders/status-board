import { useRouter, type Href } from "expo-router";
import { Bug, CaretRight, HardDrives, Pulse, type Icon } from "phosphor-react-native";
import { useState } from "react";
import { Image, Pressable, StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { evidenceRows, screenshotUrl, type IncidentDetail } from "@/core/incidents";
import { errorRoute, incidentRoute } from "@/core/push/actions";
import { Pairs } from "@/features/errors/Details";
import { Section } from "@/features/errors/Section";
import { CodeBlock } from "@/features/errors/CodeBlock";
import { Text } from "@/ui/Text";
import { useTheme } from "@/ui/theme";
import { radius, space } from "@/ui/tokens";

/** What the check saw, what else happened at the same time, and how to fix it. */
export function IncidentDetails({ detail }: { detail: IncidentDetail }) {
    const { evidence, serverEvents, runbook, statusPages, similar } = detail;
    const rows = evidenceRows(evidence);
    return (
        <>
            {runbook ? (
                <Section title="Runbook">
                    <Text selectable>{runbook}</Text>
                </Section>
            ) : null}
            <Section title="What the check saw">
                {rows.length > 0 ? <Pairs pairs={rows} mono /> : null}
                {evidence?.body ? <CodeBlock title="Start of the response" code={evidence.body} /> : null}
                {rows.length === 0 && !evidence?.body && !evidence?.screenshot ? <Text tone="tertiary">Nothing was recorded for this incident.</Text> : null}
                <Screenshot detail={detail} />
            </Section>
            {serverEvents.map((event) =>
                event.log ? (
                    <Section key={event.id} title="Last log lines">
                        <CodeBlock title={`${event.detail} on ${event.serverName}`} code={event.log} />
                    </Section>
                ) : null
            )}
            <SameTime detail={detail} />
            <Section title="Facts">
                <Pairs
                    pairs={[
                        { name: "Incidents in the last 30 days", value: String(similar) },
                        ...(statusPages.length > 0 ? [{ name: "Status pages", value: statusPages.map((page) => page.title).join(", ") }] : []),
                    ]}
                />
            </Section>
        </>
    );
}

function Screenshot({ detail }: { detail: IncidentDetail }) {
    const { t } = useTheme();
    const session = useApp((s) => s.session);
    const limited = useApp((s) => Boolean(s.access?.brands));
    const [failed, setFailed] = useState(false);
    const [ratio, setRatio] = useState(16 / 9);
    const uri = session && !limited ? screenshotUrl(session.serverUrl, detail.evidence) : null;
    if (!uri || !session) {
        return null;
    }
    return (
        <View style={styles.shot}>
            <Text variant="caption" tone="secondary">
                What the browser saw
            </Text>
            {failed ? (
                <Text tone="tertiary">The screenshot could not be loaded. You can see it in the web app.</Text>
            ) : (
                <Image
                    accessible
                    accessibilityLabel="Screenshot of the page during the failed check"
                    source={{ uri, headers: { Authorization: `Bearer ${session.token}` } }}
                    onError={() => setFailed(true)}
                    onLoad={({ nativeEvent: { source } }) => source?.width && source.height && setRatio(source.width / source.height)}
                    resizeMode="contain"
                    style={[styles.image, { aspectRatio: ratio, borderColor: t.line, backgroundColor: t.surface }]}
                />
            )}
        </View>
    );
}

function SameTime({ detail: { nearby, errors, serverEvents } }: { detail: IncidentDetail }) {
    const rows: { key: string; icon: Icon; text: string; note?: string; href?: string }[] = [
        ...nearby.map((other) => ({ key: `o${other.id}`, icon: Pulse, text: other.monitorName, href: incidentRoute(other.incidentKey) })),
        ...errors.map((issue) => ({
            key: `i${issue.id}`,
            icon: Bug,
            text: issue.title,
            note: issue.traced ? "Caused by the failed check" : undefined,
            href: errorRoute(issue.id),
        })),
        ...serverEvents.map((event) => ({ key: `s${event.id}`, icon: HardDrives, text: `${event.serverName}: ${event.detail || event.kind}` })),
    ];
    return (
        <Section title="At the same time">
            {rows.length === 0 ? <Text tone="tertiary">Nothing else changed within 10 minutes.</Text> : null}
            {rows.map(({ key, ...row }) => (
                <NearbyRow key={key} {...row} />
            ))}
        </Section>
    );
}

function NearbyRow({ icon: RowIcon, text, note, href }: { icon: Icon; text: string; note?: string; href?: string }) {
    const { t } = useTheme();
    const router = useRouter();
    return (
        <Pressable accessibilityRole={href ? "link" : "text"} disabled={!href} onPress={() => router.push(href as Href)} style={styles.row}>
            <RowIcon size={20} color={t.textSecondary} />
            <View style={styles.rowText}>
                <Text numberOfLines={2}>{text}</Text>
                {note ? (
                    <Text variant="caption" tone="secondary">
                        {note}
                    </Text>
                ) : null}
            </View>
            {href ? <CaretRight size={16} color={t.textTertiary} /> : null}
        </Pressable>
    );
}

const styles = StyleSheet.create({
    shot: { gap: space.sm },
    image: { width: "100%", borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.control },
    row: { flexDirection: "row", alignItems: "center", gap: space.md, minHeight: 48 },
    rowText: { flex: 1, minWidth: 0, gap: 2 },
});
