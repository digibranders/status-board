# Maintenance

A maintenance window pauses alerting for the monitors it covers. Monitors under maintenance are shown as such on the
dashboard and on the selected status pages, and no down notifications are sent.

Create one from **Maintenance → Schedule Maintenance**:

1. Give it a title and an optional description (Markdown is supported).
2. Pick the **affected monitors** and the **status pages** that should show the message.
3. Choose a strategy:
   - **Active/Inactive Manually**
   - **Single Maintenance Window**: one start and end date
   - **Cron Expression**: a cron schedule plus a duration
   - **Recurring - Interval**: every N days within a time range
   - **Recurring - Day of Week** and **Recurring - Day of Month**

Times use the timezone set on the maintenance window (default: the server timezone).
