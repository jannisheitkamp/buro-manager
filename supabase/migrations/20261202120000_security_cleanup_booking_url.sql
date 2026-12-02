-- 1. Trigger-Funktionen nicht mehr über die API aufrufbar machen.
-- Trigger laufen trotzdem: Postgres prüft EXECUTE nur beim Anlegen des Triggers, nicht beim Auslösen
-- (protect_profile_privileges ist seit 20261109000000 so gesperrt und greift weiterhin).
do $$
declare
  f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and pg_get_function_result(p.oid) = 'trigger'
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

-- 2. Fester search_path für valid_roles (Supabase-Hinweis „Function Search Path Mutable“)
alter function public.valid_roles(text[]) set search_path = public;

-- 3. Eigener Buchungslink (z. B. Calendly) für Vorlagen
alter table public.profiles add column if not exists booking_url text;
comment on column public.profiles.booking_url is 'Persönlicher Terminbuchungslink, z. B. Calendly; wird in Vorlagen über {Termin} eingefügt';
grant select (booking_url) on public.profiles to authenticated;
