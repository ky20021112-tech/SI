-- Physical entries: financial and non-financial transactions submitted on paper
create table if not exists public.txn_entries (
  id bigint primary key,
  client_id bigint not null references public.clients (id) on delete cascade,
  kind text not null check (kind in ('fin', 'nft')),
  txn_type text not null,
  sub_date date,
  folio text not null default '',
  scheme text not null default '',
  target_scheme text not null default '',
  amount numeric,
  units numeric,
  status text not null default 'Pending' check (status in ('Pending', 'Completed', 'Rejected')),
  done_date date,
  remark text not null default '',
  updated_at timestamptz not null default now(),
  updated_by text
);
create index if not exists txn_entries_client on public.txn_entries (client_id);

drop trigger if exists txn_entries_stamp on public.txn_entries;
create trigger txn_entries_stamp before insert or update on public.txn_entries for each row execute function public.stamp();
drop trigger if exists txn_entries_audit on public.txn_entries;
create trigger txn_entries_audit after insert or update or delete on public.txn_entries for each row execute function public.audit();

alter table public.txn_entries enable row level security;
grant select, insert, update, delete on public.txn_entries to authenticated;
revoke all on public.txn_entries from anon;

-- Same access rule as Change of broker (screen permission "Physical entries")
drop policy if exists p_select on public.txn_entries;
drop policy if exists p_insert on public.txn_entries;
drop policy if exists p_update on public.txn_entries;
drop policy if exists p_delete on public.txn_entries;
create policy p_select on public.txn_entries for select to authenticated using (public.can_see_client(client_id) and public.can('cob', 'view'));
create policy p_insert on public.txn_entries for insert to authenticated with check (public.can_see_client(client_id) and public.can('cob', 'add'));
create policy p_update on public.txn_entries for update to authenticated using (public.can_see_client(client_id) and public.can('cob', 'edit'));
create policy p_delete on public.txn_entries for delete to authenticated using (public.can_see_client(client_id) and (public.can('cob', 'delete') or public.can('clients', 'delete')));
