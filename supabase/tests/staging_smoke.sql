BEGIN;
-- Fictional UUID fixtures, rolled back even if all assertions pass.
INSERT INTO auth.users(id,email) VALUES ('6b8be99d-b36a-4b54-ae42-91b71ec99919','staging-fixture@example.invalid');
INSERT INTO public.crm_workspaces(id,name) VALUES ('20124cc4-695b-4a4a-a8bc-dcceeb9b8241','Staging fixture'),('20124cc4-695b-4a4a-a8bc-dcceeb9b8242','Other fixture');
INSERT INTO public.crm_members(workspace_id,user_id,display_name,role,active) VALUES
('20124cc4-695b-4a4a-a8bc-dcceeb9b8241','6b8be99d-b36a-4b54-ae42-91b71ec99919','Fixture','owner',true),
('20124cc4-695b-4a4a-a8bc-dcceeb9b8242','6b8be99d-b36a-4b54-ae42-91b71ec99919','Fixture','owner',true);
SET LOCAL ROLE service_role;
DO $$
DECLARE w uuid:='20124cc4-695b-4a4a-a8bc-dcceeb9b8241'; w2 uuid:='20124cc4-695b-4a4a-a8bc-dcceeb9b8242'; u uuid:='6b8be99d-b36a-4b54-ae42-91b71ec99919'; i uuid; client uuid; project uuid; inv uuid; first_result jsonb; second_result jsonb;
BEGIN
 INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by,assigned_user) VALUES(w,'workflows','{"name":"Test rule","status":"Enabled","trigger":"Inquiry created","action":"Create notification"}',u,u,u);
 first_result:=public.crm_ingest_inquiry(w,'{"company":"Fixture","contact":"Test","status":"New"}','fixture-unique');
 second_result:=public.crm_ingest_inquiry(w,'{"company":"Fixture","contact":"Test","status":"New"}','fixture-unique');
 IF first_result IS DISTINCT FROM second_result THEN RAISE EXCEPTION 'deduplication failed'; END IF;
 i:=(first_result->>'id')::uuid;
 IF (SELECT count(*) FROM public.crm_records WHERE workspace_id=w AND module='notifications')<>1 THEN RAISE EXCEPTION 'automation failed'; END IF;
 first_result:=public.crm_convert_inquiry(w,i,u,1); client:=(first_result->>'id')::uuid;
 IF (SELECT payload->>'status' FROM public.crm_records WHERE id=i)<>'Converted' THEN RAISE EXCEPTION 'conversion failed'; END IF;
 IF (public.crm_convert_inquiry(w,i,u,1)->>'id')::uuid IS DISTINCT FROM client THEN RAISE EXCEPTION 'conversion idempotency failed'; END IF;
 BEGIN
  INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by) VALUES(w2,'projects',jsonb_build_object('clientId',client,'name','Cross scope'),u,u);
  RAISE SQLSTATE 'PT001' USING MESSAGE='cross-scope link accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE '%Invalid scoped reference%' THEN RAISE; END IF; END;
 INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by) VALUES(w,'projects',jsonb_build_object('clientId',client,'name','Fixture','status','In progress'),u,u) RETURNING id INTO project;
 INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by) VALUES(w,'invoices',jsonb_build_object('projectId',project,'status','Issued','amount',10000,'currency','INR'),u,u) RETURNING id INTO inv;
 INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by) VALUES(w,'payments',jsonb_build_object('invoiceId',inv,'amount',5000,'currency','INR'),u,u);
 BEGIN
  INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by) VALUES(w,'payments',jsonb_build_object('invoiceId',inv,'amount',6000,'currency','INR'),u,u);
  RAISE SQLSTATE 'PT001' USING MESSAGE='overpayment accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE '%exceeds outstanding balance%' THEN RAISE; END IF; END;
 BEGIN
  INSERT INTO public.crm_records(workspace_id,module,payload,created_by,updated_by) VALUES(w,'payments',jsonb_build_object('invoiceId',inv,'amount',100,'currency','USD'),u,u);
  RAISE SQLSTATE 'PT001' USING MESSAGE='wrong currency accepted';
 EXCEPTION WHEN raise_exception THEN IF SQLERRM NOT LIKE '%currency mismatch%' THEN RAISE; END IF; END;
 INSERT INTO public.crm_record_items(workspace_id,parent_id,parent_module,kind,payload,actor_id,updated_by) VALUES(w,project,'projects','milestone','{"title":"Fixture"}',u,u);
 IF NOT EXISTS(SELECT 1 FROM public.crm_audit WHERE workspace_id=w AND action='related_item_created') THEN RAISE EXCEPTION 'related item audit failed'; END IF;
 INSERT INTO public.crm_device_codes(workspace_id,user_id,code_hash,expires_at) VALUES(w,u,repeat('a',64),now()+interval '5 minutes');
 IF NOT public.crm_redeem_device(w,u,repeat('a',64),repeat('b',64),'Fixture') THEN RAISE EXCEPTION 'device redemption failed'; END IF;
 IF public.crm_redeem_device(w,u,repeat('a',64),repeat('c',64),'Fixture') THEN RAISE EXCEPTION 'replayed code accepted'; END IF;
END $$;
RESET ROLE;
ROLLBACK;
SELECT 'PASS: fictional transaction rolled back; ingress deduplication, workflow, conversion, isolation, ledger, related item audit and device replay checks' AS result;