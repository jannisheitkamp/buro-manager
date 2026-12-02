-- 1. Termine können einem Kunden zugeordnet werden (für die Gesprächsvorbereitung)
alter table public.calendar_events add column if not exists customer_id uuid references public.customers(id) on delete set null;
create index if not exists calendar_events_customer_idx on public.calendar_events (customer_id);

-- 2. Kündigungsfrist wie nextDeadline in src/lib/followups.ts
-- KFZ: Frist einen Monat und einen Tag vor Fälligkeit (1.1. → 30.11.), sonst 3 Monate vor Ablauf/Jahrestag
create or replace function public.deadline_cut(p_renewal date, p_kfz boolean)
returns date language sql immutable set search_path = public as $$
  select case when p_kfz then (p_renewal - interval '1 month')::date - 1 else (p_renewal - interval '3 months')::date end;
$$;

create or replace function public.next_contract_deadline(p_start date, p_end date, p_main_due date, p_kfz boolean, p_today date)
returns date language plpgsql immutable set search_path = public as $$
declare
  known boolean := p_end is not null or p_main_due is not null;
  y int;
  renewal date;
  anchor date;
begin
  if p_start is null and not known then
    return null;
  end if;
  if p_kfz and not known then
    -- KFZ ohne bekannte Fälligkeit: Wechselstichtag 30.11.
    y := extract(year from p_today)::int;
    if p_today > make_date(y, 11, 30) then y := y + 1; end if;
    renewal := make_date(y + 1, 1, 1);
    if p_start is not null and p_start >= renewal then return null; end if;
    return make_date(y, 11, 30);
  end if;
  if p_end is not null and public.deadline_cut(p_end, p_kfz) >= p_today then
    -- vor dem Ablauf ist keine Kündigung möglich
    renewal := p_end;
  else
    -- nächster Jahrestag (Hauptfälligkeit, sonst Ablauf oder Beginn), dessen Frist noch nicht vorbei ist
    anchor := coalesce(p_main_due, p_end, p_start);
    renewal := (anchor + make_interval(years => extract(year from p_today)::int - extract(year from anchor)::int - 1))::date;
    while public.deadline_cut(renewal, p_kfz) < p_today or (p_start is not null and renewal <= p_start) loop
      renewal := (renewal + interval '1 year')::date;
    end loop;
  end if;
  if p_start is not null and p_start >= renewal then
    return null;
  end if;
  return public.deadline_cut(renewal, p_kfz);
end $$;

-- 3. Text des Montags-Briefings für eine Person (ohne zu verschicken, auch zum Prüfen)
create or replace function public.briefing_text(p_user uuid, p_today date)
returns text language plpgsql stable security definer set search_path = public as $$
declare
  lv numeric;
  n_contracts int;
  n_callbacks int;
  n_bdays int;
  n_deadlines int;
  parts text[] := '{}';
  num text;
begin
  select coalesce(sum(life_values), 0), count(*) into lv, n_contracts
  from production_entries
  where user_id = p_user and status <> 'cancelled' and submission_date between p_today - 7 and p_today - 1;

  select count(*) into n_callbacks from callbacks where status <> 'done' and assigned_to = p_user;

  -- Kunden dieser Person: angelegt, betreut oder mit eigenem Bestandsvertrag
  select count(*) into n_bdays
  from customers c
  where c.birth_date is not null
    and (c.created_by = p_user
      or exists (select 1 from production_entries e where e.customer_id = c.id and (e.user_id = p_user or e.managed_by = p_user))
      or exists (select 1 from customer_contracts x where x.customer_id = c.id and x.created_by = p_user))
    and exists (select 1 from generate_series(0, 6) d where to_char(p_today + d, 'MM-DD') = to_char(c.birth_date, 'MM-DD'));

  -- Fristen von Montag bis Sonntag, ohne bereits erledigte oder ausgeblendete
  select count(*) into n_deadlines from (
    select dl from (
      select e.id, public.next_contract_deadline(e.start_date, null, null, (e.sub_category = 'KFZ' or e.category = 'car'), p_today) as dl
      from production_entries e
      where (e.user_id = p_user or e.managed_by = p_user) and e.status <> 'cancelled'
        and (e.sub_category = 'KFZ' or e.category = 'car'
          or exists (select 1 from insurance_products p where p.name = e.sub_category and p.calc_method = 'courtage_rate'))
    ) pe
    where dl between p_today and p_today + 6
      and not exists (select 1 from contract_followups f where f.entry_id = pe.id and f.due_date = pe.dl)
    union all
    select dl from (
      select x.handled_until, public.next_contract_deadline(x.start_date, x.end_date, x.main_due, (x.sub_category = 'KFZ' or x.category = 'car'), p_today) as dl
      from customer_contracts x
      where x.created_by = p_user
        and (x.sub_category = 'KFZ' or x.category = 'car'
          or exists (select 1 from insurance_products p where p.name = x.sub_category and p.calc_method = 'courtage_rate'))
    ) ce
    where dl between p_today and p_today + 6 and (ce.handled_until is null or ce.handled_until < ce.dl)
  ) s;

  num := replace(to_char(round(lv), 'FM999,999,990'), ',', '.');
  parts := parts || case when n_contracts = 0 then 'Vorwoche: kein neuer Vertrag'
                         else 'Vorwoche: ' || num || ' LW aus ' || n_contracts || case when n_contracts = 1 then ' Vertrag' else ' Verträgen' end end;
  parts := parts || case when n_callbacks = 0 then 'keine offenen Rückrufe' when n_callbacks = 1 then '1 offener Rückruf' else n_callbacks || ' offene Rückrufe' end;
  if n_bdays > 0 then parts := parts || (n_bdays || case when n_bdays = 1 then ' Geburtstag' else ' Geburtstage' end || ' diese Woche'); end if;
  if n_deadlines > 0 then parts := parts || (n_deadlines || case when n_deadlines = 1 then ' Frist' else ' Fristen' end || ' diese Woche'); end if;
  return array_to_string(parts, ' · ');
end $$;

-- 4. Montags um 7:30 Uhr deutscher Zeit an alle freigeschalteten Personen
create or replace function public.weekly_briefing()
returns void language plpgsql security definer set search_path = public as $$
declare
  local_now timestamp := now() at time zone 'Europe/Berlin';
  u record;
begin
  -- Cron läuft um 5:30 und 6:30 UTC (Sommer-/Winterzeit); nur der Lauf um 7 Uhr Ortszeit verschickt
  if extract(isodow from local_now) <> 1 or extract(hour from local_now) <> 7 then
    return;
  end if;
  for u in select id from profiles where is_approved is not false loop
    perform public.notify(u.id, 'briefing', 'Dein Wochenstart', public.briefing_text(u.id, local_now::date), '/');
  end loop;
end $$;

revoke execute on function public.deadline_cut(date, boolean) from public, anon, authenticated;
revoke execute on function public.next_contract_deadline(date, date, date, boolean, date) from public, anon, authenticated;
revoke execute on function public.briefing_text(uuid, date) from public, anon, authenticated;
revoke execute on function public.weekly_briefing() from public, anon, authenticated;

do $$
begin
  perform cron.unschedule(jobid) from cron.job where jobname = 'buero-wochenstart';
  perform cron.schedule('buero-wochenstart', '30 5,6 * * 1', 'select public.weekly_briefing()');
end $$;
