import { ApiError, createRequester } from "./socketClient";

type Ack = (res: unknown) => void;

/** A socket whose server side is a function, so a test decides what the server answers. */
function fakeSocket(serverReply: (event: string, args: unknown[], ack: Ack) => void) {
    return {
        emit: (event: string, ...rest: unknown[]) => {
            const ack = rest[rest.length - 1] as Ack;
            serverReply(event, rest.slice(0, -1), ack);
        },
    };
}

describe("createRequester()", () => {
    it("resolves with the server reply when ok", async () => {
        const request = createRequester(fakeSocket((_e, _a, ack) => ack({ ok: true, monitorID: 7 })));

        await expect(request("add", { name: "x" })).resolves.toEqual({ ok: true, monitorID: 7 });
    });

    it("passes the event name and arguments to the server", async () => {
        const seen: unknown[] = [];
        const request = createRequester(
            fakeSocket((event, args, ack) => {
                seen.push(event, ...args);
                ack({ ok: true });
            })
        );

        await request("pauseMonitor", 12);

        expect(seen).toEqual(["pauseMonitor", 12]);
    });

    it("rejects with the server message when the reply is not ok", async () => {
        const request = createRequester(fakeSocket((_e, _a, ack) => ack({ ok: false, msg: "Permission denied." })));

        await expect(request("deleteMonitor", 1)).rejects.toMatchObject({
            name: "ApiError",
            message: "Permission denied.",
            code: "server",
        });
    });

    it("rejects with a timeout when the server never answers", async () => {
        const request = createRequester(fakeSocket(() => undefined), { timeoutMs: 20 });

        await expect(request("getMonitor", 1)).rejects.toMatchObject({ code: "timeout" });
    });

    it("ignores a late reply after the timeout", async () => {
        let late: Ack = () => undefined;
        const request = createRequester(
            fakeSocket((_e, _a, ack) => {
                late = ack;
            }),
            { timeoutMs: 10 }
        );

        await expect(request("x")).rejects.toBeInstanceOf(ApiError);
        expect(() => late({ ok: true })).not.toThrow();
    });
});
