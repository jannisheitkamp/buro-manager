-- Beifahrer (iPhone-App): „Ankunft teilen“-Links. Bereits auf dem Projekt angewendet.
-- Kein direkter Tabellenzugriff (RLS an, keine Policies) – nur über die beiden Funktionen.
-- Schreiben braucht den geheimen Schlüssel der Fahrt (gespeichert als SHA-256), Lesen nur die zufällige Link-ID.
create table if not exists public.beifahrer_shares (
  id uuid primary key,
  secret_hash text not null,
  lat double precision,
  lon double precision,
  eta timestamptz,
  destination text not null default '',
  km_left double precision,
  status text not null default 'driving' check (status in ('driving','arrived','ended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '12 hours'
);
alter table public.beifahrer_shares enable row level security;
revoke all on public.beifahrer_shares from anon, authenticated;

create or replace function public.beifahrer_share_put(
  p_id uuid, p_secret text, p_lat double precision, p_lon double precision,
  p_eta timestamptz, p_destination text, p_km_left double precision, p_status text
) returns boolean
language plpgsql security definer set search_path = public, extensions as $$
declare h text := encode(extensions.digest(p_secret, 'sha256'), 'hex');
begin
  if length(coalesce(p_secret,'')) < 24 or p_status not in ('driving','arrived','ended') then return false; end if;
  delete from beifahrer_shares where expires_at < now() - interval '1 day';
  insert into beifahrer_shares as s (id, secret_hash, lat, lon, eta, destination, km_left, status)
  values (p_id, h, p_lat, p_lon, p_eta, left(coalesce(p_destination,''), 120), p_km_left, p_status)
  on conflict (id) do update set lat = excluded.lat, lon = excluded.lon, eta = excluded.eta,
    destination = excluded.destination, km_left = excluded.km_left, status = excluded.status,
    updated_at = now(),
    expires_at = case when excluded.status = 'driving' then greatest(s.expires_at, now() + interval '2 hours') else now() + interval '1 hour' end
  where s.secret_hash = h;
  return found;
end $$;

create or replace function public.beifahrer_share_get(p_id uuid)
returns table (lat double precision, lon double precision, eta timestamptz, destination text, km_left double precision, status text, updated_at timestamptz)
language sql security definer set search_path = public stable as $$
  select lat, lon, eta, destination, km_left, status, updated_at from beifahrer_shares where id = p_id and expires_at > now();
$$;

revoke all on function public.beifahrer_share_put(uuid,text,double precision,double precision,timestamptz,text,double precision,text) from public;
revoke all on function public.beifahrer_share_get(uuid) from public;
grant execute on function public.beifahrer_share_put(uuid,text,double precision,double precision,timestamptz,text,double precision,text) to anon, authenticated;
grant execute on function public.beifahrer_share_get(uuid) to anon, authenticated;
