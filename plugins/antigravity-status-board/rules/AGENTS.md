# Status Board Plugin Rules

When the user asks about production uptime, service outages, SSL/TLS certificate expiry, or application errors tracked in Status Board:
- Use `get_status_overview` to render the interactive Status Board console UI or `get_active_alerts_triage_bundle` for a full diagnostic snapshot.
- Always fetch the full stack trace via `get_error_issue_details` or heartbeat history via `get_monitor_details` before proposing a fix.
- Never assume an issue is fixed without verifying tests pass, and record fix notes or PR links back to Status Board via `add_error_note`.
