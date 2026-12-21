-- Vermittlerabrechnungen (PDF-Import) und Abgleich mit dem Produktionsbuch.
-- Bestehende Beträge werden nicht angefasst: neue Spalten haben Defaults, die alles beim Alten lassen.

-- Eine importierte Abrechnung (ein PDF). Die Kontoauszüge (Buchungszeilen, Salden) stehen als JSON
-- dabei, weil sie nur angezeigt und summiert werden. Doppelimport: gleiche Nummer und gleiches Datum.
create table if not exists public.commission_statements (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  agent_number text not null,
  statement_date date not null,
  ma_id text,
  -- [{subAccount, no, date, balanceBefore, balanceAfter, lines: [{bookingNo, text, bookingMonth, amount, kind}]}]
  extracts jsonb not null default '[]'::jsonb,
  -- Ergebnis der Selbstprüfung beim Import: [{ok, message}]
  checks jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  unique (user_id, agent_number, statement_date)
);

-- Detailposten je Vertrag (eine Buchung, Rate oder Korrektur)
create table if not exists public.commission_items (
  id uuid primary key default gen_random_uuid(),
  statement_id uuid not null references public.commission_statements(id) on delete cascade,
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  booking_no text not null,
  booking_month text,                 -- 'YYYY-MM' laut „gebucht in“
  company_code text,                  -- KG: 01, 02, 05, 13, 21 …
  policy_raw text not null,           -- '32/765000001' bzw. '54 17000001'
  policy_norm text not null,          -- nur Ziffern, ohne Präfix und führende Nullen
  customer_raw text,
  line text,                          -- Sparte laut Abrechnung
  kind text not null check (kind in ('abschluss', 'courtage', 'bestandspflege', 'korrektur')),
  trigger text,
  return_reason text,
  payment_method text,
  start_date date,
  end_date date,
  application_date date,
  due_date date,
  period_from date,
  period_to date,
  plate text,
  duration_years int,
  yearly_premium numeric(12,2),
  courtage_base numeric(12,2),
  courtage_rate numeric(6,2),
  amount_paid numeric(12,2) not null default 0,     -- Unterkonto 70.01
  amount_reserve numeric(12,2) not null default 0,  -- Unterkonto 91.01 (Stornoreserve)
  tariffs jsonb not null default '[]'::jsonb,
  -- Zuordnung läuft automatisch über policy_norm; entry_id nur bei Hand-Verknüpfung (z. B. Nachfolger)
  entry_id uuid references public.production_entries(id) on delete set null,
  -- 'stock' = Bestand aus Vorjahren, 'ignored' = gehört nicht ins Buch (bleibt in den Summen)
  status text not null default 'open' check (status in ('open', 'ignored', 'stock'))
);
create index if not exists commission_items_statement_idx on public.commission_items (statement_id);
create index if not exists commission_items_user_policy_idx on public.commission_items (user_id, policy_norm);
create index if not exists commission_items_entry_idx on public.commission_items (entry_id);

alter table public.commission_statements enable row level security;
alter table public.commission_items enable row level security;

-- Lesen: Eigentümer und Admins; Schreiben: nur der Eigentümer
create policy "commission_statements select" on public.commission_statements for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "commission_statements insert" on public.commission_statements for insert to authenticated
  with check (user_id = (select auth.uid()));
create policy "commission_statements delete" on public.commission_statements for delete to authenticated
  using (user_id = (select auth.uid()));

create policy "commission_items select" on public.commission_items for select to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));
create policy "commission_items insert" on public.commission_items for insert to authenticated
  with check (
    user_id = (select auth.uid())
    and exists (select 1 from public.commission_statements s where s.id = statement_id and s.user_id = (select auth.uid()))
  );
create policy "commission_items update" on public.commission_items for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
create policy "commission_items delete" on public.commission_items for delete to authenticated
  using (user_id = (select auth.uid()));

-- Woher der Provisionsbetrag eines Vertrags stammt: gerechnet oder aus der Abrechnung übernommen.
-- Übernommene Beträge überschreibt die Neuberechnung nach Satzänderung nicht.
alter table public.production_entries
  add column if not exists amount_source text not null default 'calculated',
  add column if not exists end_date date;  -- Ablaufdatum (Plausibilität der Laufzeit bei Leben/BU)
alter table public.production_entries drop constraint if exists production_entries_amount_source_check;
alter table public.production_entries
  add constraint production_entries_amount_source_check check (amount_source in ('calculated', 'statement'));

-- Versicherungsteuer in Prozent (Netto = Brutto / (1 + Satz)). Leer = Standard der App:
-- 19 für laufende Courtage, 0 für alles andere.
alter table public.insurance_products add column if not exists insurance_tax_rate numeric(5,2);
