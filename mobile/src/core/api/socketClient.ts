export type ApiErrorCode = "server" | "timeout" | "unauthorized" | "network";

/** An error with a message that is safe to show to the user and a code the app can branch on. */
export class ApiError extends Error {
    readonly code: ApiErrorCode;

    constructor(message: string, code: ApiErrorCode) {
        super(message);
        this.name = "ApiError";
        this.code = code;
    }
}

/** Every Status Board socket event answers with `{ ok, msg?, ...fields }`. */
export interface ServerReply {
    ok: boolean;
    msg?: string;
    [field: string]: unknown;
}

/** The part of a socket.io client the requester needs, so tests can use a fake. */
export interface AckSocket {
    emit: (event: string, ...args: unknown[]) => void;
}

export type Requester = <T extends ServerReply = ServerReply>(event: string, ...args: unknown[]) => Promise<T>;

/**
 * Turn the server's callback style (`socket.emit(event, ...args, callback)`) into promises.
 * A reply with `ok: false` rejects with the server's message, and a missing reply rejects after the timeout.
 */
export function createRequester(socket: AckSocket, { timeoutMs = 15_000 }: { timeoutMs?: number } = {}): Requester {
    return <T extends ServerReply = ServerReply>(event: string, ...args: unknown[]) =>
        new Promise<T>((resolve, reject) => {
            let settled = false;
            const timer = setTimeout(() => {
                if (!settled) {
                    settled = true;
                    reject(new ApiError("The server did not answer in time", "timeout"));
                }
            }, timeoutMs);

            socket.emit(event, ...args, (reply: T) => {
                if (settled) {
                    return;
                }
                settled = true;
                clearTimeout(timer);
                if (reply && reply.ok === false) {
                    reject(new ApiError(reply.msg ?? "The server refused the request", "server"));
                } else {
                    resolve(reply);
                }
            });
        });
}
