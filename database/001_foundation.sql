-- Proposed PostgreSQL schema. Not applied to any live database.
-- Deliberately deny client access until identity mapping, membership policies and device enforcement are reviewed.
BEGIN;
CREATE SCHEMA IF NOT EXISTS crm;
REVOKE ALL ON SCHEMA crm FROM PUBLIC;
CREATE TYPE crm.member_role AS ENUM ('owner','partner','employee');
CREATE TYPE crm.inquiry_status AS ENUM ('new','contacted','qualified','proposal_sent','converted','lost');
CREATE TYPE crm.project_status AS ENUM ('planning','in_progress','under_review','completed','on_hold','cancelled');
CREATE TABLE crm.workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK(length(name) BETWEEN 1 AND 200),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE crm.members (
  workspace_id uuid REFERENCES crm.workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL, -- external authenticated subject; adapter not configured
  role crm.member_role NOT NULL,
  active boolean NOT NULL DEFAULT false,
  PRIMARY KEY(workspace_id,user_id)
);
CREATE TABLE crm.trusted_devices (
  workspace_id uuid NOT NULL,
  user_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  device_class text NOT NULL CHECK(device_class IN ('desktop','mobile')),
  verification_reference text NOT NULL,
  approved_at timestamptz,
  revoked_at timestamptz,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,user_id) REFERENCES crm.members(workspace_id,user_id)
);
CREATE TABLE crm.inquiries (
  workspace_id uuid NOT NULL REFERENCES crm.workspaces(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reference bigint GENERATED ALWAYS AS IDENTITY,
  company text NOT NULL,
  contact_name text NOT NULL,
  contact_email text,
  phone text,
  service text NOT NULL,
  source text,
  estimated_budget_minor bigint CHECK(estimated_budget_minor>=0),
  currency char(3) NOT NULL DEFAULT 'USD',
  status crm.inquiry_status NOT NULL DEFAULT 'new',
  assigned_user uuid,
  follow_up_at timestamptz,
  requirements text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,reference),
  FOREIGN KEY(workspace_id,assigned_user) REFERENCES crm.members(workspace_id,user_id)
);
CREATE TABLE crm.clients (
  workspace_id uuid NOT NULL REFERENCES crm.workspaces(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reference bigint GENERATED ALWAYS AS IDENTITY,
  inquiry_id uuid,
  company text NOT NULL,
  contact_name text,
  contact_email text,
  country text,
  timezone text,
  active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,reference),
  FOREIGN KEY(workspace_id,inquiry_id) REFERENCES crm.inquiries(workspace_id,id)
);
CREATE TABLE crm.projects (
  workspace_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reference bigint GENERATED ALWAYS AS IDENTITY,
  client_id uuid NOT NULL,
  name text NOT NULL,
  status crm.project_status NOT NULL DEFAULT 'planning',
  manager_id uuid,
  value_minor bigint CHECK(value_minor>=0),
  currency char(3) NOT NULL DEFAULT 'USD',
  start_date date,
  due_date date,
  scope text,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,reference),
  FOREIGN KEY(workspace_id,client_id) REFERENCES crm.clients(workspace_id,id),
  FOREIGN KEY(workspace_id,manager_id) REFERENCES crm.members(workspace_id,user_id),
  CHECK(due_date IS NULL OR start_date IS NULL OR due_date>=start_date)
);
CREATE TABLE crm.tasks (
  workspace_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reference bigint GENERATED ALWAYS AS IDENTITY,
  project_id uuid NOT NULL,
  assignee_id uuid,
  title text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('planning','pending','in_progress','under_review','completed','cancelled')),
  due_at timestamptz,
  description text,
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,reference),
  FOREIGN KEY(workspace_id,project_id) REFERENCES crm.projects(workspace_id,id),
  FOREIGN KEY(workspace_id,assignee_id) REFERENCES crm.members(workspace_id,user_id)
);
CREATE TABLE crm.invoices (
  workspace_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  reference bigint GENERATED ALWAYS AS IDENTITY,
  project_id uuid NOT NULL,
  total_minor bigint NOT NULL CHECK(total_minor>=0),
  currency char(3) NOT NULL,
  issued_on date NOT NULL,
  due_on date NOT NULL CHECK(due_on>=issued_on),
  PRIMARY KEY(workspace_id,id),
  UNIQUE(workspace_id,reference),
  FOREIGN KEY(workspace_id,project_id) REFERENCES crm.projects(workspace_id,id)
);
CREATE TABLE crm.payments (
  workspace_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  invoice_id uuid NOT NULL,
  amount_minor bigint NOT NULL CHECK(amount_minor>0),
  currency char(3) NOT NULL,
  received_at timestamptz NOT NULL,
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,invoice_id) REFERENCES crm.invoices(workspace_id,id)
);
CREATE TABLE crm.audit_events (
  workspace_id uuid NOT NULL REFERENCES crm.workspaces(id),
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  actor_id uuid,
  action text NOT NULL,
  target_type text,
  target_id uuid,
  outcome text NOT NULL,
  occurred_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,actor_id) REFERENCES crm.members(workspace_id,user_id)
);
CREATE TABLE crm.notifications (
  workspace_id uuid NOT NULL,
  id uuid NOT NULL DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  title text NOT NULL,
  read_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(workspace_id,id),
  FOREIGN KEY(workspace_id,user_id) REFERENCES crm.members(workspace_id,user_id)
);
CREATE INDEX ON crm.inquiries(workspace_id,status);
CREATE INDEX ON crm.projects(workspace_id,client_id);
CREATE INDEX ON crm.tasks(workspace_id,assignee_id);
CREATE INDEX ON crm.audit_events(workspace_id,occurred_at DESC);
DO $$
DECLARE t text;
BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname='crm' LOOP
    EXECUTE format('ALTER TABLE crm.%I ENABLE ROW LEVEL SECURITY',t);
    EXECUTE format('ALTER TABLE crm.%I FORCE ROW LEVEL SECURITY',t);
    EXECUTE format('REVOKE ALL ON crm.%I FROM PUBLIC',t);
  END LOOP;
END $$;
-- No policies or application grants yet: fail closed for ordinary non-owner roles.
-- Production must use a non-owner, non-BYPASSRLS role with reviewed policies.
COMMIT;
