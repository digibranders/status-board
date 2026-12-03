import { useLocalSearchParams, useRouter } from "expo-router";
import { Pulse } from "phosphor-react-native";
import { useCallback, useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { useApp } from "@/core/app/useApp";
import { messageOf } from "@/core/errors";
import { applyEdit, isEditableType, loadMonitor, monitorToInput, saveMonitor, type ServerMonitor } from "@/core/monitors/edit";
import type { NewMonitorInput } from "@/core/monitors/factory";
import { MonitorForm } from "@/features/monitors/MonitorForm";
import { MONITOR_TYPES } from "@/features/monitors/types";
import { Button } from "@/ui/Button";
import { EmptyState } from "@/ui/EmptyState";
import { Header } from "@/ui/Header";
import { Screen } from "@/ui/Screen";
import { Skeleton } from "@/ui/Skeleton";
import { Text } from "@/ui/Text";
import { space } from "@/ui/tokens";

export default function EditMonitorScreen() {
    const { id } = useLocalSearchParams<{ id: string }>();
    const monitorId = Number(id);
    const router = useRouter();
    const request = useApp((s) => s.request);

    const [monitor, setMonitor] = useState<ServerMonitor | null>(null);
    const [loadError, setLoadError] = useState<string | null>(null);
    const [attempt, setAttempt] = useState(0);
    const [saveError, setSaveError] = useState<string | null>(null);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        let active = true;
        loadMonitor(request, monitorId)
            .then((loaded) => active && setMonitor(loaded))
            .catch((e: unknown) => active && setLoadError(messageOf(e)));
        return () => {
            active = false;
        };
    }, [request, monitorId, attempt]);

    const retry = useCallback(() => {
        setLoadError(null);
        setAttempt((n) => n + 1);
    }, []);

    const initial = useMemo(() => (monitor && isEditableType(monitor.type) ? monitorToInput(monitor) : null), [monitor]);

    async function save(input: NewMonitorInput) {
        if (!monitor) {
            return;
        }
        setSaveError(null);
        setBusy(true);
        try {
            // The server overwrites every column, so start from the freshest copy and apply only what the user changed
            const fresh = await loadMonitor(request, monitorId);
            await saveMonitor(request, applyEdit(fresh, input, monitor));
            router.back();
        } catch (e) {
            setSaveError(messageOf(e));
        } finally {
            setBusy(false);
        }
    }

    if (loadError) {
        return (
            <Screen scroll edges={["top", "bottom"]}>
                <Header title="Edit monitor" close />
                <View style={styles.stack}>
                    <Text tone="down">{loadError}</Text>
                    <Button variant="secondary" label="Try again" onPress={retry} />
                </View>
            </Screen>
        );
    }

    if (!monitor) {
        return (
            <Screen scroll edges={["top", "bottom"]}>
                <Header title="Edit monitor" close />
                <View style={styles.stack}>
                    <Skeleton height={56} />
                    <Skeleton height={56} />
                    <Skeleton height={56} />
                </View>
            </Screen>
        );
    }

    if (!initial || !isEditableType(monitor.type)) {
        return (
            <Screen scroll edges={["top", "bottom"]}>
                <Header title="Edit monitor" close />
                <EmptyState icon={Pulse} title="This monitor type cannot be edited here" description="Edit it on the web app. You can still pause it from the monitor screen." />
            </Screen>
        );
    }

    const title = MONITOR_TYPES.find((item) => item.type === monitor.type)?.title ?? "";

    return (
        <MonitorForm
            title={`Edit ${title.toLowerCase()} monitor`}
            type={monitor.type}
            close
            submitLabel="Save changes"
            busy={busy}
            error={saveError}
            onSubmit={(input) => void save(input)}
            initial={initial}
        />
    );
}

const styles = StyleSheet.create({
    stack: { gap: space.md, paddingTop: space.lg },
});
