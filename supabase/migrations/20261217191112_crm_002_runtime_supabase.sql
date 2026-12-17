-- Apply in a new Supabase project only after review. 001 is the original design schema;
-- this is the runtime model. No client or authenticated direct table/API grants.
BEGIN;
CREATE TABLE public.crm_workspaces(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),name text NOT NULL);
CREATE TABLE public.crm_members(
 workspace_id uuid REFERENCES public.crm_workspaces(id),user_id uuid REFERENCES auth.users(id),
 display_name text NOT NULL CHECK(length(display_name) BETWEEN 1 AND 150),
 role text NOT NULL CHECK(role IN ('owner','partner','employee')),active boolean NOT NULL DEFAULT false,
 PRIMARY KEY(workspace_id,user_id)
);
CREATE UNIQUE INDEX crm_one_owner ON public.crm_members(workspace_id) WHERE role='owner';
CREATE TABLE public.crm_devices(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL,user_id uuid NOT NULL,
 token_hash text NOT NULL UNIQUE CHECK(length(token_hash)=64),label text NOT NULL,
 created_at timestamptz NOT NULL DEFAULT now(),expires_at timestamptz NOT NULL DEFAULT (now()+interval '30 days'),revoked_at timestamptz,
 FOREIGN KEY(workspace_id,user_id) REFERENCES public.crm_members(workspace_id,user_id)
);
CREATE TABLE public.crm_device_codes(
 workspace_id uuid NOT NULL,user_id uuid NOT NULL,code_hash text PRIMARY KEY CHECK(length(code_hash)=64),
 expires_at timestamptz NOT NULL,FOREIGN KEY(workspace_id,user_id) REFERENCES public.crm_members(workspace_id,user_id)
);
CREATE TABLE public.crm_records(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(),workspace_id uuid NOT NULL REFERENCES public.crm_workspaces(id),
 reference bigint GENERATED ALWAYS AS IDENTITY,module text NOT NULL CHECK(module IN
 ('inquiries','clients','projects','tasks','events','invoices','payments','expenses','teamPayments','pages','portfolio','reviews','media','workflows','runs','integrations','notifications','support','settings')),
 payload jsonb NOT NULL CHECK(jsonb_typeof(payload)='object' AND octet_length(payload::text)<=65536),
 assigned_user uuid,created_by uuid NOT NULL,updated_by uuid NOT NULL,
 external_id text,version integer NOT NULL DEFAULT 1 CHECK(version>0),archived boolean NOT NULL DEFAULT false,
 created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now(),
 FOREIGN KEY(workspace_id,assigned_user) REFERENCES public.crm_members(workspace_id,user_id),
 FOREIGN KEY(workspace_id,created_by) REFERENCES public.crm_members(workspace_id,user_id),
 FOREIGN KEY(workspace_id,updated_by) REFERENCES public.crm_members(workspace_id,user_id)
);
CREATE UNIQUE INDEX crm_inbound_dedup ON public.crm_records(workspace_id,external_id) WHERE external_id IS NOT NULL;
CREATE INDEX crm_record_lookup ON public.crm_records(workspace_id,module,archived,created_at DESC);
CREATE INDEX crm_record_assigned ON public.crm_records(workspace_id,assigned_user,module) WHERE NOT archived;
CREATE UNIQUE INDEX crm_one_client_per_inquiry ON public.crm_records(workspace_id,(payload->>'inquiryId')) WHERE module='clients' AND NOT archived AND payload ? 'inquiryId';
CREATE TABLE public.crm_audit(
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,workspace_id uuid NOT NULL REFERENCES public.crm_workspaces(id),
 actor_id uuid,action text NOT NULL,target text,detail jsonb NOT NULL DEFAULT '{}',created_at timestamptz DEFAULT now(),
 FOREIGN KEY(workspace_id,actor_id) REFERENCES public.crm_members(workspace_id,user_id)
);
CREATE INDEX crm_audit_lookup ON public.crm_audit(workspace_id,created_at DESC);
-- Prevent unscoped and cross-module record references even if application code has a bug.
CREATE FUNCTION public.crm_validate_links() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE k text; m text; v uuid;
BEGIN
 IF NEW.archived THEN RETURN NEW; END IF;
 FOREACH k IN ARRAY ARRAY['inquiryId','clientId','projectId','invoiceId'] LOOP
  IF NEW.payload ? k THEN
   m := CASE k WHEN 'inquiryId' THEN 'inquiries' WHEN 'clientId' THEN 'clients' WHEN 'projectId' THEN 'projects' ELSE 'invoices' END;
   v := (NEW.payload->>k)::uuid;
   IF NOT EXISTS(SELECT 1 FROM public.crm_records WHERE id=v AND workspace_id=NEW.workspace_id AND module=m AND NOT archived) THEN
    RAISE EXCEPTION 'Invalid scoped reference';
   END IF;
  END IF;
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER crm_validate_links_before BEFORE INSERT OR UPDATE ON public.crm_records FOR EACH ROW EXECUTE FUNCTION public.crm_validate_links();
-- Audit record writes with actor and version, never the potentially confidential payload.
CREATE FUNCTION public.crm_record_audit() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE action_name text;
BEGIN
 action_name := CASE WHEN TG_OP='INSERT' THEN 'record_created' WHEN NEW.archived AND NOT OLD.archived THEN 'record_archived' ELSE 'record_updated' END;
 INSERT INTO public.crm_audit(workspace_id,actor_id,action,target,detail)
 VALUES (NEW.workspace_id,NEW.updated_by,action_name,NEW.id::text,jsonb_build_object('module',NEW.module,'version',NEW.version));
 RETURN NEW;
END $$;
CREATE TRIGGER crm_record_audit_after AFTER INSERT OR UPDATE ON public.crm_records FOR EACH ROW EXECUTE FUNCTION public.crm_record_audit();
-- Authenticated, single-use owner device code redemption. Only the private backend can invoke.
CREATE FUNCTION public.crm_redeem_device(p_workspace uuid,p_user uuid,p_code_hash text,p_device_hash text,p_label text)
RETURNS boolean LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE redeemed text;
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.crm_members WHERE workspace_id=p_workspace AND user_id=p_user AND role='owner' AND active) THEN RETURN false; END IF;
 DELETE FROM public.crm_device_codes WHERE workspace_id=p_workspace AND user_id=p_user AND code_hash=p_code_hash AND expires_at>now() RETURNING code_hash INTO redeemed;
 IF redeemed IS NULL THEN RETURN false; END IF;
 INSERT INTO public.crm_devices(workspace_id,user_id,token_hash,label) VALUES(p_workspace,p_user,p_device_hash,p_label);
 RETURN true;
END $$;
CREATE FUNCTION public.crm_has_links(p_workspace uuid,p_id uuid)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog,public AS $$
 SELECT EXISTS(SELECT 1 FROM public.crm_records r WHERE r.workspace_id=p_workspace AND NOT r.archived AND
  (r.payload->>'clientId'=p_id::text OR r.payload->>'inquiryId'=p_id::text OR r.payload->>'projectId'=p_id::text OR r.payload->>'invoiceId'=p_id::text))
$$;
-- Atomic conversion; reference uniqueness and row lock stop duplicate clients.
CREATE FUNCTION public.crm_convert_inquiry(p_workspace uuid,p_inquiry uuid,p_actor uuid,p_version integer)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE r public.crm_records; c public.crm_records; m public.crm_members;
BEGIN
 SELECT * INTO m FROM public.crm_members WHERE workspace_id=p_workspace AND user_id=p_actor AND active;
 SELECT * INTO r FROM public.crm_records WHERE workspace_id=p_workspace AND id=p_inquiry AND module='inquiries' AND NOT archived FOR UPDATE;
 IF m.user_id IS NULL OR m.role NOT IN ('owner','partner') OR r.id IS NULL OR (m.role='partner' AND r.assigned_user IS DISTINCT FROM p_actor) THEN RAISE EXCEPTION 'Access denied'; END IF;
 SELECT * INTO c FROM public.crm_records WHERE workspace_id=p_workspace AND module='clients' AND NOT archived AND payload->>'inquiryId'=p_inquiry::text;
 IF c.id IS NOT NULL THEN RETURN to_jsonb(c); END IF;
 IF r.version<>p_version OR r.payload->>'status'='Lost' THEN RAISE EXCEPTION 'Inquiry not convertible'; END IF;
 INSERT INTO public.crm_records(workspace_id,module,payload,assigned_user,created_by,updated_by)
 VALUES(p_workspace,'clients',jsonb_strip_nulls(jsonb_build_object('company',r.payload->>'company','contact',r.payload->>'contact','email',r.payload->>'email','phone',r.payload->>'phone','inquiryId',r.id,'status','Active')),r.assigned_user,p_actor,p_actor) RETURNING * INTO c;
 UPDATE public.crm_records SET payload=jsonb_set(payload,'{status}','"Converted"'),version=version+1,updated_by=p_actor,updated_at=now() WHERE id=r.id;
 RETURN to_jsonb(c);
END $$;
-- Signed website webhook ingress, deduplicated across retries and server restarts.
CREATE FUNCTION public.crm_ingest_inquiry(p_workspace uuid,p_payload jsonb,p_external_id text)
RETURNS jsonb LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE actor uuid; result_id uuid;
BEGIN
 SELECT user_id INTO actor FROM public.crm_members WHERE workspace_id=p_workspace AND role='owner' AND active;
 IF actor IS NULL THEN RAISE EXCEPTION 'Workspace unavailable'; END IF;
 INSERT INTO public.crm_records(workspace_id,module,payload,assigned_user,created_by,updated_by,external_id)
 VALUES(p_workspace,'inquiries',p_payload,actor,actor,actor,p_external_id)
 ON CONFLICT(workspace_id,external_id) WHERE external_id IS NOT NULL DO NOTHING RETURNING id INTO result_id;
 IF result_id IS NULL THEN SELECT id INTO result_id FROM public.crm_records WHERE workspace_id=p_workspace AND external_id=p_external_id; END IF;
 RETURN jsonb_build_object('accepted',true,'id',result_id);
END $$;
-- Local automation engine: deterministic event -> notification + completion log in same transaction.
CREATE FUNCTION public.crm_run_workflows() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog,public AS $$
DECLARE event_name text; w public.crm_records; target_user uuid;
BEGIN
 IF NEW.archived THEN RETURN NEW; END IF;
 IF TG_OP='INSERT' AND NEW.module='inquiries' THEN event_name:='Inquiry created';
 ELSIF TG_OP='UPDATE' AND NEW.module IN ('projects','tasks') AND NEW.payload->>'status'='Completed' AND OLD.payload->>'status' IS DISTINCT FROM 'Completed' THEN
  event_name:=CASE NEW.module WHEN 'projects' THEN 'Project completed' ELSE 'Task completed' END;
 ELSE RETURN NEW; END IF;
 SELECT user_id INTO target_user FROM public.crm_members WHERE workspace_id=NEW.workspace_id AND role='owner' AND active;
 IF target_user IS NULL THEN RETURN NEW; END IF;
 FOR w IN SELECT * FROM public.crm_records WHERE workspace_id=NEW.workspace_id AND module='workflows' AND NOT archived AND payload->>'trigger'=event_name AND payload->>'status'='Enabled' AND payload->>'action'='Create notification' LOOP
  INSERT INTO public.crm_records(workspace_id,module,payload,assigned_user,created_by,updated_by)
  VALUES(NEW.workspace_id,'notifications',jsonb_build_object('name',w.payload->>'name','category','Automation','status','Unread','details',event_name),target_user,NEW.updated_by,NEW.updated_by),
        (NEW.workspace_id,'runs',jsonb_build_object('name',w.payload->>'name','status','Success','details',event_name),target_user,NEW.updated_by,NEW.updated_by);
 END LOOP;
 RETURN NEW;
END $$;
CREATE TRIGGER crm_run_workflows_after AFTER INSERT OR UPDATE ON public.crm_records FOR EACH ROW WHEN (NEW.module IN ('inquiries','projects','tasks')) EXECUTE FUNCTION public.crm_run_workflows();
-- All direct anonymous/authenticated access remains denied. Only backend service role has table access.
DO $$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['crm_workspaces','crm_members','crm_devices','crm_device_codes','crm_records','crm_audit'] LOOP
  EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE public.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('REVOKE ALL ON public.%I FROM PUBLIC,anon,authenticated',t);
  EXECUTE format('GRANT SELECT,INSERT,UPDATE,DELETE ON public.%I TO service_role',t);
 END LOOP;
END $$;
REVOKE UPDATE,DELETE ON public.crm_audit FROM service_role;
GRANT USAGE,SELECT ON SEQUENCE public.crm_records_reference_seq,public.crm_audit_id_seq TO service_role;
REVOKE ALL ON FUNCTION public.crm_redeem_device(uuid,uuid,text,text,text),public.crm_has_links(uuid,uuid),public.crm_convert_inquiry(uuid,uuid,uuid,integer),public.crm_ingest_inquiry(uuid,jsonb,text),public.crm_validate_links(),public.crm_record_audit(),public.crm_run_workflows() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.crm_redeem_device(uuid,uuid,text,text,text),public.crm_has_links(uuid,uuid),public.crm_convert_inquiry(uuid,uuid,uuid,integer),public.crm_ingest_inquiry(uuid,jsonb,text) TO service_role;
COMMIT;
