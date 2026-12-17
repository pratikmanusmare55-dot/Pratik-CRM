# Security and deployment gate

## Current state
This is an **explicit fictional demo**, not a live CRM. Demo is loopback-only. Role selections and viewport restrictions illustrate the intended UX; they are not authentication, authorization or a trusted-device control. No submitted password is accepted, no external account is connected, and no records are persisted from the demo. The server defaults to a locked state and accepts no writes. The approved PDF's security badges and metrics are example content, not evidence of active controls.

## Before enabling production
- Select a managed identity provider with invite-only account enrollment, MFA/passkeys, verified email, account recovery and session revocation. Use secure HttpOnly SameSite cookies and CSRF protection where applicable; never expose service keys in client JavaScript.
- Bind every server request to validated identity, active workspace membership, role, record assignment and device policy. Default deny; implement and review per-resource permissions and database RLS. Browser-side navigation is not a security boundary.
- Owner: desktop + explicitly approved mobile. Partner/employee: enrolled, approved desktop only. A screen width, user-agent, or client-provided flag is insufficient. Use an identity/device trust solution that can attest managed device posture; refuse access until enrollment verifies. Provide explicit revocation and recovery.
- Keep API credentials in host secret storage. Use scoped read/write connectors and narrowly scoped OAuth; never commit real secrets or client credentials to Git.
- Enforce HTTPS at the actual deployment edge, HSTS once HTTPS is operational, strict CSP (remove inline-style allowance through refactoring), origin validation, per-account/IP request limits, and validated inputs; test authorization and object access on all endpoints.
- Separate repository/code from business data. Store credentials in a proper secrets manager and records in the database; no client data in Git, frontend bundle, public hosting or logs.
- Establish signed webhook verification, replay protection, idempotency, throttling, connector revocation and least-privilege OAuth. Website publishing requires owner approval and scoped publishing integration; it is not linked yet.
- Backups, restore drills, encrypted database/storage, retention/deletion policy, protected audit trails, dependency scanning and an independent security review before real data is added.
- Audit log events must be written server-side, protected from user edits; log neither passwords nor tokens.
- Verify the new repo stays private; enable account MFA, least-privilege repo access and available branch protection. Private Git is a code access boundary, not app authentication.

## Permission plan (subject to owner approval)
Owner: all modules and permissions, including finance, security, integrations, team roles, and website publishing.
Partner: assigned inquiry/client/project/task operations, calendar, team directory, restricted reports. No admin settings, credential management, financial totals, or role changes by default.
Employee: assigned work and limited client/project details, own profile and task updates. No finance, team administration, website edits or integration secrets.
Every record and foreign key must be scoped to the workspace. Employee/partner access to records must be server-filtered down to assignments. Demo rows are fictional and not an enforcement test.

## Release checklist
- [ ] Identity provider and MFA configured
- [ ] Server authorization + workspace and assignment tests
- [ ] Managed trusted-device checks tested including spoofed device input and revoked sessions
- [ ] Database migration applied in a staging environment and policies audited
- [ ] Server-side validation, CSRF/rate limits, secret storage, webhook checks
- [ ] Hosting/TLS, backups and restore test
- [ ] Browser layout/accessibility tests for all target viewport sizes
- [ ] Independent security verification and owner sign-off

## v0.2 runtime update
The previous section documents the original locked demo and planned controls. The new runtime implements provider-mediated login, mandatory AAL2 checks, server-side session cookies, owner device code redemption/revocation, signed managed-device assertions, API membership and assignment policies, input validation, optimistic concurrency, signed webhook ingress and SQL audit/automation triggers. See DEPLOYMENT.md for the current setup.

Important verification limitations: runtime tests use fake provider/store implementations; no real Supabase project or PostgreSQL runtime has applied the migration. Production remains disabled by default. Browser render/accessibility tests and independent security validation remain required. The service-role database key is powerful; it is restricted to the app host, no direct client grants, and the dedicated project must not be shared with unrelated services. App-level permission enforcement is required for every endpoint. Device assertions need a real attested gateway, not just a signed claim produced by an untrusted client. Rate limits and session state are single-process; for multi-instance operation migrate to shared state. No system can be guaranteed unhackable.

## v0.3 update
A separate loopback-only fictional persistent SQLite preview allows testing actual data mutations, workflows, file reads and writes, finance constraints and role scoping without cloud credentials. It is never a provider for live mode. The backend rejects preview sign-in outside explicit preview mode; the preview route is not deployable. Only local fictional records belong in .sandbox, which is ignored by Git. Production-mode private image upload checks sizes and MIME/signature, serves attachment downloads through owner authorization, and uses a private bucket; actual storage RLS/bucket tests remain mandatory. Google OAuth secrets are server-only; snapshot and calendar actions need explicit owner confirmation. Provider adapter tests are mocked; real migration, browser visual checks and live provider tests remain release gates.


## v0.4 update
Related-file endpoints enforce parent-record role and assignment scope, immutable record identity, validated kinds, version checks, attachment signatures, and restrictions on editing another member's items. Financial documents remain owner-only; each invoice ledger uses one currency. Workflow actions are fixed local operations (no arbitrary code, HTTP, or credential execution). Team invitations and scheduler are opt-in; sessions are revocable on this server instance. Role changes and deactivation invalidate local sessions; MFA/device checks continue to run on protected requests. Do not enable real SMTP invitations or anonymous file policies without testing. Server-side session state is single-process; multi-instance revocation requires a shared session store. No absolute security guarantee is claimed. See QA.md for verification scope and remaining risks.
