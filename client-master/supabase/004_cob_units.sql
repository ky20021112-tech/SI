-- Change of broker: an entry is either an amount (rupees) or a number of units
alter table public.cob_entries add column if not exists units numeric;
