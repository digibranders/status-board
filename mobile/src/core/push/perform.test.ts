import type { MobileRest } from "../api/mobileRest";
import { ApiError } from "../api/socketClient";
import { performAction } from "./perform";

function fakeRest(failWith?: Error) {
    const calls: [string, ...unknown[]][] = [];
    const record = async (name: string, ...args: unknown[]): Promise<number> => {
        calls.push([name, ...args]);
        if (failWith) {
            throw failWith;
        }
        return 1;
    };
    const rest = {
        acknowledgeSession: (id: number) => record("acknowledgeSession", id),
        snoozeSession: (id: number, minutes: number) => record("snoozeSession", id, minutes),
    } as unknown as MobileRest;
    return { rest, calls };
}

describe("performAction()", () => {
    it("acknowledges a session", async () => {
        const { rest, calls } = fakeRest();

        await performAction({ kind: "acknowledge-session", sessionId: 7, route: "/incidents" }, rest);

        expect(calls).toEqual([["acknowledgeSession", 7]]);
    });

    it("snoozes a session", async () => {
        const { rest, calls } = fakeRest();

        await performAction({ kind: "snooze-session", sessionId: 7, minutes: 60, route: "/incidents" }, rest);

        expect(calls).toEqual([["snoozeSession", 7, 60]]);
    });

    it.each([{ kind: "open", route: "/incidents" }, { kind: "none" }] as const)("does nothing for %j", async (action) => {
        const { rest, calls } = fakeRest();

        await performAction(action, rest);

        expect(calls).toEqual([]);
    });

    it("lets an error from the server propagate", async () => {
        const { rest } = fakeRest(new ApiError("No such session", "server"));

        await expect(performAction({ kind: "acknowledge-session", sessionId: 7, route: "/incidents" }, rest)).rejects.toMatchObject({
            message: "No such session",
        });
    });
});
