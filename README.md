# Pratik CRM

Private CRM and operations workspace for Pratik, following the approved 49-page desktop PDF and 5-screen owner mobile design. Version 0.1: development foundation, fictional demo only.

## Run locally

Requires Node.js 20 or newer. No third-party package install is required.

```sh
npm test
npm run demo
```

Open **http://127.0.0.1:4173**. Select a role under **Explore fictional demo**. The login, recovery, MFA and device restriction screens are visual previews, not working authentication. In demo mode, search and table export work on displayed sample rows; core inquiry, client and project create/edit operations are session-only. Use only invented records; changes vanish on refresh/exit. Other action controls give integration-pending feedback, rather than pretending to modify live data.

`npm start` intentionally runs a locked server (503 for app/data routes); production must not be opened until all applicable security release gates are satisfied.

## Structure
- `public/screens/`: 49 desktop and 5 owner mobile screen fragments with original approved visual language and logo; sidebar templates by role.
- `public/app.js`: routed screens, role previews, demo interactions.
- `public/reference.css`, `public/app.css`: approved styling, layout responsiveness and accessibility affordances.
- `server.mjs`: explicit local demo, locked default server, response security headers.
- `database/001_foundation.sql`: proposed PostgreSQL entities and workspace-scoped relationships. Not deployed; deny-by-default until policies and service roles are reviewed.
- `docs/SECURITY.md`: security constraints, trusted-device requirements and release gates.
- `test/`: development smoke and route coverage tests.

## Screen hierarchy
| Module | Desktop screens |
| --- | ---: |
| Authentication and device restriction | 5 |
| Owner / partner / employee dashboard | 3 |
| Inquiries (list, detail, form, pipeline) | 4 |
| Clients | 3 |
| Projects | 4 |
| Tasks | 2 |
| Calendar | 1 |
| Finance | 6 |
| Team | 4 |
| Website CMS | 7 |
| Automation | 2 |
| Reports / Integrations | 2 |
| Account / Settings | 2 |
| Security / Audit | 2 |
| Notifications / Support | 2 |
| **Total** | **49** |

Owner mobile: overview, inquiries, clients, projects and notifications. Navigation is an interactive design reference, not a verified authorization system.

## Remaining stages
1. Configure identity and managed trusted-device enforcement, validate permissions and session policy.
2. Connect a private database, implement authorization, secure APIs, real business records and persistent workflows.
3. Connect portfolio inquiry capture, approved website publishing, mail/calendar, file storage and automation integrations using scoped credentials; do not alter the portfolio repo until approved.
4. Test design and interactions in desktop/mobile browsers, verify security gates, and deploy to approved private app hosting.

No credentials or live client data belong in this repository. Do not deploy the fictional demo publicly.
