# Pratik CRM v0.4 — development verification and release checklist

## Verified locally
- All 54 approved reference-screen definitions and role navigation/route gates (49 desktop, five owner mobile); UI uses the monochrome design system and logo.
- Syntax-checked all JavaScript/ES modules.
- Repeated automated regression suite (18 test cases): authentication and mandatory MFA using mock provider, managed-device assertion signing/replay, assignment access and employee edit restrictions, locked startup, signed webhook freshness/idempotence, actual persistent SQLite CRUD, invoice balance and currency controls, owner-only PDF/attachment download, parent scope and optimistic conflicts, workflow condition filtering, per-day dedup and atomic retry, profile preferences, disabled invitations, session revocation and role-change invalidation, dashboard calculations, mock Google Sheets/calendar adapters.
- Preview is loopback-only, with fictional identities and local storage. No production endpoint or external service has been provisioned.

## Handoff gates — NOT verified in this environment
1. Browser rendering and pixel alignment across every live page, desktop and owner iPhone/mobile; actual browser executable unavailable in the build environment. Static reference checks and API tests do not prove visual fidelity.
2. Run PostgreSQL/Supabase migrations 002–006 on disposable staging; verify SQL triggers, RLS, bucket policies, concurrent writes, RPCs, backup/restore and quotas. SQLite preview and mocks do not validate a real cloud database.
3. Configure real owner identity, TOTP and browser device approval; confirm actual token and session behavior. Test invite/recovery email and password reset before activating them.
4. Configure trusted managed-desktop device gateway (partner/employee denied until verified); verify against spoofing, direct-origin bypass, revocation and actual mobile denial.
5. Connect each selected external service only after owner consent: website signed relay, Sheets, Google Calendar; Gmail, Airtable, automation platforms and live CMS publishing are not connected or implemented as authenticated external adapters in this version.
6. Review invoice/receipt output for business requirements (Latin built-in fonts, abbreviated text, operational rather than tax-certified invoice). Check currency policy and business date/time-zone handling including DST.
7. Choose deployment host and verify TLS, free-tier limits, sleeping/scheduler behavior, retention and backups, monitoring, abuse protection, malware detection and independent security assessment. Sessions and rate limits are process-local; don't use multi-instance hosting without shared state.
8. Owner sign-off with fictional staging data. Do not store real client data until release gates pass.

No claim of 100% production readiness or immunity to attacks. The app remains locked by default; no deployment or paid account has been activated.
