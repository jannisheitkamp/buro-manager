// Telefonnummern vergleichbar machen, um Anrufer Kunden zuzuordnen.
// „+49 231 1234567“, „0049 231/1234567“ und „0231 1234567“ ergeben denselben Schlüssel.

/** Nur Ziffern, deutsche Vorwahl als führende 0 */
export function normalizePhone(raw: string | null | undefined): string {
  if (!raw) return '';
  let d = raw.trim().replace(/^\+/, '00').replace(/\D/g, '');
  if (d.startsWith('0049')) d = `0${d.slice(4)}`;
  else if (d.startsWith('49') && d.length > 11) d = `0${d.slice(2)}`;
  return d;
}

/** Vergleichsschlüssel: die letzten 9 Ziffern, kürzere Nummern zählen nicht */
export function phoneKey(raw: string | null | undefined): string | null {
  const d = normalizePhone(raw);
  return d.length >= 7 ? d.slice(-9) : null;
}

export type PhoneCustomer = { id: string; first_name: string | null; last_name: string; phone: string | null };

/** Nachschlagetabelle Schlüssel → Kunde; mehrdeutige Nummern (z. B. Familien-Festnetz) bekommen alle Treffer */
export function buildPhoneIndex<C extends PhoneCustomer>(customers: C[]) {
  const map = new Map<string, C[]>();
  for (const c of customers) {
    // Mehrere Nummern in einem Feld, getrennt durch Komma, Schrägstrich mit Leerzeichen oder „oder“
    for (const part of (c.phone || '').split(/,|;|\s\/\s|\boder\b/)) {
      const k = phoneKey(part);
      if (!k) continue;
      const list = map.get(k) || [];
      if (!list.includes(c)) list.push(c);
      map.set(k, list);
    }
  }
  return (raw: string | null | undefined): C[] => {
    const k = phoneKey(raw);
    return k ? map.get(k) || [] : [];
  };
}
