import type { MobileRest } from "../api/mobileRest";
import { ApiError } from "../api/socketClient";
import { performAction } from "./perform";

function fakeRest(failWith?: Error, count = 1) {
    const calls: [string, ...unknown[]][] = [];
    const record = async (name: string, ...args: unknown[]): Promise<number> => {
        calls.push([name, ...args]);
        if (failWith) {
            throw failWith;
        }
        return count;
    };
    const rest = {
        acknowledgeSession: (id: number) => record("acknowledgeSession", id),
        snoozeSession: (id: number, minutes: number) => record("snoozeSession", id, minutes),
    } as unknown as MobileRest;
    return { rest, calls };
}

describe("performAction()", () => {
    it.each([2, 0])("acknowledges a session and returns the count %i from the server", async (count) => {
        const { rest, calls } = fakeRest(undefined, count);

        const result = await performAction({ kind: "acknowledge-session", sessionId: 7, route: "/incidents" }, rest);

        expect(result).toBe(count);
        expect(calls).toEqual([["acknowledgeSession", 7]]);
    });

    it("snoozes a session and returns the count from the server", async () => {
        const { rest, calls } = fakeRest(undefined, 3);

        const result = await performAction({ kind: "snooze-session", sessionId: 7, minutes: 60, route: "/incidents" }, rest);

        expect(result).toBe(3);
        expect(calls).toEqual([["snoozeSession", 7, 60]]);
    });

    it.each([{ kind: "open", route: "/incidents" }, { kind: "none" }] as const)("returns null and calls nothing for %j", async (action) => {
        const { rest, calls } = fakeRest();

        expect(await performAction(action, rest)).toBeNull();
        expect(calls).toEqual([]);
    });

    it("lets an error from the server propagate", async () => {
        const { rest } = fakeRest(new ApiError("No such session", "server"));

        await expect(performAction({ kind: "acknowledge-session", sessionId: 7, route: "/incidents" }, rest)).rejects.toMatchObject({
            message: "No such session",
        });
    });
});
