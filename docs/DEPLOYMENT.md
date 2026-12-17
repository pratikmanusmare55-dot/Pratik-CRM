# Deployment handoff — not executed

No service has been provisioned or billed. No live data or credentials have been added to GitHub. The default server remains locked. Before any external deployment, obtain the owner's approval.

## Owner-only staging (first real connection)
1. Create a new, dedicated Supabase project under the owner's account. Select a free plan only if current quotas/limitations are acceptable for **staging with fictional data**. Disable public signup; create the owner identity through the Auth admin dashboard. Set a strong password; configure recovery SMTP and templates only if approved.
2. Run `database/002_runtime_supabase.sql` in the new project after reviewing it. Do not run 001 as a second runtime database: it is the earlier design reference. The migration and direct API access policy must be integration-tested on a disposable project before real data.
3. Run `node scripts/bootstrap-owner.mjs <owner-auth-user-uuid>` locally. It prints SQL and a private 10-minute one-time device approval code. Execute the SQL exactly once in the project SQL editor just before first login. Save the workspace ID for the host, and keep the plaintext approval code private; never paste it into Git.
4. Confirm the identity provider returns a validated user and verified TOTP assurance. If recovery is enabled, use a recovery email template that supplies the recovery token hash securely; set `CRM_RECOVERY_ENABLED=1` only after testing delivery and token redemption. Password resets do not bypass MFA.
5. Set host environment variables derived from `.env.example` through the host secret UI. Use `SUPABASE_SERVICE_ROLE_KEY` only on the backend; never expose it to frontend or source control. Rotate it if exposed. Set the exact HTTPS origin, `HOST=0.0.0.0` and the host-provided port. Do not point the CRM at a production project for staging.
6. Set `CRM_ENABLE_LIVE=1` only when the above is ready on an approved HTTPS host. Native Node command: `npm start`; build command: `npm test`. No paid service or public application has been created by this repository.
7. Sign in as owner, enroll TOTP, verify, then redeem the approval code. From Security & Devices generate additional short-lived codes to approve another owner browser after MFA. Revocation and expiry are enforced by backend. Approval does not constitute hardware attestation.
8. Run staging checks: auth and recovery; revocation; list/record isolation; direct Supabase access as anonymous and authenticated (must be denied); DB migration/trigger behavior; inquiry conversion and invoice/payment links; webhook deduplication; mobile UI and browser visual alignment. Enable only after owner sign-off.

## Partner/employee managed desktop
By default, both roles are denied live access. They can never gain access by reporting a desktop user-agent or using a large viewport. To enable them, configure a **trusted device posture gateway** outside this app, with desktop enrollment, managed-device attestation, and signed per-request assertions. Canonical contract: RS256 JWS with issuer, audience = app origin, sub = Supabase user UUID, managed=true, device_class=desktop, method and exact path, fresh iat/exp (max 60 s), unique jti. The gateway must strip externally provided assertion headers, issue assertions only from attested desktops, and prevent direct origin bypass. The public key and issuer configure the server verifier. This requires an actual device management / access solution and end-to-end testing. No claim that an ordinary browser cookie proves desktop posture or that the solution is free. Keep both roles disabled until verified.

## Portfolio website inquiry integration
The endpoint `POST /api/webhooks/inquiry` is disabled unless a dedicated random server-side secret (at least 32 characters) is configured. Use the same secret only on a trusted **server-side** portfolio/automation relay, never in website JavaScript. JSON body:
```json
{"id":"unique-submission-id","payload":{"company":"Example","contact":"Example person","email":"person@example.test","service":"Automation","requirements":"Example request"}}
```
Send `x-pratik-timestamp` Unix seconds and `x-pratik-signature: sha256=<hex HMAC-SHA256>`, computed over the timestamp, a dot, and exact raw request bytes. Endpoint allows a 5-minute skew, validates fields, normalizes source/status, and deduplicates the submission ID in the database. Use CAPTCHA/rate limits/consent and validate form on the relay. Retry with stable submission ID. Do not connect portfolio repo until explicitly authorized.

## Other integrations
The CRM stores integration metadata and has in-database workflow triggers. Google Sheets, Calendar, Gmail, Airtable, Make/n8n/Zapier, real SMTP, direct website publishing, private file storage and external communication are **not connected**. Their actual authorization/credentials, provider APIs and runtime tests are separate handoff tasks. No client secrets or credential data may be stored in a record field. Media references are HTTPS links, not cloud file upload.

## Budget and rollout
Git repository and source code require no new subscription. Free-tier service availability, quotas, uptime, data-retention and backup limits must be checked during deployment. A free testing environment is not a production readiness guarantee; do not place live client data there before security review/backup plan. If managed desktop enforcement or suitable production hosting needs a paid service, stop and ask the owner. No charge or deployment is authorized in this development version.
