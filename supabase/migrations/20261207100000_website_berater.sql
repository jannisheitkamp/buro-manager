-- Website-Berater fest einem Konto zuordnen (nur Admins pflegen das), statt über den änderbaren Anzeigenamen
alter table public.website_settings add column if not exists berater jsonb not null default '{}'::jsonb;

update public.website_settings s
set berater = jsonb_build_object('Jannis Heitkamp', p.id)
from public.profiles p
where p.full_name = 'Jannis Heitkamp' and p.is_approved and s.berater = '{}'::jsonb;
