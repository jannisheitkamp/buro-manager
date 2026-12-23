import { describe, expect, it } from 'vitest';
import { fetchAll } from './fetchAll';

// Server wie Supabase: liefert je Abruf höchstens maxRows Zeilen, ohne Fehler
const server = (total: number, maxRows: number) => {
  const rows = Array.from({ length: total }, (_, i) => ({ id: i }));
  const calls: [number, number][] = [];
  const page = (from: number, to: number) => {
    calls.push([from, to]);
    return Promise.resolve({ data: rows.slice(from, Math.min(to + 1, from + maxRows)), error: null });
  };
  return { page, calls };
};

describe('fetchAll', () => {
  it('holt alle 2.500 Zeilen bei einer Grenze von 1000', async () => {
    const s = server(2500, 1000);
    const { data, error } = await fetchAll(s.page);
    expect(error).toBeNull();
    expect(data).toHaveLength(2500);
    expect(new Set(data.map((r) => r.id)).size).toBe(2500);
  });

  it('auch wenn der Server weniger liefert als angefragt (Grenze 500)', async () => {
    const { data } = await fetchAll(server(1234, 500).page);
    expect(data.map((r) => r.id)).toEqual(Array.from({ length: 1234 }, (_, i) => i));
  });

  it('genau 1000 Zeilen und leere Tabelle', async () => {
    expect((await fetchAll(server(1000, 1000).page)).data).toHaveLength(1000);
    expect((await fetchAll(server(0, 1000).page)).data).toEqual([]);
  });

  it('Fehler wird weitergegeben', async () => {
    let n = 0;
    const res = await fetchAll((from) => Promise.resolve(n++ === 0 ? { data: [{ id: from }], error: null } : { data: null, error: { message: 'weg' } }));
    expect(res.error).toMatchObject({ message: 'weg' });
  });
});
