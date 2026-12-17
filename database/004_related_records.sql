BEGIN;
CREATE TABLE public.crm_record_items(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
 workspace_id uuid NOT NULL REFERENCES public.crm_workspaces(id),
 parent_id uuid NOT NULL REFERENCES public.crm_records(id),
 parent_module text NOT NULL CHECK(parent_module IN ('inquiries','clients','projects','tasks')),
 kind text NOT NULL CHECK(kind IN ('note','comment','milestone','checklist','attachment')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=65536),
 actor_id uuid NOT NULL,updated_by uuid NOT NULL,
 version integer NOT NULL DEFAULT 1 CHECK(version>0),archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES public.crm_members(workspace_id,user_id),
 FOREIGN KEY(workspace_id,updated_by) REFERENCES public.crm_members(workspace_id,user_id)
);
CREATE INDEX crm_record_items_parent ON public.crm_record_items(workspace_id,parent_id,archived,created_at);
CREATE FUNCTION public.crm_item_guard() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE p public.crm_records;
BEGIN
 SELECT * INTO p FROM public.crm_records WHERE id=NEW.parent_id AND workspace_id=NEW.workspace_id AND module=NEW.parent_module AND NOT archived FOR SHARE;
 IF p.id IS NULL THEN RAISE EXCEPTION 'Invalid parent'; END IF;
 IF (NEW.kind='comment' AND p.module<>'tasks') OR (NEW.kind='checklist' AND p.module<>'tasks') OR (NEW.kind='milestone' AND p.module<>'projects') OR (NEW.kind='note' AND p.module='tasks') THEN RAISE EXCEPTION 'Invalid item kind'; END IF;
 IF TG_OP='UPDATE' AND (NEW.parent_id<>OLD.parent_id OR NEW.kind<>OLD.kind OR NEW.workspace_id<>OLD.workspace_id OR NEW.actor_id<>OLD.actor_id) THEN RAISE EXCEPTION 'Item identity is immutable'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER crm_item_guard_before BEFORE INSERT OR UPDATE ON public.crm_record_items FOR EACH ROW EXECUTE FUNCTION public.crm_item_guard();
CREATE FUNCTION public.crm_item_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
BEGIN
 INSERT INTO public.crm_audit(workspace_id,actor_id,action,target,detail) VALUES(NEW.workspace_id,NEW.updated_by,
 CASE WHEN TG_OP='INSERT' THEN 'related_item_created' WHEN NEW.archived THEN 'related_item_archived' ELSE 'related_item_updated' END,NEW.parent_id::text,jsonb_build_object('kind',NEW.kind,'item_id',NEW.id,'version',NEW.version));
 RETURN NEW;
END $$;
CREATE TRIGGER crm_item_audit_after AFTER INSERT OR UPDATE ON public.crm_record_items FOR EACH ROW EXECUTE FUNCTION public.crm_item_audit();
ALTER TABLE public.crm_record_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crm_record_items FORCE ROW LEVEL SECURITY;
REVOKE ALL ON public.crm_record_items FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.crm_record_items TO service_role;
REVOKE ALL ON FUNCTION public.crm_item_guard(),public.crm_item_audit() FROM PUBLIC,anon,authenticated;
INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('pratik-crm-attachments','pratik-crm-attachments',false,2097152,ARRAY['image/png','image/jpeg','image/webp','application/pdf']) ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN
 IF NOT EXISTS(SELECT 1 FROM storage.buckets WHERE id='pratik-crm-attachments' AND public=false AND file_size_limit=2097152 AND allowed_mime_types @> ARRAY['image/png','image/jpeg','image/webp','application/pdf'] AND cardinality(allowed_mime_types)=4)
 THEN RAISE EXCEPTION 'Attachment storage policy mismatch'; END IF;
END $$;
COMMIT;
