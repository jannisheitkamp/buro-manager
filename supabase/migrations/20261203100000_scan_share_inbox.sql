-- Kamera-Scan, Teilen-Eingang und Kundendokumente.
-- Alle Dateien liegen im privaten Bucket production_docs im Ordner der hochladenden Person.

-- 1. Dokumente direkt am Kunden (ohne Vertrag), z. B. Ausweis oder Schriftverkehr
create table if not exists public.customer_documents (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers(id) on delete cascade,
  file_path text not null,
  file_name text not null,
  kind text not null default 'sonstiges' check (kind in ('police', 'antrag', 'beratung', 'ausweis', 'schriftverkehr', 'sonstiges')),
  uploaded_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);
create index if not exists customer_documents_customer_idx on public.customer_documents (customer_id);
alter table public.customer_documents enable row level security;

drop policy if exists "customer_documents select" on public.customer_documents;
create policy "customer_documents select" on public.customer_documents for select to authenticated
  using (public.can_edit_customer(customer_id));
drop policy if exists "customer_documents insert" on public.customer_documents;
create policy "customer_documents insert" on public.customer_documents for insert to authenticated
  with check (uploaded_by = auth.uid() and public.can_edit_customer(customer_id));
drop policy if exists "customer_documents delete" on public.customer_documents;
create policy "customer_documents delete" on public.customer_documents for delete to authenticated
  using (public.is_admin() or (uploaded_by = auth.uid() and public.can_edit_customer(customer_id)));

-- Datei lesen darf, wer den Kunden sehen darf
drop policy if exists "Production docs: customer members" on storage.objects;
create policy "Production docs: customer members"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'production_docs'
    and exists (
      select 1 from public.customer_documents d
      where d.file_path = storage.objects.name and public.can_edit_customer(d.customer_id)
    )
  );

-- 2. Eingang: geteilte und gescannte Dateien, die noch keinem Kunden zugeordnet sind (nur für einen selbst)
create table if not exists public.share_inbox (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles(id) on delete cascade,
  file_path text not null,
  file_name text not null,
  mime_type text,
  size_bytes bigint,
  source text not null default 'app' check (source in ('app', 'android', 'iphone', 'scan')),
  created_at timestamptz not null default now()
);
create index if not exists share_inbox_user_idx on public.share_inbox (user_id, created_at desc);
alter table public.share_inbox enable row level security;
drop policy if exists "share_inbox own" on public.share_inbox;
create policy "share_inbox own" on public.share_inbox for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid() and (storage.foldername(file_path))[1] = auth.uid()::text);

-- 3. Persönlicher Schlüssel für den iPhone-Kurzbefehl (wie beim Kalender-Abo)
create table if not exists public.share_tokens (
  user_id uuid primary key references public.profiles(id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);
alter table public.share_tokens enable row level security;
drop policy if exists "share_tokens own" on public.share_tokens;
create policy "share_tokens own" on public.share_tokens for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- 4. Zusammenführen nimmt Dokumente, Wiedervorlagen und Termine mit
create or replace function public.merge_customers(p_keep uuid, p_drop uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  d public.customers;
begin
  if not public.is_admin() then
    raise exception 'Nur Admins können Kunden zusammenführen';
  end if;
  if p_keep = p_drop then
    return;
  end if;
  select * into d from public.customers where id = p_drop;
  if not found then
    raise exception 'Kunde nicht gefunden';
  end if;
  update public.customers k set
    birth_date = coalesce(k.birth_date, d.birth_date),
    phone = coalesce(k.phone, d.phone),
    email = coalesce(k.email, d.email),
    address = coalesce(k.address, d.address),
    household = coalesce(k.household, d.household),
    notes = case when d.notes is null then k.notes when k.notes is null then d.notes else k.notes || E'\n' || d.notes end
  where k.id = p_keep;
  update public.production_entries e
     set customer_id = p_keep, customer_name = k.last_name, customer_firstname = k.first_name
    from public.customers k
   where k.id = p_keep and e.customer_id = p_drop;
  update public.callbacks set customer_id = p_keep where customer_id = p_drop;
  update public.customer_contracts set customer_id = p_keep where customer_id = p_drop;
  update public.customer_notes set customer_id = p_keep where customer_id = p_drop;
  update public.customer_documents set customer_id = p_keep where customer_id = p_drop;
  update public.call_logs set customer_id = p_keep where customer_id = p_drop;
  update public.calendar_events set customer_id = p_keep where customer_id = p_drop;
  delete from public.customers where id = p_drop;
end $function$;
revoke execute on function public.merge_customers(uuid, uuid) from anon, public;
grant execute on function public.merge_customers(uuid, uuid) to authenticated;
