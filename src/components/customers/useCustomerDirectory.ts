import { useEffect, useMemo, useState } from 'react';
import { supabase } from '@/lib/supabase';
import { buildPhoneIndex } from '@/lib/phoneMatch';

export type DirectoryCustomer = { id: string; first_name: string | null; last_name: string; phone: string | null; customer_type: string | null };

/** Kunden, die ich sehen darf (RLS), mit Suche nach Telefonnummer */
export function useCustomerDirectory(enabled = true) {
  const [customers, setCustomers] = useState<DirectoryCustomer[]>([]);
  const [loading, setLoading] = useState(enabled);
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    supabase
      .from('customers')
      .select('id, first_name, last_name, phone, customer_type')
      .order('last_name')
      .then(({ data }) => {
        if (!alive) return;
        setCustomers((data as DirectoryCustomer[]) || []);
        setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [enabled]);
  const findByPhone = useMemo(() => buildPhoneIndex(customers), [customers]);
  return { customers, loading, findByPhone };
}

/** „Greta Roth“ bzw. Firmenname */
export const displayName = (c: { first_name: string | null; last_name: string }) => [c.first_name, c.last_name].filter(Boolean).join(' ');
