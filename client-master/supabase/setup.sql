-- =============================================================
-- Shah Investments - Client Master & DMS : database setup
-- Run this ONCE in Supabase: SQL Editor > New query > paste > Run.
-- Before running, change the email on the last line (staff list)
-- to your own login email.
-- =============================================================

-- ---------- Staff list: only these emails can see any data ----------
create table if not exists public.staff (
  email text primary key,
  full_name text not null default '',
  added_on timestamptz not null default now()
);

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff
    where lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
  );
$$;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to authenticated;

-- ---------- Main tables ----------
create table if not exists public.clients (
  id bigint primary key,
  group_code text not null,
  head_name text not null,
  name text not null,
  pan text not null unique check (pan ~ '^[A-Z]{5}[0-9]{4}[A-Z]$'),
  rm text not null default '',
  mobile text not null default '',
  email text not null default '',
  residence text not null default 'Resident' check (residence in ('Resident', 'NRI')),
  review_months int check (review_months between 1 and 120),
  dob date,
  addresses jsonb not null default '[]',
  reviews jsonb not null default '[]',
  risk_profile jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists clients_group_idx on public.clients (group_code);

create table if not exists public.folders (
  id bigint primary key,
  client_id bigint not null references public.clients (id) on delete cascade,
  name text not null,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.documents (
  id bigint primary key,
  client_id bigint not null references public.clients (id) on delete cascade,
  folder_id bigint references public.folders (id) on delete cascade,
  doc_type text not null,
  file_name text not null,
  mime_type text not null default '',
  size_bytes bigint,
  doc_date date,
  storage_path text not null,
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists documents_client_idx on public.documents (client_id);

create table if not exists public.leads (
  id bigint primary key,
  name text not null,
  mobile text not null default '',
  email text not null default '',
  source text not null default '',
  interest text not null default '',
  expected_amount numeric,
  rm text not null default '',
  stage text not null default 'New',
  follow_up date,
  note text not null default '',
  created_on date,
  client_id bigint references public.clients (id) on delete set null,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- kind: 'c' = client, 'l' = lead. ref_id = that client's or lead's id
create table if not exists public.activities (
  id bigint primary key,
  kind text not null check (kind in ('c', 'l')),
  ref_id bigint not null,
  act_type text not null,
  act_date date,
  note text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists activities_ref_idx on public.activities (kind, ref_id);

create table if not exists public.tasks (
  id bigint primary key,
  kind text not null check (kind in ('c', 'l')),
  ref_id bigint not null,
  title text not null,
  due_date date,
  done boolean not null default false,
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists tasks_ref_idx on public.tasks (kind, ref_id);

create table if not exists public.cob_entries (
  id bigint primary key,
  client_id bigint not null references public.clients (id) on delete cascade,
  scheme text not null,
  folio text not null,
  amount numeric,
  arn text not null default '',
  cob_date date,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.research_calls (
  id bigint primary key,
  month text not null,
  category text not null,
  scheme text not null,
  call_type text not null,
  risk_profiles jsonb not null default '[]',
  reason text not null default '',
  published_by text not null default '',
  published_on date,
  updated_at timestamptz not null default now(),
  updated_by text
);

create table if not exists public.settings (
  key text primary key,
  value jsonb,
  updated_at timestamptz not null default now(),
  updated_by text
);

-- ---------- Who changed what, and when ----------
create or replace function public.stamp() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  return new;
end $$;

create table if not exists public.audit_log (
  id bigserial primary key,
  at timestamptz not null default now(),
  by_email text,
  table_name text not null,
  action text not null,
  row_id text,
  old_data jsonb,
  new_data jsonb
);

create or replace function public.audit() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  insert into public.audit_log (by_email, table_name, action, row_id, old_data, new_data)
  values (
    auth.jwt() ->> 'email', tg_table_name, tg_op,
    coalesce(to_jsonb(new) ->> 'id', to_jsonb(new) ->> 'key', to_jsonb(old) ->> 'id', to_jsonb(old) ->> 'key'),
    case when tg_op in ('UPDATE', 'DELETE') then to_jsonb(old) end,
    case when tg_op in ('INSERT', 'UPDATE') then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;

do $$
declare t text;
begin
  foreach t in array array['clients','folders','documents','leads','activities','tasks','cob_entries','research_calls','settings'] loop
    execute format('drop trigger if exists %I_stamp on public.%I', t, t);
    execute format('create trigger %I_stamp before insert or update on public.%I for each row execute function public.stamp()', t, t);
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
    -- Security: only signed-in staff can read or change data
    execute format('alter table public.%I enable row level security', t);
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('create policy staff_all on public.%I for all to authenticated using (public.is_staff()) with check (public.is_staff())', t);
  end loop;
end $$;

alter table public.staff enable row level security;
drop policy if exists staff_read on public.staff;
create policy staff_read on public.staff for select to authenticated using (public.is_staff());

alter table public.audit_log enable row level security;
drop policy if exists audit_read on public.audit_log;
create policy audit_read on public.audit_log for select to authenticated using (public.is_staff());

-- ---------- Lock down helper functions ----------
alter function public.stamp() set search_path = public;
revoke execute on function public.audit() from public, anon, authenticated;
revoke execute on function public.stamp() from public, anon, authenticated;
revoke execute on function public.is_staff() from public, anon;
grant execute on function public.is_staff() to authenticated;

-- ---------- Allow signed-in users to reach the tables (security rules above still apply) ----------
grant usage on schema public to authenticated;
grant select, insert, update, delete on public.clients, public.folders, public.documents, public.leads,
  public.activities, public.tasks, public.cob_entries, public.research_calls, public.settings to authenticated;
grant select on public.staff, public.audit_log to authenticated;
revoke all on public.clients, public.folders, public.documents, public.leads, public.activities, public.tasks,
  public.cob_entries, public.research_calls, public.settings, public.staff, public.audit_log from anon;

-- ---------- Private file storage for documents ----------
insert into storage.buckets (id, name, public, file_size_limit)
values ('documents', 'documents', false, 26214400)
on conflict (id) do nothing;

drop policy if exists "staff read documents" on storage.objects;
drop policy if exists "staff add documents" on storage.objects;
drop policy if exists "staff change documents" on storage.objects;
drop policy if exists "staff delete documents" on storage.objects;
create policy "staff read documents" on storage.objects for select to authenticated using (bucket_id = 'documents' and public.is_staff());
create policy "staff add documents" on storage.objects for insert to authenticated with check (bucket_id = 'documents' and public.is_staff());
create policy "staff change documents" on storage.objects for update to authenticated using (bucket_id = 'documents' and public.is_staff());
create policy "staff delete documents" on storage.objects for delete to authenticated using (bucket_id = 'documents' and public.is_staff());

-- ---------- Add yourself as the first staff member ----------
-- CHANGE THIS EMAIL to the email you will log in with:
insert into public.staff (email, full_name) values ('your-email@example.com', 'Owner')
on conflict (email) do nothing;
