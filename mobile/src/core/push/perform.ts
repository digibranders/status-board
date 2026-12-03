import type { MobileRest } from "../api/mobileRest";
import type { PlannedAction } from "./actions";

/** Carry out a planned action through the REST API. Does nothing for "open" and "none". Throws ApiError on failure. */
export async function performAction(action: PlannedAction, rest: MobileRest): Promise<void> {
    if (action.kind === "acknowledge-session") {
        await rest.acknowledgeSession(action.sessionId);
    } else if (action.kind === "snooze-session") {
        await rest.snoozeSession(action.sessionId, action.minutes);
    }
}
