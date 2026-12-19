# Servers UI: socket response shapes

The UI is built against these shapes. Task 17 of the phase 1 plan names the events but not the replies, so this file pins them. The backend must match it, or this file is updated in the same change. All replies are `{ok: true, ...}` or `{ok: false, msg}`. Times are seconds since the epoch unless noted. Status is one of `up`, `degraded`, `down`, `unknown`, `maintenance`.

## Reads

`getFleet` (no args) replies:
```
servers: [{ id, name, status, lastSeen, agentVersion,
            cpuPercent, memPercent, diskPercent,        // 0 to 100, null when never reported
            cpuSpark: number[48], memSpark: number[48], // last 24h, percent
            projects: [{ id, name, status, reason, iconUrl }] }]
totals:  { online, total, projectsDown, hottest: { serverId, serverName, projectId, projectName, cpuPercent } | null }
```

`getServer(serverId)` replies:
```
server: { id, name, status, lastSeen, agentVersion, latestAgentVersion, monitorId,
          facts: { hostname, os, kernel, arch, cpu_count, mem_total, uptime_s, reboot_required },
          software: [{ name, version, source }] }       // source: binary, dpkg, docker-image
```

`getServerSeries(serverId, { scope, range })` (scope 0 is the host, -1 unassigned, else a project id) replies:
```
resolution: 0|1|2
points: [{ ts, cpu, mem, memTotal, ioRead, ioWrite, netRx, netTx, load1, diskUsed, diskTotal }]  // cpu in millicores, others bytes or bytes per second, null when absent
```

`getServerStacked(serverId, { range, metric })` (metric `cpu` or `mem`) replies:
```
resolution, series: [{ scope, name, iconUrl, points: [{ ts, value }] }], host: [{ ts, value }]
```
`name` is `Other` for the folded series and `Unassigned` for scope -1. `iconUrl` is null for `Other` and `Unassigned`. Values are millicores or bytes.

`getServerProjects(serverId)` replies:
```
projects: [{ id, name, priority, status, reason, iconUrl, rules, monitorId, errorProjectId, errorProjectName,
             cpu, mem,                // latest millicores and bytes
             spark: number[48],       // last 24h cpu millicores
             restarts24h, oom24h }]
unassigned: { cpu, mem, spark: number[48], workloadCount }
hostCpu, hostCpuCount                 // latest host millicores and cpu count, for share bars
iconBaseUrl                           // base address for suggested project icons
```

`getServerProjectEvents(serverId, projectId)` replies:
```
project: { id, name, status, reason, since, iconUrl, monitorId, errorProjectId, errorProjectName, rules }
events: [{ id, ts, kind, detail }]    // kind: restart, oom, status, agent_up, agent_down; newest first
workloads: [{ key, kind, name, user, state, cpu, mem, required }]   // required false once retired
```

`suggestServerProjects(serverId)` replies `suggestions: [{ name, rules, workloadKeys }]`.

`previewServerRules(serverId, rules)` replies `count` and `names` (at most 50 workload names).

## Writes

`addServer({ name })` replies `server: { id, name }` and `token` (shown once).
`renameServer(serverId, name)`, `deleteServer(serverId)`, `rotateServerToken(serverId)` (replies `token`).
`saveServerProject(serverId, { id?, name, iconUrl?, rules, errorProjectId? })` replies `project: { id }`. An empty string for `iconUrl` clears it.
`deleteServerProject(serverId, projectId)`, `reorderServerProjects(serverId, ids)`, `retireServerWorkload(serverId, key)`.

Push: `serversChanged` with the server id.
