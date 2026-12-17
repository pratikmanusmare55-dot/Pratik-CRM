# Pratik CRM

Private CRM and operations workspace, following the approved 49 desktop screens and five owner mobile screens. **v0.2 development candidate**: database/API integration and functional screen workflows implemented in code. No live Supabase project or hosting has been configured. Browser visual verification, database migration integration testing, external connections and independent security review remain release gates.

## Preview (zero-cost local demo)

Node.js 22 or newer recommended; no third-party runtime packages.

```sh
npm test
npm run demo
```

Open http://127.0.0.1:4173. The loopback-only demo uses the original approved static design references, fictional data and role previews; no credentials or real client data should be entered. Demo record changes are session-only.

## Runtime implementation

`npm start` defaults to locked mode. When a real Supabase project, secure HTTPS host, and owner approval are available, follow [deployment handoff](docs/DEPLOYMENT.md) to configure the real runtime. Do not enable live mode before testing the project and device policy.

- Server-mediated Supabase password authentication, mandatory TOTP verification, HTTP-only Secure SameSite session cookies, membership checks, exact-origin mutation checks and owner device approval/revocation. Session state is in memory (single-instance development deployment, re-sign-in after restart).
- Owner full workspace scope; partner and employee assignment-scoped APIs. Non-owner live access is **denied** unless a separately configured verified-device gateway proves a managed desktop. The browser cannot prove device class by viewport.
- Real record API: inquiries, atomic inquiry-to-client conversion, clients, projects, tasks, calendar, invoices, payments, expenses, team payouts, CMS drafts, portfolio, reviews, media URLs, workflows, activity, integration metadata, notifications, support and settings. Validation, workspace-scoped references, optimistic record versioning and audit events.
- Dynamic dashboard, record forms, detail views, search, filter, pagination, export, boards, calendar, finance cash-flow summaries, role directory, profile, security devices, audit and mobile navigation. All screens are represented in the design manifest; real UI intentionally shows empty/or derived data rather than fake metrics.
- Local database workflow trigger: inquiry created, project/task completed → notification and run log. Signed, deduplicated website inquiry ingestion endpoint.
- External Google, Airtable, website publishing, SMTP, media upload/private storage services not connected. CMS content is prepared as drafts, not published. Database schema and REST/MFA provider code require live staging integration tests.

## Project structure
- `public/screens/`: 54 approved reference screen fragments + role sidebars.
- `public/app.js`: original safe demo; `public/live.js`: dynamic real-data UI; `public/model.js`: field schema and role routes.
- `server.mjs`, `lib/`: HTTP, session, validation, managed device assertion, Supabase provider/data adapter.
- `database/002_runtime_supabase.sql`: runtime migration. `001_foundation.sql`: earlier reference-only design.
- `scripts/bootstrap-owner.mjs`: offline initial owner enrollment SQL generator.
- `test/`: automated route, authentication, scoped permissions, device, webhook and production-lock tests using isolated fake providers.
- `docs/SECURITY.md`, `docs/DEPLOYMENT.md`: release gates and handoff.

No real credentials, financial data or client data should be committed. Prefer separate runtime hosting, not GitHub Pages.
