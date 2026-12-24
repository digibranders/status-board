# Servers UI: socket response shapes

The UI is built against these shapes. Task 17 of the phase 1 plan names the events but not the replies, so this file pins them. The backend must match it, or this file is updated in the same change. All replies are `{ok: true, ...}` or `{ok: false, msg}`. Times are seconds since the epoch unless noted. Status is one of `up`, `degraded`, `down`, `unknown`, `maintenance`.

## Reads

`getFleet` (no args) replies:
```
servers: [{ id, name, status, lastSeen, agentVersion,
            cpuPercent, memPercent, diskPercent,        // 0 to 100, null when never reported
            cpuSpark: number[48], memSpark: number[48], // last 24h, percent
            projects: [{ id, name, iconUrl, status, reason, appCount, appsNeedingAttention }] }]
totals:  { online, total, projectsDown, hottest: { serverId, serverName, projectId, projectName, cpuPercent } | null, quiet }
         // hottest: highest average CPU over the last hour, null below 10%; quiet: true when there are readings but none reach 10%
```

`getServer(serverId)` replies:
```
server: { id, name, status, lastSeen, agentVersion, latestAgentVersion, monitorId,
          facts: { hostname, os, kernel, arch, cpu_count, mem_total, uptime_s, reboot_required },
          software: [{ name, version, source }] }       // source: binary, dpkg, docker-image
```

`getServerSeries(serverId, { scope, range })` (scope 0 is the host, -1 unassigned, > 0 project id, <= -3 app scope; -2 is reserved for folded `Other` in stacked replies) replies:
```
resolution: 0|1|2
points: [{ ts, cpu, mem, memTotal, ioRead, ioWrite, netRx, netTx, load1, diskUsed, diskTotal }]  // cpu in millicores, others bytes or bytes per second, null when absent
```

`getServerStacked(serverId, { range, metric, by, projectId })` (metric `cpu` or `mem`, by `project` (default) or `app` with required `projectId`) replies:
```
resolution, series: [{ scope, name, iconUrl, points: [{ ts, value }] }], host: [{ ts, value }],
capacity: { cpuMillicores, memBytes }  // null when unknown
```
`name` is `Other` (scope -2) for the folded/remainder series and `Unassigned` for scope -1 (`iconUrl` is null for both). For `by: "app"`, `series[]` are the project's top 7 apps (at `scope <= -3`, `-(appId + 2)`) plus `Other` (scope -2) and `host` is the project total. Values are millicores or bytes.

`getServerProjects(serverId)` replies:
```
projects: [{ id, name, iconUrl, priority, status, reason, rules, monitorId, errorProjectId, errorProjectName,
             cpu, mem,                // latest millicores and bytes
             cpuServerPct, memServerPct, cpuUsedPct, memUsedPct,
             appCount,
             apps: [{ id, name, url, priority, status, reason, rules, cpu, mem,
                      cpuServerPct, memServerPct, cpuUsedPct, memUsedPct,
                      spark: number[48], restarts24h, oom24h, workloadCount, instanceCount }],
             other: { cpu, mem, cpuServerPct, memServerPct, workloadCount } | null,
             spark: number[48],       // last 24h cpu millicores
             restarts24h, oom24h }]
iconBaseUrl,
unassigned: { cpu, mem, cpuServerPct, memServerPct, cpuUsedPct, memUsedPct, spark: number[48], workloadCount }
hostCpu, hostMem, hostCpuCount, hostMemTotal  // latest host millicores, bytes in use, cpu count, and capacity bytes
```

`getServerProjectEvents(serverId, projectId)` replies:
```
project: { id, name, iconUrl, status, reason, since, monitorId, errorProjectId, errorProjectName, rules,
           cpuServerPct, memServerPct, cpuUsedPct, memUsedPct }
apps: [{ id, name, url, priority, status, reason, rules, cpu, mem,
         cpuServerPct, memServerPct, cpuUsedPct, memUsedPct,
         spark: number[48], restarts24h, oom24h, workloadCount, instanceCount }]
other: { cpu, mem, cpuServerPct, memServerPct, workloadCount } | null
events: [{ id, ts, kind, detail, appId }]    // kind: restart, oom, status, agent_up, agent_down; newest first
workloads: [{ key, kind, name, user, state, cpu, mem, cpuServerPct, memServerPct, required, appId }]   // required false once retired
```

`suggestServerProjects(serverId)` replies `suggestions: [{ name, rules, workloadKeys, apps: [{ name, rules, workloadKeys, instanceCount }] }]`.

`previewServerRules(serverId, rules)` replies `count` and `names` (at most 50 workload names).

## Writes

`addServer({ name })` replies `server: { id, name }` and `token` (shown once).
`renameServer(serverId, name)`, `deleteServer(serverId)`, `rotateServerToken(serverId)` (replies `token`).
`saveServerProject(serverId, { id?, name, rules, errorProjectId?, iconUrl? })` replies `project: { id }` (`rules` may be empty on update when the project has at least one app).
`deleteServerProject(serverId, projectId)`, `reorderServerProjects(serverId, ids)`, `retireServerWorkload(serverId, key)`.
`saveServerApp(serverId, projectId, { id?, name, url?, rules })` replies `app: { id }`.
`deleteServerApp(serverId, projectId, appId)`, `reorderServerApps(serverId, projectId, ids)`.

Push: `serversChanged` with the server id.
