-- Persönliche Textvorlagen für WhatsApp, E-Mail und Briefe.
-- Jede Vorlage gehört genau einer Person; andere sehen sie nicht.
-- owner zeigt bewusst auf auth.users, nicht auf profiles (zweiter FK auf profiles bricht profiles(...)-Verknüpfungen).

create table if not exists public.message_templates (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null default auth.uid() references auth.users(id) on delete cascade,
  name text not null check (length(btrim(name)) > 0),
  subject text,
  body text not null check (length(btrim(body)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists message_templates_owner_idx on public.message_templates (owner, name);

alter table public.message_templates enable row level security;

drop policy if exists "message_templates select" on public.message_templates;
create policy "message_templates select" on public.message_templates for select to authenticated
  using (owner = auth.uid());

drop policy if exists "message_templates insert" on public.message_templates;
create policy "message_templates insert" on public.message_templates for insert to authenticated
  with check (owner = auth.uid());

drop policy if exists "message_templates update" on public.message_templates;
create policy "message_templates update" on public.message_templates for update to authenticated
  using (owner = auth.uid()) with check (owner = auth.uid());

drop policy if exists "message_templates delete" on public.message_templates;
create policy "message_templates delete" on public.message_templates for delete to authenticated
  using (owner = auth.uid());
