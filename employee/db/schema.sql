-- One shared database, many workspaces. Every table carries workspace_id and row level security checks it.
create type member_role   as enum ('member', 'admin', 'owner');
create type job_state     as enum ('BRIEFED', 'PLANNING', 'EXECUTING', 'WAITING_APPROVAL', 'BLOCKED', 'DONE', 'FAILED', 'CANCELLED');
create type step_kind     as enum ('human', 'model', 'tool');
create type step_status   as enum ('pending', 'running', 'waiting', 'done', 'error');
create type approval_state as enum ('pending', 'approved', 'rejected', 'expired', 'consumed');
create type skill_status  as enum ('proposed', 'active', 'retired');
create type ledger_kind   as enum ('grant', 'reserve', 'settle', 'refund');

create table workspaces (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  -- 1 credit = 1 000 000 micro-credits. Integers only: money never lives in a float.
  balance_micro bigint not null default 0 check (balance_micro >= 0),
  job_cap_micro bigint not null default 20000000,
  created_at timestamptz not null default now()
);
create table members (
  workspace_id uuid not null references workspaces on delete cascade,
  id uuid not null default gen_random_uuid(),
  surface text not null, external_id text not null,          -- slack + U123
  role member_role not null default 'member',
  primary key (workspace_id, id), unique (workspace_id, surface, external_id)
);
create table channels (
  workspace_id uuid not null references workspaces on delete cascade,
  id uuid not null default gen_random_uuid(),
  surface text not null, external_id text not null, name text,
  invited_by uuid, invited_at timestamptz not null default now(), left_at timestamptz,  -- no row or left_at set = the agent does not read it
  primary key (workspace_id, id), unique (workspace_id, surface, external_id)
);
create table installations (                                  -- which Slack team belongs to which workspace
  surface text not null, external_team_id text not null, workspace_id uuid not null references workspaces on delete cascade,
  primary key (surface, external_team_id)
);
create table oauth_connections (
  workspace_id uuid not null references workspaces on delete cascade,
  id uuid not null default gen_random_uuid(),
  connector text not null, account_label text not null default '',
  secret_box bytea not null, key_id text not null,             -- AES-256-GCM, bound to workspace + connector
  scopes text[] not null default '{}', expires_at timestamptz, revoked_at timestamptz,
  created_at timestamptz not null default now(),
  primary key (workspace_id, id)
);
create unique index one_live_connection on oauth_connections (workspace_id, connector) where revoked_at is null;
create table skills (
  workspace_id uuid not null references workspaces on delete cascade,
  id uuid not null default gen_random_uuid(),
  slug text not null, version int not null, status skill_status not null default 'proposed',
  title text not null, when_to_use text not null, body_md text not null,
  tools text[] not null default '{}', source_job_id uuid, tainted boolean not null default false,
  approved_by uuid, created_at timestamptz not null default now(),
  search tsvector generated always as (to_tsvector('simple', title || ' ' || when_to_use)) stored,
  primary key (workspace_id, id), unique (workspace_id, slug, version)
);
create unique index one_active_skill on skills (workspace_id, slug) where status = 'active';
create index skills_search on skills using gin (search);
create table jobs (
  workspace_id uuid not null references workspaces on delete cascade,
  id uuid not null default gen_random_uuid(),
  requested_by uuid not null, surface text not null, channel_id text not null, thread_id text not null,
  goal text not null, state job_state not null default 'BRIEFED', state_reason text,
  plan jsonb, artifacts jsonb not null default '[]', tainted boolean not null default false,
  max_steps int not null default 40, cap_micro bigint not null, spent_micro bigint not null default 0,
  cron text, deadline_at timestamptz, wake_at timestamptz not null default now(),
  lease_id uuid, lease_until timestamptz,
  created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  primary key (workspace_id, id),
  foreign key (workspace_id, requested_by) references members (workspace_id, id)
);
create index jobs_due on jobs (wake_at) where state in ('BRIEFED', 'PLANNING', 'EXECUTING');
create index jobs_thread on jobs (workspace_id, surface, channel_id, thread_id);
create table job_steps (
  workspace_id uuid not null, job_id uuid not null, seq int not null,
  kind step_kind not null, status step_status not null default 'done',
  call_id text, tool text, args jsonb, content jsonb, result_hash text, idempotency_key text,
  created_at timestamptz not null default now(), finished_at timestamptz,
  primary key (workspace_id, job_id, seq),
  foreign key (workspace_id, job_id) references jobs (workspace_id, id) on delete cascade
);
create table approval_requests (
  workspace_id uuid not null, id uuid not null default gen_random_uuid(),
  job_id uuid not null, step_seq int not null,
  tool text not null, args_hash text not null, preview jsonb not null,   -- what the person saw is what may run
  risk text not null, min_role member_role not null, four_eyes boolean not null,
  state approval_state not null default 'pending', expires_at timestamptz not null,
  decided_by uuid, decided_at timestamptz, reason text,
  primary key (workspace_id, id), unique (workspace_id, job_id, step_seq),
  foreign key (workspace_id, job_id) references jobs (workspace_id, id) on delete cascade
);
create table credit_ledger (
  workspace_id uuid not null references workspaces on delete cascade,
  id bigint generated always as identity,
  ref text not null, kind ledger_kind not null, amount_micro bigint not null,
  job_id uuid, meta jsonb not null default '{}', at timestamptz not null default now(),
  primary key (workspace_id, id), unique (workspace_id, ref, kind)
);
create table audit_log (
  workspace_id uuid not null references workspaces on delete cascade,
  id bigint generated always as identity,
  at timestamptz not null default now(), actor text not null, action text not null, target text, meta jsonb not null default '{}',
  primary key (workspace_id, id)
);
create table inbound_events (surface text not null, event_id text not null, at timestamptz not null default now(), primary key (surface, event_id));

-- The application role: no table ownership, no bypass, append-only audit and ledger.
create role sc_app nologin;
grant usage on schema public to sc_app;
grant select, insert, update on members, channels, oauth_connections, skills, jobs, job_steps, approval_requests to sc_app;
grant select, update on workspaces to sc_app;
grant select, insert on credit_ledger, audit_log to sc_app;
do $$ declare t text; begin
  foreach t in array array['members','channels','oauth_connections','skills','jobs','job_steps','approval_requests','credit_ledger','audit_log'] loop
    execute format('alter table %I enable row level security', t);
    execute format('create policy tenant on %I to sc_app using (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid) with check (workspace_id = nullif(current_setting(''app.workspace_id'', true), '''')::uuid)', t);
  end loop;
end $$;
alter table workspaces enable row level security;
create policy tenant on workspaces to sc_app using (id = nullif(current_setting('app.workspace_id', true), '')::uuid);
