# Status badges

Every monitor can be embedded as an SVG badge. Open a monitor's settings and use the **Badge Link Generator** to build
the URL and preview it. The monitor must be on a published status page for its badges to be visible without logging in.

| Badge                  | URL                                         |
| ---------------------- | ------------------------------------------- |
| Status                 | `/api/badge/<id>/status`                    |
| Uptime                 | `/api/badge/<id>/uptime/<duration>`         |
| Ping                   | `/api/badge/<id>/ping/<duration>`           |
| Average response time  | `/api/badge/<id>/avg-response/<duration>`   |
| Latest response time   | `/api/badge/<id>/response`                  |
| Certificate expiry     | `/api/badge/<id>/cert-exp`                  |

`<duration>` is a number of hours (for example `24`, or `24h`), and defaults to 24 hours.

Query parameters such as `label`, `labelColor`, `color`, `style`, `prefix`, `suffix`, `upLabel`, `downLabel` and
`upColor`/`downColor`/`pendingColor`/`maintenanceColor` customise the result. Badges are cached for five minutes.

```markdown
![Status](https://status.example.com/api/badge/1/status)
```
