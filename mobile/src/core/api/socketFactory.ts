import { io } from "socket.io-client";
import type { SocketLike } from "./connection";

/**
 * Create the socket for a signed in user. The session token goes in the handshake because a phone has no cookie jar
 * the websocket can rely on. Websocket only: long polling would add a round trip and needs cookies.
 */
export function createSocket(serverUrl: string, token: string): SocketLike {
    return io(serverUrl, {
        auth: { token },
        transports: ["websocket"],
        autoConnect: false,
        reconnection: true,
        reconnectionDelay: 1000,
        reconnectionDelayMax: 10_000,
    });
}
