import { linesFromTextItems, type PdfLine, type RawTextItem } from '@/lib/statementParser';

// pdf.js wird erst geladen, wenn wirklich ein PDF gelesen wird (spart ~1 MB beim Seitenaufruf).
// Der Worker kommt aus dem eigenen Build statt von einem fremden CDN.
export const extractPdfText = async (file: File, maxPages: number): Promise<string> => {
    const [pdfjs, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const fileBuffer = await file.arrayBuffer();
    const doc = await pdfjs.getDocument({ data: fileBuffer }).promise;
    const pages = Math.min(doc.numPages || 0, maxPages);
    let text = '';

    for (let i = 1; i <= pages; i += 1) {
        const page = await doc.getPage(i);
        const content = await page.getTextContent();
        const rows = new Map<number, { y: number; parts: { x: number; str: string }[] }>();
        
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        const items: any[] = content.items || [];

        items.forEach(it => {
            const str = (it?.str || '').toString().trim();
            const tr = it?.transform;
            const x = Array.isArray(tr) ? Number(tr[4] || 0) : 0;
            const y = Array.isArray(tr) ? Number(tr[5] || 0) : 0;
            if (!str) return;

            const key = Math.round(y / 2) * 2;
            const row = rows.get(key) || { y, parts: [] };
            row.parts.push({ x, str });
            rows.set(key, row);
        });

        const lines = Array.from(rows.values())
            .sort((a, b) => b.y - a.y)
            .map(r => r.parts.sort((a, b) => a.x - b.x).map(p => p.str).join(' ').trim())
            .filter(Boolean);

        text += `\n${lines.join('\n')}\n`;
    }

    return text.trim();
};

/**
 * Alle Seiten als Zeilen mit x-Positionen (für die Vermittlerabrechnung: Spalten „Lasten“/„Gunsten“).
 * Die Zeilenbildung macht der reine Parser, damit App und Tests dasselbe rechnen.
 */
export const extractPdfLines = async (file: File): Promise<PdfLine[]> => {
    const [pdfjs, worker] = await Promise.all([
        import('pdfjs-dist'),
        import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
    ]);
    pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
    const doc = await pdfjs.getDocument({ data: await file.arrayBuffer() }).promise;
    const lines: PdfLine[] = [];
    for (let i = 1; i <= doc.numPages; i += 1) {
        const content = await (await doc.getPage(i)).getTextContent();
        lines.push(...linesFromTextItems(content.items as RawTextItem[]));
    }
    return lines;
};
