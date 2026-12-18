-- =============================================================
-- Shah Investments - Step 2 of the database:
-- Admin + employees, module permissions, client access (All / RM-wise /
-- Client-wise), SI Docs folders, personal pins, Recycle Bin.
-- Run AFTER setup.sql. Safe to run again.
-- =============================================================

-- ---------- Employees (staff) ----------
alter table public.staff add column if not exists user_id uuid;
alter table public.staff add column if not exists role text not null default 'employee';
alter table public.staff add column if not exists active boolean not null default true;
alter table public.staff add column if not exists perms jsonb not null default '{}';
alter table public.staff add column if not exists client_scope text not null default 'all';
alter table public.staff add column if not exists scope_rms text[] not null default '{}';
alter table public.staff add column if not exists scope_clients bigint[] not null default '{}';
alter table public.staff drop constraint if exists staff_role_chk;
alter table public.staff add constraint staff_role_chk check (role in ('admin', 'employee'));
alter table public.staff drop constraint if exists staff_scope_chk;
alter table public.staff add constraint staff_scope_chk check (client_scope in ('all', 'rm', 'clients'));
-- The first person in the list becomes admin if there is no admin yet
update public.staff set role = 'admin'
where email = (select email from public.staff order by added_on limit 1)
  and not exists (select 1 from public.staff where role = 'admin');

-- ---------- New columns ----------
alter table public.clients add column if not exists created_by text;
alter table public.documents alter column client_id drop not null;
alter table public.documents add column if not exists si_folder_id bigint;
alter table public.documents add column if not exists deleted_at timestamptz;
alter table public.documents add column if not exists deleted_by text;
alter table public.folders add column if not exists deleted_at timestamptz;
alter table public.folders add column if not exists deleted_by text;

-- ---------- Who am I? helper functions (used by the security rules) ----------
create or replace function public.my_email() returns text
language sql stable set search_path = public as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''));
$$;

create or replace function public.is_staff() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where lower(email) = public.my_email() and active);
$$;

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.staff where lower(email) = public.my_email() and active and role = 'admin');
$$;

-- can('clients','add') : module + action permission
create or replace function public.can(m text, a text) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff s
    where lower(s.email) = public.my_email() and s.active
      and (s.role = 'admin' or coalesce((s.perms -> m ->> a)::boolean, false))
  );
$$;

-- Can I see this client? (All / RM-wise / Client-wise, or a client I added myself)
create or replace function public.can_see_client(cid bigint) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.staff s
    where lower(s.email) = public.my_email() and s.active
      and (
        s.role = 'admin' or s.client_scope = 'all'
        or (s.client_scope = 'clients' and cid = any (s.scope_clients))
        or exists (
          select 1 from public.clients c where c.id = cid
            and ((s.client_scope = 'rm' and c.rm = any (s.scope_rms)) or lower(coalesce(c.created_by, '')) = public.my_email())
        )
      )
  );
$$;

revoke all on function public.my_email(), public.is_staff(), public.is_admin(), public.can(text, text), public.can_see_client(bigint) from public, anon;
grant execute on function public.my_email(), public.is_staff(), public.is_admin(), public.can(text, text), public.can_see_client(bigint) to authenticated;

-- remember who created each row
create or replace function public.stamp() returns trigger
language plpgsql set search_path = public as $$
begin
  new.updated_at := now();
  new.updated_by := coalesce(auth.jwt() ->> 'email', new.updated_by);
  if tg_op = 'INSERT' and tg_table_name = 'clients' then
    new.created_by := coalesce(new.created_by, auth.jwt() ->> 'email');
  end if;
  return new;
end $$;
revoke execute on function public.stamp() from public, anon, authenticated;

-- ---------- SI Docs folders (unlimited folders inside folders) ----------
create table if not exists public.si_folders (
  id bigint primary key,
  parent_id bigint references public.si_folders (id) on delete cascade,
  name text not null,
  created_on date default current_date,
  deleted_at timestamptz,
  deleted_by text,
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table public.documents drop constraint if exists documents_si_folder_fk;
alter table public.documents add constraint documents_si_folder_fk foreign key (si_folder_id) references public.si_folders (id) on delete cascade;

alter table public.si_folders add column if not exists created_on date default current_date;

-- ---------- Personal pins ----------
create table if not exists public.pins (
  id bigint primary key,
  owner text not null default lower(coalesce(auth.jwt() ->> 'email', '')),
  kind text not null check (kind in ('si', 'g', 'c', 'f')),
  ref text not null,
  label text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text
);

-- ---------- Triggers on the new tables ----------
do $$
declare t text;
begin
  foreach t in array array['si_folders', 'pins'] loop
    execute format('drop trigger if exists %I_stamp on public.%I', t, t);
    execute format('create trigger %I_stamp before insert or update on public.%I for each row execute function public.stamp()', t, t);
    execute format('drop trigger if exists %I_audit on public.%I', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function public.audit()', t, t);
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

grant select, insert, update, delete on public.si_folders, public.pins to authenticated;
revoke all on public.si_folders, public.pins from anon;
grant update on public.staff to authenticated;

-- ---------- Security rules (who can see and change what) ----------
do $$
declare t text;
begin
  foreach t in array array['clients','folders','documents','leads','activities','tasks','cob_entries','research_calls','settings','si_folders','pins','staff','audit_log'] loop
    execute format('drop policy if exists staff_all on public.%I', t);
    execute format('drop policy if exists p_select on public.%I', t);
    execute format('drop policy if exists p_insert on public.%I', t);
    execute format('drop policy if exists p_update on public.%I', t);
    execute format('drop policy if exists p_delete on public.%I', t);
  end loop;
end $$;
drop policy if exists staff_read on public.staff;
drop policy if exists audit_read on public.audit_log;

-- Clients
create policy p_select on public.clients for select to authenticated using (public.can_see_client(id) or lower(coalesce(created_by, '')) = public.my_email() and public.is_staff());
create policy p_insert on public.clients for insert to authenticated with check (public.can('clients', 'add'));
create policy p_update on public.clients for update to authenticated using (public.can_see_client(id) and (public.can('clients', 'edit') or public.can('risk', 'edit')));
create policy p_delete on public.clients for delete to authenticated using (public.can_see_client(id) and public.can('clients', 'delete'));

-- Client sub-folders
create policy p_select on public.folders for select to authenticated using (public.can_see_client(client_id));
create policy p_insert on public.folders for insert to authenticated with check (public.can_see_client(client_id) and public.can('docs', 'add'));
create policy p_update on public.folders for update to authenticated using (public.can_see_client(client_id) and (public.can('docs', 'edit') or public.can('docs', 'delete')));
create policy p_delete on public.folders for delete to authenticated using (public.can_see_client(client_id) and public.can('docs', 'delete'));

-- Documents (client documents follow client access; SI Docs need Documents access)
create policy p_select on public.documents for select to authenticated using (
  case when client_id is null then public.can('docs', 'view') else public.can_see_client(client_id) end);
create policy p_insert on public.documents for insert to authenticated with check (
  case when client_id is null then public.can('docs', 'add')
       else public.can_see_client(client_id) and (public.can('docs', 'add') or public.can('risk', 'edit') or public.can('research', 'add')) end);
create policy p_update on public.documents for update to authenticated using (
  (client_id is null or public.can_see_client(client_id)) and (public.can('docs', 'edit') or public.can('docs', 'delete')));
create policy p_delete on public.documents for delete to authenticated using (
  (client_id is null or public.can_see_client(client_id)) and public.can('docs', 'delete'));

-- SI Docs folders
create policy p_select on public.si_folders for select to authenticated using (public.can('docs', 'view'));
create policy p_insert on public.si_folders for insert to authenticated with check (public.can('docs', 'add'));
create policy p_update on public.si_folders for update to authenticated using (public.can('docs', 'edit') or public.can('docs', 'delete'));
create policy p_delete on public.si_folders for delete to authenticated using (public.can('docs', 'delete'));

-- Leads
create policy p_select on public.leads for select to authenticated using (public.can('crm', 'view'));
create policy p_insert on public.leads for insert to authenticated with check (public.can('crm', 'add'));
create policy p_update on public.leads for update to authenticated using (public.can('crm', 'edit') or public.can('clients', 'add'));
create policy p_delete on public.leads for delete to authenticated using (public.can('crm', 'delete'));

-- Calls / meetings and tasks (linked to a client or a lead)
create policy p_select on public.activities for select to authenticated using (
  case when kind = 'c' then public.can_see_client(ref_id) else public.can('crm', 'view') end);
create policy p_insert on public.activities for insert to authenticated with check (
  case when kind = 'c' then public.can_see_client(ref_id) else public.can('crm', 'add') end);
create policy p_update on public.activities for update to authenticated using (public.can('crm', 'edit'));
create policy p_delete on public.activities for delete to authenticated using (public.can('crm', 'delete') or kind = 'c' and public.can('clients', 'delete'));

create policy p_select on public.tasks for select to authenticated using (
  case when kind = 'c' then public.can_see_client(ref_id) else public.can('crm', 'view') end);
create policy p_insert on public.tasks for insert to authenticated with check (public.can('crm', 'add'));
create policy p_update on public.tasks for update to authenticated using (public.can('crm', 'edit') or public.can('crm', 'add'));
create policy p_delete on public.tasks for delete to authenticated using (public.can('crm', 'delete') or kind = 'c' and public.can('clients', 'delete'));

-- Change of broker
create policy p_select on public.cob_entries for select to authenticated using (public.can_see_client(client_id));
create policy p_insert on public.cob_entries for insert to authenticated with check (public.can_see_client(client_id) and public.can('cob', 'add'));
create policy p_update on public.cob_entries for update to authenticated using (public.can_see_client(client_id) and public.can('cob', 'edit'));
create policy p_delete on public.cob_entries for delete to authenticated using (public.can_see_client(client_id) and (public.can('cob', 'delete') or public.can('clients', 'delete')));

-- Research calls and settings
create policy p_select on public.research_calls for select to authenticated using (public.is_staff());
create policy p_insert on public.research_calls for insert to authenticated with check (public.can('research', 'add'));
create policy p_update on public.research_calls for update to authenticated using (public.can('research', 'edit'));
create policy p_delete on public.research_calls for delete to authenticated using (public.can('research', 'delete'));

create policy p_select on public.settings for select to authenticated using (public.is_staff());
create policy p_insert on public.settings for insert to authenticated with check (
  case when key = 'last_backup' then public.is_staff() else public.can('research', 'edit') end);
create policy p_update on public.settings for update to authenticated using (
  case when key = 'last_backup' then public.is_staff() else public.can('research', 'edit') end);
create policy p_delete on public.settings for delete to authenticated using (public.is_admin());

-- Pins: each person sees and changes only their own
create policy p_select on public.pins for select to authenticated using (lower(owner) = public.my_email() and public.is_staff());
create policy p_insert on public.pins for insert to authenticated with check (lower(owner) = public.my_email() and public.is_staff());
create policy p_update on public.pins for update to authenticated using (lower(owner) = public.my_email());
create policy p_delete on public.pins for delete to authenticated using (lower(owner) = public.my_email());

-- Staff list: everyone reads their own row, admin manages all
create policy p_select on public.staff for select to authenticated using (lower(email) = public.my_email() or public.is_admin());
create policy p_update on public.staff for update to authenticated using (public.is_admin()) with check (public.is_admin());

-- Activity log: admin only
create policy p_select on public.audit_log for select to authenticated using (public.is_admin());

-- ---------- File storage rules ----------
create or replace function public.can_see_file(path text) returns boolean
language sql stable security definer set search_path = public as $$
  select case
    when split_part(path, '/', 1) = 'si' then public.can('docs', 'view')
    when split_part(path, '/', 1) ~ '^[0-9]+$' then public.can_see_client(split_part(path, '/', 1)::bigint)
    else false end;
$$;
revoke all on function public.can_see_file(text) from public, anon;
grant execute on function public.can_see_file(text) to authenticated;

drop policy if exists "staff read documents" on storage.objects;
drop policy if exists "staff add documents" on storage.objects;
drop policy if exists "staff change documents" on storage.objects;
drop policy if exists "staff delete documents" on storage.objects;
create policy "staff read documents" on storage.objects for select to authenticated
  using (bucket_id = 'documents' and public.can_see_file(name));
create policy "staff add documents" on storage.objects for insert to authenticated
  with check (bucket_id = 'documents' and public.can_see_file(name)
    and (public.can('docs', 'add') or public.can('risk', 'edit') or public.can('research', 'add') or public.is_admin()));
create policy "staff change documents" on storage.objects for update to authenticated
  using (bucket_id = 'documents' and public.can_see_file(name) and public.can('docs', 'add'));
create policy "staff delete documents" on storage.objects for delete to authenticated
  using (bucket_id = 'documents' and public.can_see_file(name) and (public.can('docs', 'delete') or public.can('clients', 'delete')));
