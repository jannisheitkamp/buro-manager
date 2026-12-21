-- Bewertungszeitraum je Produkt (Promille der Beitragssumme): höchstens so viele Jahre zählen für Provision und Lebenswerte.
-- Bisher fest im Code: Biometrie 45 Jahre, alles andere 35. Jetzt in den Provisionssätzen einstellbar (Admins).
alter table public.insurance_products add column if not exists max_years smallint
  check (max_years is null or max_years between 1 and 99);

update public.insurance_products set max_years = case when name in (
  'BU', 'Berufsunfähigkeitsversicherung', 'Erwerbsunfähigkeitsversicherung', 'Dienstunfähigkeitsversicherung',
  'Grundfähigkeitsversicherung', 'Existenzschutzversicherung', 'Schwere-Krankheiten-Versicherung',
  'Risikolebensversicherung', 'Pflegerentenversicherung', 'Sterbegeldversicherung', 'Kindervorsorge / Ausbildungsversicherung'
) then 45 else 35 end
 where calc_method = 'promille_sum' and max_years is null;

-- Neue Produkte von Nicht-Admins: Zeitraum kommt automatisch (35 bzw. 45), nicht frei wählbar
create or replace function public.trg_product_insert_defaults()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
declare
  a_method text;
  a_rate numeric;
  a_lv numeric;
begin
  if auth.uid() is null or public.is_admin() then
    return new;
  end if;
  select m, r, l into a_method, a_rate, a_lv from (values
    ('life', 'promille_sum', 8, 1.142), ('health', 'monthly_multiple', 3, 0), ('property', 'courtage_rate', 7.5, 20),
    ('car', 'courtage_rate', 3, 1), ('legal', 'courtage_rate', 5, 20), ('travel', 'percent_yearly', 10, 0),
    ('pet', 'courtage_rate', 7.5, 20), ('business', 'courtage_rate', 10, 20), ('investment', 'percent_sum', 1, 0),
    ('other', 'courtage_rate', 5, 20)
  ) d(area, m, r, l) where d.area = new.area;
  new.default_rate := case when new.calc_method = a_method then a_rate else 0 end;
  new.lv_factor := coalesce(a_lv, 0);
  new.gap_group := null;
  new.max_years := null;
  new.active := true;
  return new;
end $function$;
