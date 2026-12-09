-- Ersatzantrag: neuer Vertrag ersetzt einen Vorvertrag.
-- Lebenswerte (und Abschlussprovision) nur auf den Mehrbeitrag; die Berechnung macht die App.
ALTER TABLE public.production_entries
  ADD COLUMN IF NOT EXISTS is_replacement boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS previous_policy_number text,
  ADD COLUMN IF NOT EXISTS previous_net_premium numeric,
  ADD COLUMN IF NOT EXISTS previous_gross_premium numeric,
  ADD COLUMN IF NOT EXISTS previous_payment_method text;

ALTER TABLE public.production_entries
  DROP CONSTRAINT IF EXISTS production_entries_replacement_check;
ALTER TABLE public.production_entries
  ADD CONSTRAINT production_entries_replacement_check CHECK (
    NOT is_replacement OR (
      nullif(trim(previous_policy_number), '') IS NOT NULL
      AND previous_net_premium >= 0
      AND previous_gross_premium >= 0
      AND previous_payment_method IN ('monthly', 'quarterly', 'half_yearly', 'yearly', 'one_time')
    )
  );

CREATE INDEX IF NOT EXISTS production_entries_previous_policy_idx
  ON public.production_entries (previous_policy_number)
  WHERE is_replacement;
