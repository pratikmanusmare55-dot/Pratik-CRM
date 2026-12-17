# Supabase staging deployment
Status: dedicated Free project created, Mumbai (ap-south-1), project ref hbyymdggpafcjjgvfyxu.
This is a test database only, not a live CRM. No real users or client records have been inserted.
 
## Migration source of truth
The six files in `supabase/migrations/` match the migration versions applied to staging. The earlier `database/002` through `006` files are historical copies; do not apply both directories, and never run legacy 001 on the runtime schema. New schema work must be committed as a new timestamped migration, tested in isolation, and never edit an applied migration. The native integration compares migration versions, not just names.

## Verified
- Six applied migrations, seven CRM tables with enabled/forced RLS, two private buckets, 15 functions with no anon/authenticated execute permission. Direct table access is revoked from both roles; only the trusted backend can use data operations.
- Fictional rollback-only SQL test: ingress duplicate handling, notification workflow, conversion/idempotency, cross-workspace link denial, ledger overpayment/currency denial, related item audit, one-use device code. Zero fixture rows remained.
- Performance advisor's nine missing foreign key indexes resolved. Unused-index informational findings are expected on an empty database, and RLS no-policy informational findings are intentional (deny direct client access).
- 18 Node regression tests passed in the local test environment. These do not verify actual Auth/MFA HTTP requests or browser layout.

## Native GitHub integration (not yet authorized)
In [Supabase project integrations](https://supabase.com/dashboard/project/hbyymdggpafcjjgvfyxu/settings/integrations), authorize the GitHub app only for the private Pratik-CRM repository. Set working directory `.`, production Git branch `main` (this target project is staging only), enable deploy to production, and leave automatic branching disabled. Do not enable optional paid services. Verify the initial sync succeeds with all six existing migration versions; do not reset the database. The config file contains desired signup restrictions; verify the hosted Auth settings actually match them after synchronization. If the project rejects the config, manually disable signup/anonymous access in the Auth settings and inspect logs before retrying. The integration synchronizes database changes, not the CRM web host. Cloudflare compatibility and setup are separate. Documentation: https://supabase.com/docs/guides/deployment/branching/github-integration

## Not activated
Owner authentication and MFA, managed desktop access, recovery/invites, real storage uploads, external webhooks/Google integration, retention/backup jobs, Cloudflare and live hosting. Keep CRM_ENABLE_LIVE=0. Do not commit real API secrets or client data. Initial login, backup/restore, live HTTP authorization and browser layout must be tested before approving a real launch. No paid plan or production service has been enabled.
