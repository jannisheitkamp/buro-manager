-- Nachtrag zu den Vermittlerabrechnungen (Sicherheitsreview):
-- 1. Neue Produkte von Nicht-Admins dürfen keine Versicherungsteuer setzen (gilt fürs ganze Team).
-- 2. Die Neuberechnung nach geändertem Bewertungszeitraum lässt Beträge aus der Abrechnung stehen.

alter table public.insurance_products drop constraint if exists insurance_products_tax_range;
alter table public.insurance_products add constraint insurance_products_tax_range
  check (insurance_tax_rate is null or insurance_tax_rate between 0 and 100);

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
  new.insurance_tax_rate := null;
  new.active := true;
  return new;
end $function$;

-- Wie bisher, nur: commission_amount bleibt bei amount_source = 'statement' (Betrag aus der Vermittlerabrechnung)
create or replace function public.recalc_promille_entries(p_product text, p_max_years integer)
returns integer language plpgsql security definer set search_path to 'public' as $function$
declare
  n integer;
begin
  with calc as (
    select e.id,
           (case e.payment_method when 'quarterly' then 4 when 'half_yearly' then 2 when 'yearly' then 1 when 'one_time' then 1 else 12 end)::numeric as f,
           (case e.previous_payment_method when 'quarterly' then 4 when 'half_yearly' then 2 when 'yearly' then 1 when 'one_time' then 1 else 12 end)::numeric as pf,
           e.gross_premium, e.previous_gross_premium, e.is_replacement, e.duration
      from public.production_entries e
     where e.sub_category = p_product and e.duration is not null and e.gross_premium is not null
  ), v as (
    select id,
           f * least(duration, p_max_years)
             * (case when coalesce(is_replacement, false)
                     then greatest(gross_premium - coalesce(previous_gross_premium, 0) * pf / f, 0)
                     else gross_premium end) as val
      from calc
  )
  update public.production_entries e
     set valuation_sum = v.val,
         commission_amount = case when e.amount_source = 'statement' then e.commission_amount
                                  else v.val * coalesce(e.commission_rate, 0) / 1000 end,
         life_values = v.val * coalesce(e.life_value_factor, 0)
    from v
   where e.id = v.id
     and (e.valuation_sum is distinct from v.val
       or (e.amount_source is distinct from 'statement' and e.commission_amount is distinct from v.val * coalesce(e.commission_rate, 0) / 1000)
       or e.life_values is distinct from v.val * coalesce(e.life_value_factor, 0));
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.recalc_promille_entries(text, int) from public, anon, authenticated;
