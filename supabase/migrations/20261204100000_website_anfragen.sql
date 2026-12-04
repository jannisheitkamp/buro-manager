-- Anfragen von der Website (Nachricht, Termin, Angebot, Schaden) landen als Lead im Büro Manager.

-- 1. Einstellungen: wer die Website-Leads bekommt und welche Büro-Adresse mitliest (eine Zeile)
create table if not exists public.website_settings (
  id boolean primary key default true check (id),
  lead_owner uuid references public.profiles(id) on delete set null,
  office_email text,
  updated_at timestamptz not null default now()
);
alter table public.website_settings enable row level security;
drop policy if exists "website_settings admin" on public.website_settings;
create policy "website_settings admin" on public.website_settings for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

insert into public.website_settings (id, lead_owner)
select true, (select p.id from public.profiles p where 'admin' = any(p.roles) and p.is_approved order by p.created_at limit 1)
on conflict (id) do nothing;

-- 2. Protokoll aller Anfragen (Spam-Bremse und Nachweis); nur die Edge Function schreibt hier
create table if not exists public.website_requests (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (kind in ('nachricht', 'termin', 'angebot', 'schaden')),
  reference text not null,
  email text not null,
  ip_hash text not null,
  lead_id uuid references public.leads(id) on delete set null,
  payload jsonb not null,
  mail_customer boolean not null default false,
  mail_office boolean not null default false,
  created_at timestamptz not null default now()
);
create index if not exists website_requests_ip_idx on public.website_requests (ip_hash, created_at desc);
create index if not exists website_requests_email_idx on public.website_requests (lower(email), created_at desc);
alter table public.website_requests enable row level security;
drop policy if exists "website_requests admin read" on public.website_requests;
create policy "website_requests admin read" on public.website_requests for select to authenticated using (public.is_admin());
