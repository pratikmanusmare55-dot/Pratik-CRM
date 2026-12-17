-- Cover foreign keys flagged by the staging performance advisor.
BEGIN;
CREATE INDEX crm_audit_actor_idx ON public.crm_audit(workspace_id,actor_id);
CREATE INDEX crm_device_codes_member_idx ON public.crm_device_codes(workspace_id,user_id);
CREATE INDEX crm_devices_member_idx ON public.crm_devices(workspace_id,user_id);
CREATE INDEX crm_members_auth_user_idx ON public.crm_members(user_id);
CREATE INDEX crm_record_items_parent_fk_idx ON public.crm_record_items(parent_id);
CREATE INDEX crm_record_items_actor_idx ON public.crm_record_items(workspace_id,actor_id);
CREATE INDEX crm_record_items_updater_idx ON public.crm_record_items(workspace_id,updated_by);
CREATE INDEX crm_records_creator_idx ON public.crm_records(workspace_id,created_by);
CREATE INDEX crm_records_updater_idx ON public.crm_records(workspace_id,updated_by);
-- Ledger queries and related record checks grow with transaction volume.
CREATE INDEX crm_payment_invoice_idx ON public.crm_records(workspace_id,(payload->>'invoiceId')) WHERE module='payments' AND NOT archived;
CREATE INDEX crm_audit_target_idx ON public.crm_audit(workspace_id,target,created_at DESC);
COMMIT;
