/**
 * Alle Zeilen einer Abfrage seitenweise holen. Supabase liefert je Abruf höchstens „Max rows“
 * (Standard 1000) und schneidet den Rest ohne Fehler ab. Es wird weitergeblättert, bis eine
 * Seite leer ist; so klappt es auch, wenn der Server weniger als pageSize liefert.
 * Die Abfrage braucht eine eindeutige Sortierung (z. B. zusätzlich .order('id')), sonst können
 * Zeilen zwischen zwei Seiten doppelt kommen oder fehlen.
 */
type PageResult<T> = { data: T[] | null; error: unknown };

export async function fetchAll<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<T>>,
  pageSize = 1000,
): Promise<{ data: T[]; error: { message?: string } | null }> {
  const out: T[] = [];
  for (let i = 0; i < 200; i += 1) {
    const { data, error } = await page(out.length, out.length + pageSize - 1);
    if (error) return { data: out, error: error as { message?: string } };
    if (!data || data.length === 0) break;
    out.push(...data);
  }
  return { data: out, error: null };
}
