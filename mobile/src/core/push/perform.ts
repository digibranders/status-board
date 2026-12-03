import type { MobileRest } from "../api/mobileRest";
import type { PlannedAction } from "./actions";

/**
 * Carry out a planned action through the REST API. Does nothing for "open" and "none". Throws ApiError on failure.
 * @returns How many incidents the server acknowledged or snoozed, or null when the action called nothing
 */
export async function performAction(action: PlannedAction, rest: MobileRest): Promise<number | null> {
    if (action.kind === "acknowledge-session") {
        return rest.acknowledgeSession(action.sessionId);
    }
    if (action.kind === "snooze-session") {
        return rest.snoozeSession(action.sessionId, action.minutes);
    }
    return null;
}
