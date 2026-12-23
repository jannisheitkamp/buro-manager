import { beforeEach, describe, expect, it, vi } from 'vitest';

// Supabase liefert Fehler als { error }, ohne zu werfen: hier je Tabelle einstellbar
const results: Record<string, { error: { message: string } | null }> = {};
vi.mock('@/lib/supabase', () => ({
  supabase: {
    from: (table: string) => {
      const res = () => Promise.resolve(results[table] ?? { error: null });
      const q = { insert: res, delete: () => ({ eq: res }) };
      return q;
    },
    storage: { from: () => ({ remove: () => Promise.resolve({ error: null }) }) },
  },
}));

const { assignInboxItem } = await import('./documentInbox');
const item = { id: 'i1', file_path: 'u/x.pdf', file_name: 'x.pdf' } as Parameters<typeof assignInboxItem>[0];

describe('Eingang zuordnen', () => {
  beforeEach(() => { for (const k of Object.keys(results)) delete results[k]; });

  it('Fehler beim Ablegen wird gemeldet', async () => {
    results.customer_documents = { error: { message: 'kaputt' } };
    await expect(assignInboxItem(item, { customerId: 'c1' }, 'sonstiges', '', 'u1')).rejects.toMatchObject({ message: 'kaputt' });
  });

  it('abgelegt, aber nicht aus dem Eingang entfernt: eigene Meldung statt stillem Erfolg', async () => {
    results.share_inbox = { error: { message: 'rls' } };
    await expect(assignInboxItem(item, { customerId: 'c1' }, 'sonstiges', '', 'u1')).rejects.toThrow(/^Zugeordnet, aber nicht aus dem Eingang entfernt/);
  });

  it('alles ok', async () => {
    await expect(assignInboxItem(item, { customerId: 'c1', entryId: 'e1' }, 'antrag', 'neu.pdf', 'u1')).resolves.toBeUndefined();
  });
});
