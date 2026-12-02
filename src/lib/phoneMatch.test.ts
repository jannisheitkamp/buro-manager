import { describe, expect, it } from 'vitest';
import { buildPhoneIndex, normalizePhone, phoneKey } from './phoneMatch';

describe('Anrufer erkennen', () => {
  it('macht Schreibweisen vergleichbar', () => {
    expect(normalizePhone('+49 231 1234567')).toBe('02311234567');
    expect(normalizePhone('0049 (231) 123-4567')).toBe('02311234567');
    expect(normalizePhone('0231/1234567')).toBe('02311234567');
    expect(normalizePhone('492311234567')).toBe('02311234567');
    expect(phoneKey('+49 231 1234567')).toBe(phoneKey('0231 1234567'));
    expect(phoneKey('112')).toBeNull();
    expect(phoneKey(null)).toBeNull();
  });

  it('findet Kunden, auch bei mehreren Nummern und geteiltem Festnetz', () => {
    const a = { id: 'a', first_name: 'Greta', last_name: 'Roth', phone: '0231 1234567, 0171 9876543' };
    const b = { id: 'b', first_name: 'Paul', last_name: 'Roth', phone: '+49 231 1234567' };
    const c = { id: 'c', first_name: null, last_name: 'Firma', phone: null };
    const find = buildPhoneIndex([a, b, c]);
    expect(find('+491719876543').map((x) => x.id)).toEqual(['a']);
    expect(find('02311234567').map((x) => x.id)).toEqual(['a', 'b']);
    expect(find('Unbekannt')).toEqual([]);
  });
});
