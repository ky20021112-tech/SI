-- Change of broker: date the transfer was completed (empty = still pending)
alter table public.cob_entries add column if not exists done_date date;
