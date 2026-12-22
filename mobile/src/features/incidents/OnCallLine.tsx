import { useEffect, useState } from "react";
import { useApp } from "@/core/app/useApp";
import { getOnCall, onCallText, type OnCall } from "@/core/oncall";
import { Text } from "@/ui/Text";
import { useNow } from "@/ui/useNow";

/** Who gets the alerts now. It stays away on an old server and for people who may not see the rota. */
export function OnCallLine() {
    const request = useApp((s) => s.request);
    const live = useApp((s) => s.connectionState === "live");
    const [onCall, setOnCall] = useState<OnCall | null>(null);
    const now = useNow();

    useEffect(() => {
        if (!live) {
            return undefined;
        }
        let active = true;
        getOnCall(request)
            .then((answer) => active && setOnCall(answer))
            .catch(() => active && setOnCall(null));
        return () => {
            active = false;
        };
    }, [request, live]);

    return onCall ? <Text tone="secondary">{onCallText(onCall, now)}</Text> : null;
}
