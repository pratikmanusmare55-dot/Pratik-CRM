-- Follow 002_runtime_supabase.sql. Must be reviewed and tested in a disposable Supabase project.
BEGIN;
-- Storage: private image-only bucket. No direct anon/authenticated policies added.
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('pratik-crm-private','pratik-crm-private',false,2097152,ARRAY['image/png','image/jpeg','image/webp'])
ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS (SELECT 1 FROM storage.buckets WHERE id='pratik-crm-private' AND public=false AND file_size_limit=2097152
 AND allowed_mime_types @> ARRAY['image/png','image/jpeg','image/webp'] AND cardinality(allowed_mime_types)=3)
 THEN RAISE EXCEPTION 'Private storage configuration must be reviewed'; END IF;
END $$;
-- Serialize a payment against its invoice. Do not change a historical payment's invoice.
CREATE FUNCTION public.crm_finance_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE inv public.crm_records; paid bigint; amount_value bigint; invoice_ref uuid;
BEGIN
 IF NEW.module='payments' THEN
  IF TG_OP='UPDATE' AND (NEW.payload->>'invoiceId') IS DISTINCT FROM (OLD.payload->>'invoiceId') THEN RAISE EXCEPTION 'Payment invoice is immutable'; END IF;
  invoice_ref:=(NEW.payload->>'invoiceId')::uuid;
  amount_value:=(NEW.payload->>'amount')::bigint;
  SELECT * INTO inv FROM public.crm_records WHERE id=invoice_ref AND workspace_id=NEW.workspace_id AND module='invoices' AND NOT archived FOR UPDATE;
  IF inv.id IS NULL OR inv.payload->>'status' IS DISTINCT FROM 'Issued' OR amount_value IS NULL OR amount_value<=0 THEN RAISE EXCEPTION 'A positive payment requires an issued invoice'; END IF;
  SELECT COALESCE(SUM((payload->>'amount')::bigint),0) INTO paid FROM public.crm_records
   WHERE workspace_id=NEW.workspace_id AND module='payments' AND NOT archived AND payload->>'invoiceId'=invoice_ref::text AND id<>NEW.id;
  IF paid+amount_value>(inv.payload->>'amount')::bigint THEN RAISE EXCEPTION 'Payment exceeds outstanding balance'; END IF;
 ELSIF NEW.module='invoices' AND TG_OP='UPDATE' THEN
  SELECT COALESCE(SUM((payload->>'amount')::bigint),0) INTO paid FROM public.crm_records
   WHERE workspace_id=NEW.workspace_id AND module='payments' AND NOT archived AND payload->>'invoiceId'=NEW.id::text;
  IF paid>0 AND ((NEW.payload->>'amount')::bigint<paid OR NEW.payload->>'status' IS DISTINCT FROM 'Issued' OR NEW.payload->>'projectId' IS DISTINCT FROM OLD.payload->>'projectId' OR NEW.archived)
   THEN RAISE EXCEPTION 'Invoice has recorded payments'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER crm_finance_guard_before BEFORE INSERT OR UPDATE ON public.crm_records FOR EACH ROW WHEN (NEW.module IN ('payments','invoices')) EXECUTE FUNCTION public.crm_finance_guard();
REVOKE ALL ON FUNCTION public.crm_finance_guard() FROM PUBLIC,anon,authenticated;
-- Lock linked row while checking, so a concurrent archive cannot hide a referenced record.
CREATE OR REPLACE FUNCTION public.crm_validate_links() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE k text; m text; v uuid; found_id uuid;
BEGIN
 IF NEW.archived THEN
  IF public.crm_has_links(NEW.workspace_id,NEW.id) THEN RAISE EXCEPTION 'Record has active links'; END IF;
  RETURN NEW;
 END IF;
 FOREACH k IN ARRAY ARRAY['inquiryId','clientId','projectId','invoiceId'] LOOP
  IF NEW.payload ? k THEN
   m:=CASE k WHEN 'inquiryId' THEN 'inquiries' WHEN 'clientId' THEN 'clients' WHEN 'projectId' THEN 'projects' ELSE 'invoices' END;
   v:=(NEW.payload->>k)::uuid;
   SELECT id INTO found_id FROM public.crm_records WHERE id=v AND workspace_id=NEW.workspace_id AND module=m AND NOT archived FOR UPDATE;
   IF found_id IS NULL THEN RAISE EXCEPTION 'Invalid scoped reference'; END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
COMMIT;
