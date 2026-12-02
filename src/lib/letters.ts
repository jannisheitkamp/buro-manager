// Briefe an Kunden als PDF: ein Brief pro Seite, bei Serien alle in einer Datei
import { format } from 'date-fns';

export type Letter = { recipientName: string; recipientAddress: string; subject: string; body: string };
export type Sender = { name: string; address: string; place: string };

/** Adresse in Zeilen: Zeilenumbrüche oder Kommas trennen */
export const addressLines = (a: string) => a.split(/\n|,\s*/).map((l) => l.trim()).filter(Boolean);

export async function exportLettersPdf(letters: Letter[], sender: Sender, fileName: string, today = new Date()) {
  const { default: jsPDF } = await import('jspdf');
  const doc = new jsPDF();
  const W = doc.internal.pageSize.getWidth();
  const H = doc.internal.pageSize.getHeight();
  const L = 25;
  const width = W - L - 20;

  letters.forEach((l, i) => {
    if (i > 0) doc.addPage();
    // Absender klein über dem Anschriftfeld und rechts oben
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(110);
    doc.text([sender.name, ...addressLines(sender.address)].join(' · '), L, 45);
    doc.setTextColor(0);
    doc.setFontSize(10);
    doc.text([sender.name, ...addressLines(sender.address)], W - 20, 25, { align: 'right' });

    // Empfänger
    doc.setFontSize(11);
    doc.text([l.recipientName, ...addressLines(l.recipientAddress)], L, 52);

    // Ort, Datum
    doc.setFontSize(10);
    doc.text(`${sender.place ? `${sender.place}, ` : ''}${format(today, 'dd.MM.yyyy')}`, W - 20, 95, { align: 'right' });

    let y = 108;
    if (l.subject.trim()) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(11);
      const subject = doc.splitTextToSize(l.subject.trim(), width) as string[];
      doc.text(subject, L, y);
      doc.setFont('helvetica', 'normal');
      y += subject.length * 5.5 + 8;
    }
    doc.setFontSize(11);
    for (const para of l.body.split('\n')) {
      const lines = para.trim() ? (doc.splitTextToSize(para, width) as string[]) : [''];
      for (const line of lines) {
        if (y > H - 20) {
          doc.addPage();
          y = 25;
        }
        doc.text(line, L, y);
        y += 5.5;
      }
    }
  });

  doc.save(`${fileName.replace(/[^\p{L}\p{N}]+/gu, '_')}.pdf`);
}
