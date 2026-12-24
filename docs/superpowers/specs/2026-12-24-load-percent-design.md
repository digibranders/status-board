# Load % on servers and runners

Date: 2026-12-24. Status: the approach was approved by the owner in chat. This write-up records what was built, including the changes listed at the end.

## Why

The owner wants one number that says how loaded a machine is. The agent already reports the 1-minute load average and the core count, but the raw figure (`1.42`) means different things on machines with different core counts.

## The number

`load % = load1 / cpu_count * 100`, one decimal, not capped at 100.

| Load % | Tone | Label |
|---|---|---|
| under 70 | ok | none |
| 70 to under 100 | warn | Busy |
| 100 and over | down | Overloaded |

- A server whose agent stopped reporting (status `down`) has no load %.
- No fallback to CPU %: the agent sends no sample at all when it cannot read the load, so every stored sample has one.
- No core count means no load %.

## Where it shows

| Screen | Web | Phone |
|---|---|---|
| Server card | "Load" bar above CPU, Memory, Disk | same |
| Runner machine strip | "Load" bar, plus "Load average" with the raw figure and cores | "Load" bar (the strip uses the server card) |
| Server detail load chart | percent, caption explains 100% | same |

A bar fills to 100% at most. The text beside it shows the real value, such as 150%.

## Approaches

1. **Load per core (picked).** Goes over 100, so it shows work waiting. Uses data already stored.
2. **CPU % alone.** Stops at 100 and hides queuing.
3. **Blend of CPU, memory and disk.** Hard to explain and to check. Memory and disk keep their own bars.

## How

- Server: `loadPercent(load1, cpuCount)` in `server/servers/metrics.js`. `getFleet` adds `loadPercent` to each server, runner machines included. The runner overview keeps sending `load1` and `cpuCount` for the small text.
- Clients: `loadTone(percent)` and, for chart points, `loadPercent(load1, cpuCount)` in `src/util-servers.js` and `mobile/src/core/servers/format.ts`.
- No agent change and no migration.

## Not in scope

- Alerts on load.
- A 100% marker line on the chart: the chart parts have no reference line. The caption says what 100% means.
- Load is a 1-minute average, so a short spike shows about a minute late.

## Changed from the chat proposal

- The CPU % fallback was dropped, for the reason above.
- The server card shows load as a bar row, like CPU, not as a figure beside the server name.
- The chart has no 100% line.
