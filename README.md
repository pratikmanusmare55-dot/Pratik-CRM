# Pratik CRM

Private CRM and operations workspace, following the approved 49 desktop screens and five owner mobile screens. **v0.4 development candidate**: database/API integration and functional screen workflows implemented in code. A dedicated Free Supabase staging database is provisioned and its schema and SQL smoke checks passed. Public web hosting is not configured. Browser, real authentication, API and external-provider tests remain release gates. See [staging deployment status](docs/SUPABASE-STAGING.md).

## Preview (zero-cost local demo)

Node.js 22.13 or newer required; no third-party runtime packages.

```sh
npm test
npm run preview
```

Open http://127.0.0.1:4173. The loopback-only persistent preview uses the dynamic CRM UI, fictional identities and SQLite storage in ignored `.sandbox/preview.sqlite`. Select a preview role; no real credentials should be entered. Records, local workflow runs and private image uploads persist across restarts. Delete the ignored local .sandbox directory after stopping the server to reset fictional data. **Never enter real client data in this preview**. It simulates roles and bypasses real MFA/device enrollment only in explicit localhost mode. `npm run demo` remains available for the original visual-reference demo.

## Runtime implementation

`npm start` defaults to locked mode. When a real Supabase project, secure HTTPS host, and owner approval are available, follow [deployment handoff](docs/DEPLOYMENT.md) to configure the real runtime. Do not enable live mode before testing the project and device policy.

- Server-mediated Supabase password authentication, mandatory TOTP verification, HTTP-only Secure SameSite session cookies, membership checks, exact-origin mutation checks and owner device approval/revocation. Session state is in memory (single-instance development deployment, re-sign-in after restart).
- Owner full workspace scope; partner and employee assignment-scoped APIs. Non-owner live access is **denied** unless a separately configured verified-device gateway proves a managed desktop. The browser cannot prove device class by viewport.
- Real record API: inquiries, atomic inquiry-to-client conversion, clients, projects, tasks, calendar, invoices, payments, expenses, team payouts, CMS drafts, portfolio, reviews, private media images and HTTPS URLs, workflows, activity, integration metadata, notifications, support and settings. Validation, workspace-scoped references, optimistic record versioning and audit events.
- Dynamic dashboard, record forms, detail views, search, filter, pagination, export, boards, calendar, finance cash-flow summaries, role directory, profile, security devices, audit and mobile navigation. All screens are represented in the design manifest; real UI intentionally shows empty/or derived data rather than fake metrics.
- Local database workflow triggers: configurable conditions, event and due-date rules, notification/follow-up actions, idempotent run logs, manual checks and retry. Optional scheduler is disabled by default. Signed, deduplicated website inquiry ingestion endpoint.
- Private image and PDF attachment storage, Google Sheets snapshot exports and all-day or explicitly time-zoned Google Calendar sync have provider adapters and local/mock tests. Actual Google authorization, real cloud storage, Airtable, website publishing and SMTP are not connected. CMS content is prepared as drafts, not published. Schema smoke tests passed on staging; real REST/MFA provider code still requires HTTP integration tests.

## v0.4 modules and verification

- Inquiry/client/project/task detail tabs: activity, private attachments, notes/comments, project milestones, linked records, checklists.
- Date-filtered role dashboards and reports, task-based delivery progress, currency-isolated USD/INR cash movement, invoice balances and selectable-text operational invoice/receipt PDFs. PDFs use built-in Latin fonts and abbreviated long text; review before sending. They are not certified tax invoices or accounting reports.
- Team email invitations (disabled until real provider configuration), inactive-by-default membership, profile preferences, single-instance session revocation, workspace currency and time-zone settings. Employee project value and client billing-address fields are withheld from API responses.
- Website draft content editor/preview and review-ready JSON export; no public publishing, automated review verification, real email sending, or external account linking.
- Tested in local preview against fictional data and mocked providers; see [QA and release gates](docs/QA.md). No public web deployment executed.

## Project structure
- `public/screens/`: 54 approved reference screen fragments + role sidebars.
- `public/app.js`: original safe demo; `public/live.js`: dynamic real-data UI; `public/model.js`: field schema and role routes.
- `server.mjs`, `lib/`: HTTP, session, validation, managed device assertion, Supabase provider/data adapter.
- `supabase/migrations/`: canonical timestamped staging migrations; `database/`: historical SQL reference only. Never execute both migration locations.
- `scripts/bootstrap-owner.mjs`: offline initial owner enrollment SQL generator.
- `test/`: automated route, auth, scoped permission, persistent SQLite, private image, finance, mock Google, device, webhook and production-lock tests. Staging SQL smoke checks passed; real API behavior still requires verification.
- `docs/SECURITY.md`, `docs/DEPLOYMENT.md`: release gates and handoff.

No real credentials, financial data or client data should be committed. Prefer separate runtime hosting, not GitHub Pages.
