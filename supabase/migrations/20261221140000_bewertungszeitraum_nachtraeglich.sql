-- Bewertungszeitraum geändert → alle erfassten Verträge des Produkts neu berechnen
-- (Promille der Beitragssumme: Jahresbeitrag brutto × min(Laufzeit, Zeitraum) × Satz ‰).
-- Ersatzanträge zählen wie in der App nur den Mehrbeitrag. Satz und LW-Faktor des Vertrags bleiben.
create or replace function public.recalc_promille_entries(p_product text, p_max_years int)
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
         commission_amount = v.val * coalesce(e.commission_rate, 0) / 1000,
         life_values = v.val * coalesce(e.life_value_factor, 0)
    from v
   where e.id = v.id
     and (e.valuation_sum is distinct from v.val
       or e.commission_amount is distinct from v.val * coalesce(e.commission_rate, 0) / 1000
       or e.life_values is distinct from v.val * coalesce(e.life_value_factor, 0));
  get diagnostics n = row_count;
  return n;
end $function$;
revoke all on function public.recalc_promille_entries(text, int) from public, anon, authenticated;

create or replace function public.trg_product_max_years()
returns trigger language plpgsql security definer set search_path to 'public' as $function$
begin
  if new.calc_method = 'promille_sum' and new.max_years is not null
     and (new.max_years is distinct from old.max_years or new.calc_method is distinct from old.calc_method) then
    perform public.recalc_promille_entries(new.name, new.max_years);
  end if;
  return new;
end $function$;

drop trigger if exists product_max_years on public.insurance_products;
create trigger product_max_years after update of max_years, calc_method on public.insurance_products
  for each row execute function public.trg_product_max_years();
