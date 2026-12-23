import { beforeEach, describe, expect, it, vi } from 'vitest';

// Supabase liefert Fehler als { error }, ohne zu werfen: hier je Tabelle einstellbar
const results: Record<string, { error: { message: string } | null }> = {};
const inserted: string[] = [];
const deleted: string[] = [];
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const res = () => Promise.resolve(results[table] ?? { error: null });
      const ins = () => { inserted.push(table); return Promise.resolve({ data: results[table]?.error ? null : { id: 'd1' }, error: results[table]?.error ?? null }); };
      return {
        insert: () => ({ select: () => ({ single: ins }) }),
        delete: () => ({ eq: (_c: string, id: string) => { deleted.push(`${table}:${id}`); return res(); } }),
      };
    },
    storage: { from: () => ({ remove: () => Promise.resolve({ error: null }) }) },
  },
}));

const { assignInboxItem } = await import('./documentInbox');
const item = { id: 'i1', file_path: 'u/x.pdf', file_name: 'x.pdf' } as Parameters<typeof assignInboxItem>[0];

describe('Eingang zuordnen', () => {
  beforeEach(() => { for (const k of Object.keys(results)) delete results[k]; inserted.length = 0; deleted.length = 0; });

  it('Fehler beim Ablegen wird gemeldet', async () => {
    results.customer_documents = { error: { message: 'kaputt' } };
    await expect(assignInboxItem(item, { customerId: 'c1' }, 'sonstiges', '', 'u1')).rejects.toMatchObject({ message: 'kaputt' });
  });

  it('nicht aus dem Eingang entfernt: Zuordnung wird zurückgenommen statt stillem Erfolg', async () => {
    results.share_inbox = { error: { message: 'rls' } };
    await expect(assignInboxItem(item, { customerId: 'c1' }, 'sonstiges', '', 'u1')).rejects.toThrow(/Zuordnung wurde zurückgenommen/);
    expect(deleted).toEqual(['share_inbox:i1', 'customer_documents:d1']);
  });

  it('alles ok', async () => {
    await expect(assignInboxItem(item, { customerId: 'c1', entryId: 'e1' }, 'antrag', 'neu.pdf', 'u1')).resolves.toBeUndefined();
  });
});
