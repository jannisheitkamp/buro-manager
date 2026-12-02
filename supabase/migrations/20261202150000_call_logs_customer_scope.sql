-- Wiedervorlagen mit Kundenbezug nur für die eigene Person und alle, die den Kunden sehen dürfen.
-- Einträge ohne Kunden-ID (bisherige Gesprächsprotokolle) bleiben wie gehabt fürs Team sichtbar.
alter table public.call_logs add column if not exists customer_id uuid references public.customers(id) on delete cascade;
create index if not exists call_logs_customer_idx on public.call_logs (customer_id);

drop policy if exists "Call logs viewable by authenticated users" on public.call_logs;
drop policy if exists "Users can view all call logs" on public.call_logs;
create policy "Call logs viewable by authenticated users" on public.call_logs for select to authenticated
  using (customer_id is null or user_id = auth.uid() or public.can_edit_customer(customer_id));
