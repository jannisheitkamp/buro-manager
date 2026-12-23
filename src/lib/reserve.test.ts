import { describe, expect, it } from 'vitest';
import { netOfReserve, reserveByEntry, reserveSplit } from './reserve';

const e = (id: string, category: string, policy: string, amount: number) => ({ id, category, policy_number: policy, commission_amount: amount });

describe('reserveSplit', () => {
  it('nimmt die echte Reserve aus der Abrechnung, sonst 10 % Schätzung nur bei Leben', () => {
    const s = reserveSplit(
      [e('a', 'life', '02/900000001', 262.38), e('b', 'life', '900000002', 210), e('c', 'health', '900000003', 66)],
      [{ policy_norm: '900000001', entry_id: null, amount_reserve: 26.25 }],
    );
    expect(s).toEqual({ paid: 491.13, reserve: 47.25, estimated: true });
  });

  it('Satz am Vertrag geht vor der Schätzung, auch außerhalb von Leben', () => {
    const s = reserveSplit([{ ...e('a', 'life', '1', 100), liability_rate: 5 }, { ...e('b', 'health', '2', 50), liability_rate: 10 }], []);
    expect(s).toEqual({ paid: 140, reserve: 10, estimated: true });
  });

  it('Hand-Verknüpfung geht vor, ohne Schätzung', () => {
    const s = reserveSplit([e('a', 'life', '', 100)], [{ policy_norm: '1', entry_id: 'a', amount_reserve: 9.99 }]);
    expect(s).toEqual({ paid: 90.01, reserve: 9.99, estimated: false });
  });
});

describe('Provision nach Stornoreserve je Vertrag', () => {
  it('BU 307,41 € mit geschätzten 10 %: 276,67 €, 30,74 € in Reserve', () => {
    const bu = e('a', 'life', '', 307.41);
    const r = reserveByEntry([bu], []).get('a');
    expect(r).toEqual({ reserve: 30.74, estimated: true });
    expect(netOfReserve(bu, r)).toBe(276.67);
  });

  it('ohne Reserve (z. B. Courtage) bleibt der Betrag, kein Eintrag', () => {
    const phv = e('b', 'property', '', 58.37);
    expect(reserveByEntry([phv], []).has('b')).toBe(false);
    expect(netOfReserve(phv, undefined)).toBe(58.37);
  });

  it('Summe der Zeilen = ausgezahlt laut reserveSplit, centgenau', () => {
    const list = [e('a', 'life', '', 307.41), e('b', 'life', '900000001', 262.38), e('c', 'property', '', 3.33), e('d', 'life', '', 0.15), e('f', 'life', '', 99.99)];
    const items = [{ policy_norm: '900000001', entry_id: null, amount_reserve: 26.25 }];
    const per = reserveByEntry(list, items);
    const rows = list.map((x) => netOfReserve(x, per.get(x.id)));
    const sumRows = Math.round(rows.reduce((a, b) => a + Math.round(b * 100), 0)) / 100;
    expect(sumRows).toBe(reserveSplit(list, items).paid);
  });
});
