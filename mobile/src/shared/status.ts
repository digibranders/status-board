/** Heartbeat status codes sent by the Status Board server, the same values as `src/util.ts` in the web app. */
export const DOWN = 0;
export const UP = 1;
export const PENDING = 2;
export const MAINTENANCE = 3;

export type HeartbeatStatus = typeof DOWN | typeof UP | typeof PENDING | typeof MAINTENANCE;
