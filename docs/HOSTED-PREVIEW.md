# Private hosted UI preview

A private ChatGPT Sites preview was published from the fictional UI code (54 screens) of Pratik CRM at https://pratik-crm-private-preview.memorableheath128.chatgpt.site.

To build the static preview from this repository: `node scripts/build-hosted-preview.mjs` (empty output folder required). It intentionally excludes the live API, real authentication, DB connections and credentials. Demo edits are in-memory only. No real client data may be entered. This hosted preview is not the production CRM and does not automatically track GitHub pushes.

The separate Supabase staging database is already provisioned; no actual web runtime is connected. Production deployment requires the approved runtime host, real Auth/MFA and secure device/session configuration before any actual business data is used. Local visual checks: login screen, owner dashboard and inquiries navigation passed.
