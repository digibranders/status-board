# Server and project monitoring for Status Board

Date: 2026-12-19. Status: draft for approval.

Marked **[your call]** below are decisions the owner made in conversation. Marked **[my call]** are defaults chosen while writing this and open to change.

## Intent

Today there is no view of how much CPU, memory and disk each VPS uses, nor which project on a VPS is responsible. Status Board already answers "is it up" and "what errors is it throwing". This adds "what is it consuming, and how has that changed", for the whole VPS and for each project on it, in the same place.

The owner's reason, as stated: find the project that is eating a server, fast, and see its history. A VPS may host several projects, and a project may run under Docker, systemd, pm2 or any mix.

## Goals

- A Servers area in Status Board listing every VPS with current CPU, memory, disk, network and load, plus history.
- Per-project resource use and history on each VPS, and a per-project status (up, degraded, down).
- Works for projects run as Docker or Podman containers, systemd units, or pm2 under systemd, and for a project that mixes these.
- The agent is light enough to run on the smallest shared VPS without affecting it.
- A project can be linked to an existing error project and uptime monitor, so one app shows errors, uptime and resources together.
- Server and project down states reuse the existing notifications, status pages and mobile app.
- An inventory of OS, kernel and important software versions per server, including software not tracked in any `package.json`, with end-of-life warnings. **[your call]**
- Security posture checks (patches, SSH, firewall, exposed ports) and intrusion detection signals (suspicious logins, persistence, file changes, miners), raised as findings with severities and alerts. **[your call]**

## Non-goals (phase 1)

- Log shipping or log search. Journald is read only for error counts and crash loops, and that is phase 2.
- Per-project disk usage (cgroups do not report it). Host disk only.
- macOS or Windows hosts. Colima is a Linux VM, so the agent runs inside it, but direct macOS host support is out.
- cgroup v1 hosts. Both known hosts run Ubuntu 24.04 with cgroup v2 (verified on `firstfold-vps`, expected on `oyechats-vps`).
- Threshold alerts such as "disk above 85%" and mobile app screens. Phase 2.
- Process-level or per-request tracing.

## Anti-goals

- The agent must never be the reason a VPS slows down or a service stops. A feature that needs more than the agent limits below is rejected.
- No inbound ports opened on monitored servers.
- No credentials or secrets read from the monitored servers.
- Status Board must not slow down or run out of memory under metric load.

## Constraints

- Status Board runs in one container capped at 1 GB RAM on `oyechats-vps`, with SQLite. Metric storage must stay small.
- The Status Board production deploy procedure is not documented (see CLAUDE.md). Any schema migration needs the data backup first, and a deploy needs the owner's confirmation.
- The repo has two remote branches only, `development` and `main`. Work merges into `development`.
- UI follows `DESIGN_SYSTEM.md`.
- Two hosts known today: `oyechats-vps` (Docker, plus systemd `social-publisher`) and `firstfold-vps` (systemd only, services under several Linux users, no Docker).

## Approaches considered

1. **Small Go agent, cgroup-first.** One static binary, about 10 to 20 MB RAM, no Docker socket needed. Reads cgroup v2 and `/proc`. Sees restarts and OOM kills. One more codebase to maintain.
2. **Node agent.** Shares the language of Status Board. Needs Node on every VPS and uses roughly 3 to 5 times the RAM.
3. **Wrap an existing tool** (Beszel, OpenTelemetry Collector). Fastest start, but no project grouping, heavier in the OpenTelemetry case, and the design would bend to the tool.

**Chosen: 1, in Go [your call].** Rust was weighed against Go. It would save about 10 MB of RAM, which does not matter on 16 GB hosts, and costs development speed and ready-made cgroup libraries.

A Beszel test was run on `oyechats-vps` to confirm the problem is real. Beszel is not part of this design.

## Design

### Overview

```
VPS: agent (Go) --HTTPS push, gzip, ~30s--> Status Board ingest --> SQLite
     reads cgroup v2, /proc,                      |-- Servers UI + history
     Docker API (optional)                        |-- project status -> monitors, alerts, mobile
                                                  '-- linked error project
```

### Agent [your call: push over HTTPS, Go, cgroup-first]

- Runs as a systemd service under its own unprivileged user, read-only, with `MemoryMax=40M` and `CPUQuota=10%` [my call on the numbers].
- Every 30 seconds [my call] it collects:
  - Host: CPU, load, memory, swap, disk usage and I/O per mounted filesystem, network per interface.
  - Workloads, as a flat list. A workload is one systemd unit, one container, or one process group. Each has kind, name, labels, cgroup path, Linux user, state, restart count, OOM-kill count, CPU, memory, and I/O.
- Systemd units and containers come from cgroups. Container names and labels (such as the compose project) come from the Docker API when its socket is readable, and from the cgroup path alone when it is not. The no-socket mode is the default [my call], since a Docker socket is root-equivalent.
- Processes outside any dedicated cgroup (for example pm2 started from a login session) are grouped by Linux user and command line.
- Sends one gzip JSON batch per interval with a sequence number and timestamps. It buffers up to about one hour on disk if Status Board is unreachable, then sends the backlog in order.
- Network per workload is available for Docker containers. For systemd units it needs `IPAccounting=yes` on the unit, so it is reported only when present [my call].

### Ingest on Status Board

- New endpoint under `/api/`, modelled on the existing error ingest (`server/routers/error-ingest-router.js`, `server/errors/ingest.js`).
- Auth with a per-server token. Only a hash is stored, as with `error_project.token_hash`.
- Validates and caps payload size, rate limits per token, and is idempotent on (server, timestamp) so a replayed backlog does not duplicate rows.
- Records agent version, hostname, OS and last-seen time on the server row.

### Projects

- A project is a named group of rules on one server: compose project label, unit name pattern, Linux user, or command-line pattern. A project can combine rules, so it can span Docker and systemd.
- Grouping happens on the server at ingest time, so changing rules needs no agent update [my call]. A rule change applies from then on; history is not regrouped retroactively.
- The UI suggests groups from what the agent sees (compose labels, unit prefixes such as `firstfold-*`) and the owner confirms or edits.
- Workloads that match no project are shown as "Unassigned" so nothing hides.
- A project may link to an existing error project and an existing monitor.
- **Overlaps [my call]:** projects on a server have a user-set priority order. A workload belongs to the first project whose rules match it, and is counted once. Host total therefore equals the sum of all projects plus Unassigned, and the UI can show totals that add up.
- **Shared cgroups [my call]:** a workload is one cgroup. Several apps under one process manager unit (for example several pm2 apps under one pm2 daemon) show as one workload. Per-process attribution is out of scope for phase 1. Neither known host runs pm2 today (checked 2026-12-19), so no current project is affected. If one is added later, per-process attribution moves to phase 2 with its own CPU and memory budget for the agent.

### Status

- **Required workloads [my call]:** every rule means "this must be running", on by default and switchable off per rule. A stopped container or deleted unit has no cgroup and is not reported, so Status Board keeps a registry of workloads it has seen per server, with first and last seen times. A project is down when a registered, matching workload is absent from the latest report. A project whose rules have never matched anything shows as unknown, not down. A workload the owner retires is removed from the registry in the UI.
- Project status is derived from the matched workloads: down if a required unit or container is not running, degraded on a restart loop (more than 3 restarts in 10 minutes [my call]) or any new OOM kill, up otherwise.
- The server is marked down when its agent has been silent for 3 intervals [my call]. This is the dead-man check, and projects on it show as unknown, not down.
- Status writes heartbeats into a monitor linked to the project, so alerts, status pages and the mobile app work without new plumbing. Exact mechanics (a new monitor type versus feeding a push monitor) are left to the builder.

### Storage

- Series per server: one host series, one per project, one "unassigned". Per project: CPU, memory, I/O, and network where available. The latest list of individual workloads is kept as a current snapshot only, not as history [my call], to cap size.
- Retention [my call]: 30-second data for 48 hours, 5-minute averages for 30 days, hourly for 1 year. A job in `server/jobs/` rolls up and deletes, next to the existing `clear-old-data.js`.
- Rough estimate: 10 servers with about 15 series each at 30 seconds is on the order of tens of MB for the raw window. To be confirmed once real data exists. Writes are batched per ingest and use the existing SQLite settings.
- If scale passes what SQLite handles comfortably, the stated path is moving metrics to a time-series database, which is out of scope here.

### UI

- `Servers` page: one card per VPS with status, CPU, memory, disk, last seen, and project count.
- Server detail: history charts for host CPU, memory, disk, network and load, with a range picker, then a grid of project cards.
- Project detail: resource history, status, current workload list, restart and OOM events, and links to the linked monitor and error project.
- Uses the existing chart library and design tokens. The UI work invokes the design skill at implementation time.

### Install

- Servers are added in the UI, which shows a token and a one-line install command, plus a Docker compose snippet for container-based installs.
- The install script creates the unprivileged user and the systemd unit with the limits above. Status Board serves the agent binary itself so install does not depend on an outside release host [my call].
- The agent reports its version, and the UI flags outdated agents.
- **Build [my call]:** both known hosts are x86_64 with cgroup v2 (checked 2026-12-19). The build produces linux/amd64 and linux/arm64 static binaries, so an ARM host works later. A Go build stage in the Status Board Dockerfile compiles them into the image, which Status Board then serves. This changes the production build path, so the first deploy of it needs the owner's confirmation and a data backup, per CLAUDE.md.

### Access [my call]

- Servers, projects and tokens belong to the owner user, the same way `error_project` is scoped by `user_id`. Every new socket and API path checks the signed-in user. Only admins can add servers, edit projects or rotate tokens.
- Phase 1 never shows hostnames, resource numbers or workload names on public status pages. A status page may show a project's up or down state through its linked monitor only.

### Security

- Token scoped to ingest only for one server. Rotatable and revocable in the UI.
- Agent has no inbound listener and runs read-only as a non-root user with only the group access it needs for optional features.
- Ingest treats all agent data as untrusted: validated, length-capped, and never rendered unescaped.

## Security posture, versions and intrusion detection

This section was added at the owner's request after the first design review. Everything here is **[your call]** as scope and **[my call]** as detail.

### Honest limits

- This is detection, not prevention, and not a guarantee. It helps notice common compromises quickly. It does not replace patching, a firewall or backups, and the UI labels it as a detection aid.
- A root-level attacker can tamper with anything on the same machine, including this agent. Two things reduce that: findings are pushed to Status Board immediately and stored there, so past findings cannot be erased locally, and a silent agent is itself a down alert.
- It is not an antivirus and does not hook the kernel (no eBPF or per-syscall tracing). It uses periodic checks and existing logs. Delay is about one minute for fast checks and up to one hour for slow ones.

### Privilege split

The main agent stays unprivileged. A second component, the audit job, runs as root, read-only, as a systemd service with `Nice=19`, idle I/O priority and a small CPU quota [my call: 5%]. It writes findings and facts to one JSON file that the main agent forwards. It makes no network connections and changes nothing on the host.

### Versions inventory

- OS and release, kernel, uptime, reboot required, and architecture.
- Versions of software that matters and is not in the code: nginx, PostgreSQL, Docker and containerd, Node, Python, OpenSSL, sshd, and every Docker image tag in use.
- Status Board checks versions against public end-of-life dates (endoflife.date) and raises "support ends in N days" findings. Only product name and version leave the server's data [my call]. If the owner prefers no outside lookups, it can be switched off and the inventory still works.

### Posture checks (hourly)

- Pending security updates, reboot required, unattended-upgrades on or off.
- SSH effective settings (root login, password auth, forwarding), firewall state, fail2ban running and recent bans.
- Listening ports, with a finding when a new port appears. Containers that are privileged or bound to all interfaces.
- Config drift: a changed hardening setting raises a finding until acknowledged.

### Intrusion detection signals

Fast checks, about every 60 seconds:
- SSH logins: success from a new IP or user, root login, many failures followed by success.
- New listening port, and new or changed `authorized_keys`, new users, new UID 0 accounts, sudoers changes.
- Processes running from `/tmp`, `/dev/shm` or a deleted binary, and any sustained high CPU from a process outside every project (the most common sign of a miner on a VPS).

Slow checks, hourly:
- Persistence points: new or changed systemd units, cron entries, `ld.so.preload`, `rc.local`, shell profile files.
- File integrity: hashes of a default critical set (SSH config, `passwd`, `sudoers*`, sshd binary, nginx config, systemd unit directories), plus package verification (`dpkg --verify`) for installed system files so normal updates are not flagged.
- Existing tools are read, not replaced: `auditd` events, `fail2ban` and ClamAV detections where they are already installed. The owner's hosts already run some of these.

### Findings

- Each finding has a severity (critical, high, medium, info), the server, what was seen, when, and a plain "what to check" note.
- Lifecycle: open, acknowledged, resolved, or accepted as expected. Accepting an expected change updates the baseline so it does not repeat.
- Planned work uses the existing maintenance windows: while a server or project is in maintenance, file-change findings are held and shown as "during maintenance" instead of paging the owner.
- Alerts reuse the existing notification channels and mobile push. Critical findings alert immediately, lower ones go into a daily summary [my call].

### Risks to manage

- False positives are the main failure mode. Defaults favour few, high-signal alerts, baselines are learned per server, and every check can be turned off per server.
- The audit job holds root read access, so it is small, has no network access and no write path other than its own JSON file, and its code is reviewed as security-sensitive.

## Phases

1. Agent, ingest, projects with rules and suggestions, host and project metrics with history, status via linked monitor, Servers UI, install flow, and the versions inventory.
2. Threshold alerts, mobile app screens, journald error counts and crash loops, optional per-project disk for configured paths, the root audit job and the posture checks with findings and alerts.
3. Intrusion detection signals, baselines, accept-as-expected flow and maintenance integration.

## Left to the builder

- Choice of Go libraries and the repo location of the agent (suggested: top-level `agent/`).
- Exact table and index design, migration naming, and rollup SQL.
- How project status writes into the monitor system.
- Wire format details, versioning, and backwards compatibility rules.
- Testing approach: agent collectors against fixture cgroup trees, ingest against recorded payloads, rollup job against synthetic series.

## Housekeeping outside this design

- The Beszel test stack in `/opt/beszel` on `oyechats-vps` is still running and should be removed.
- During that test `AllowTcpForwarding` was changed from `no` to `local` in `/etc/ssh/sshd_config.d/00-oyechats-hardening.conf`. A backup is at `/root/00-oyechats-hardening.conf.bak-20261219` on that server. Revert it when no longer needed.
