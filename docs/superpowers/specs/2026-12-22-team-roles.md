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

## On call

- Settings, Alert rules holds the rota (admins only). `src/util-oncall.js` works out who is on call, `server/team/oncall.js` turns that into phones.
- The phones of the person on call ring first. Everyone's phones ring after the set number of minutes (1 to 25, 5 by default), and at once when that person has no phone that works.
- A shift is counted in days of 24 hours, so the change-over moves by an hour when the clocks change.
- Email and the other channels are not affected.

## Saved error views

A view on the Errors page belongs to one person, up to 50 each. It goes away with the account.

## Security review, 2026-12-22

Checked: events without a rule, changing your own role or the owner's, an empty brand list becoming "everything", rights kept by an open connection, broadcasts reaching limited people, credentials in lists and answers, login through the API and MCP, secrets in the audit log, and local files through browser steps.

Known limits:

- API keys belong to the workspace. Revoke the keys an admin made when they leave.
- A password written inside a monitor's address (`https://user:pass@host`) is visible to viewers. Use the monitor's authentication fields.
- Members can point a monitor at any address the server can reach, including its private network.
- Changes through the API and MCP are not in the audit log.
- The phone app hides what a role cannot use (`mobile/src/core/access.ts`), but only in versions built after 2026-12-22. Older ones show buttons that the server refuses.
