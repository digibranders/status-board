# Team and roles

The first account owns all data. Other people get their own account and work on the owner's data with a role.

| Role        | Can do                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------ |
| Admin       | Everything, including settings, channels, servers, status page settings, API keys and people                 |
| Member      | Change monitors, maintenance, incidents, status page updates and errors. Sees credentials stored in monitors |
| Viewer      | Read everything except settings, channels and credentials                                                    |
| Notify only | Get alerts on a phone, see monitors and incidents, acknowledge                                               |

A member, viewer or notify-only person can be limited to brands. They then see the monitors, incidents and errors of those brands, and can acknowledge if their role allows it. They cannot change anything else and do not see servers, status pages, maintenance or reports.

## How it is enforced

- `server/team/access.js` decides who someone is: role, owner, and which monitors and error projects their brands contain. That follows the grouping on the Projects page and is cached for a minute.
- `server/team/gate.js` stands in front of every socket event. An event that is not listed for a role is refused, so a new event is closed until someone decides. `test/backend-test/test-team.js` fails when an event is not listed.
- The gate also filters what the server sends: lists are cut to the scope, and credentials are removed for everyone who may not edit.
- API keys, MCP, OAuth and `/metrics` accept admins only.
- A change of role or a removal disconnects the person. Removing also deletes their sessions, phones and OAuth tokens.
- `src/util-access.js` hides links and buttons. It protects nothing by itself.

## Security review, 2026-12-22

Checked: events without a rule, changing your own role or the owner's, an empty brand list becoming "everything", rights kept by an open connection, broadcasts reaching limited people, credentials in lists and answers, login through the API and MCP, secrets in the audit log, and local files through browser steps.

Known limits:

- API keys belong to the workspace. Revoke the keys an admin made when they leave.
- A password written inside a monitor's address (`https://user:pass@host`) is visible to viewers. Use the monitor's authentication fields.
- Members can point a monitor at any address the server can reach, including its private network.
- Changes through the API and MCP are not in the audit log.
- The phone app shows buttons that the server then refuses.
