import { useMemo, useState } from 'react';
import { User, X } from 'lucide-react';
import { displayName, type DirectoryCustomer } from './useCustomerDirectory';

/** Kunden per Suche auswählen (Name oder Telefon) */
export function CustomerPicker({ customers, value, onChange, id }: { customers: DirectoryCustomer[]; value: string | null; onChange: (id: string | null) => void; id?: string }) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const selected = customers.find((c) => c.id === value) || null;
  const q = query.trim().toLowerCase();
  const hits = useMemo(
    () => {
      if (q.length < 2) return [];
      const digits = q.replace(/\D/g, '');
      return customers
        .filter((c) => displayName(c).toLowerCase().includes(q) || `${c.last_name} ${c.first_name || ''}`.toLowerCase().includes(q) || (digits.length >= 3 && (c.phone || '').replace(/\D/g, '').includes(digits)))
        .slice(0, 8);
    },
    [customers, q],
  );

  if (selected) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-xl bg-brand-50 px-3 py-2 text-sm dark:bg-brand-900/30">
        <span className="flex min-w-0 items-center gap-2 truncate font-medium text-gray-900 dark:text-white"><User className="h-4 w-4 shrink-0 text-brand-600" />{displayName(selected)}</span>
        <button type="button" onClick={() => onChange(null)} className="btn-icon p-1" aria-label="Kunde entfernen"><X className="h-4 w-4" /></button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input
        id={id}
        type="search"
        value={query}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        placeholder="Name oder Telefon suchen (optional)"
        className="input"
        role="combobox"
        aria-expanded={open && hits.length > 0}
        aria-controls={id ? `${id}-list` : undefined}
        autoComplete="off"
      />
      {open && hits.length > 0 && (
        <ul id={id ? `${id}-list` : undefined} role="listbox" className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-xl border border-gray-200 bg-white py-1 shadow-lg dark:border-gray-700 dark:bg-gray-800">
          {hits.map((c) => (
            <li key={c.id} role="option" aria-selected={false}>
              <button
                type="button"
                onMouseDown={(e) => e.preventDefault()}
                onClick={() => {
                  onChange(c.id);
                  setQuery('');
                  setOpen(false);
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-gray-50 dark:hover:bg-gray-700/60"
              >
                <span className="truncate font-medium text-gray-900 dark:text-white">{displayName(c)}</span>
                {c.phone && <span className="shrink-0 text-xs text-gray-500">{c.phone}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
