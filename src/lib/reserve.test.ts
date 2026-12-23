import { describe, expect, it } from 'vitest';
import { reserveSplit } from './reserve';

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
