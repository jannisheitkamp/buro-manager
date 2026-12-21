-- Datenschutz: Verträge (mit Kundennamen, Versicherungsnummern …) nur für die eigene Person,
-- betreute Verträge, den Azubi-Kreis (my_circle) und Admins lesbar. Bisher durfte jeder alles lesen.
drop policy if exists "View All Entries" on public.production_entries;
drop policy if exists "Circle can view production entries" on public.production_entries;
create policy "Circle can view production entries" on public.production_entries for select to authenticated
  using (user_id = any (public.my_circle()) or managed_by = any (public.my_circle()));

-- Rangliste: nur Kennzahlen je Vertrag, keine Kunden- oder Vertragsdaten
create or replace function public.team_production()
returns table (user_id uuid, status text, submission_date date, commission_amount numeric, life_values numeric)
language sql stable security definer set search_path to 'public' as $$
  select e.user_id, e.status, e.submission_date, e.commission_amount, e.life_values
    from public.production_entries e
   where public.is_approved_user();
$$;
revoke all on function public.team_production() from public, anon;
grant execute on function public.team_production() to authenticated;
