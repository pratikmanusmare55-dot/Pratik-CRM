BEGIN;
ALTER TABLE public.crm_members ADD COLUMN timezone text NOT NULL DEFAULT 'Asia/Kolkata' CHECK(length(timezone)<=100);
ALTER TABLE public.crm_members ADD COLUMN notification_preference text NOT NULL DEFAULT 'In-app' CHECK(notification_preference IN ('In-app','Quiet'));
CREATE UNIQUE INDEX crm_workspace_setting_name ON public.crm_records(workspace_id,(payload->>'name')) WHERE module='settings' AND NOT archived;
COMMIT;
