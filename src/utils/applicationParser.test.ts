import { describe, expect, it } from 'vitest';
import type { PdfLine } from '@/lib/statementParser';
import { matchAgency, parseApplicationLines } from './applicationParser';
import { parseContractFromText } from './pdfParser';

// Erfundene Zeilen im Aufbau eines BT4all-BU-Antrags (Text + x-Position), keine echten Daten
const L = (...parts: [number, string][]): PdfLine => ({ items: parts.map(([x, s]) => ({ x, x2: x + s.length * 4, s })) });

const page1 = (closer: string, collector: string, advisor: string): PdfLine[] => [
  L([57, 'Abschlussstelle'], [130, 'Inkassostelle'], [204, 'Betreuungsstelle'], [329, 'Mitarbeiternummer'], [411, 'Antragsnummer'], [493, 'Web-ID']),
  L([57, closer], [130, collector], [204, advisor], [493, '555']),
  L([57, 'Persönliche Daten']),
  L([61, 'Name'], [159, 'Mustermann'], [300, 'Akademischer Grad']),
  L([61, 'Vorname'], [159, 'Erika'], [313, 'Männlich'], [370, 'Weiblich']),
];

const rest: PdfLine[] = [
  // S. 17 (Köder, im extrahierten Text vor S. 2): maximal möglicher Beitragsaufwand
  L([57, 'Erklärung des Kunden zum maximal möglichen Beitragsaufwand']),
  L([57, 'Beitrag monatlich'], [252, '99,99 EUR']),
  // S. 2
  L([57, 'Versicherungstechnische Daten']),
  L([61, 'Vertragsbeginn'], [251, '01.04.2027'], [300, 'Produktlinie'], [505, 'Komfort']),
  L([61, 'Tarifbezeichnung'], [206, 'TARIF1 + ZUSATZ'], [300, 'Garantierte jährliche'], [514, '0,0 %']),
  L([61, 'Vertragsdauer'], [234, 'bis 01.04.2070 /'], [300, 'Karenzzeit'], [516, 'keine']),
  L([249, 'bis Endalter']),
  L([61, 'Beitragszahlungsdauer'], [234, 'bis 01.04.2067 /'], [300, 'Nikotinkonsum'], [518, 'Nein']),
  L([61, 'Jährliche Rente'], [239, '9.600,00 EUR']),
  L([61, 'Tarifbeitrag monatlich'], [255, '61,20 EUR'], [300, 'Zahlbeitrag monatlich'], [492, '44,10 EUR'], [530, '1)']),
  // S. 3: Satz steht immer da, Häkchen ist nur gezeichnet
  L([84, 'Im Rahmen der Antragsstellung wird ein bestehender Vertrag bei der NÜRNBERGER aufgehoben oder gekündigt.']),
  L([61, 'Berufsunfähigkeits-Versicherung'], [300, 'Zahlweise: monatlich'], [451, 'Zahlbeitrag'], [492, '44,10 EUR ¹']),
  // Fußzeile mit Druckdatum (nicht das Antragsdatum)
  L([57, 'BT4all 2026|LV_Berufsunfähigkeit|'], [363, '20.12.2026, 09:00:00'], [501, 'Seite 1 von 20']),
  // S. 12
  L([57, 'Antragserstellungsdatum: 18.12.2026']),
  // S. 18 (Einsteiger-Tarif, nicht gewählt)
  L([85, 'mit einer monatlichen Rente in Höhe von 1.000,00 EUR, versichert bis Alter 67']),
];

const text = (lines: PdfLine[]) => lines.map((l) => l.items.map((i) => i.s).join(' ')).join('\n');

describe('BU-Antrag (BT4all)', () => {
  const lines = [...page1('987654321', '987654300', '987654321'), ...rest];
  const app = parseApplicationLines(lines);

  it('liest Brutto, Netto, Zahlweise, Beginn, Ablauf, Laufzeit und Antragsdatum', () => {
    expect(app).toMatchObject({
      gross_premium: 61.2,
      net_premium: 44.1,
      payment_method: 'monthly',
      start_date: '2027-04-01',
      end_date: '2070-04-01',
      duration: 40, // Beitragszahlungsdauer bis 2067 minus Beginn 2027, nicht Vertragsdauer
      submission_date: '2026-12-18',
    });
  });

  it('liest Abschluss- und Betreuungsstelle getrennt, nie die Inkassostelle', () => {
    expect(app.closer_number).toBe('987654321');
    expect(app.advisor_number).toBe('987654321');
    const diff = parseApplicationLines([...page1('987 65 4322', '987654300', '987654321'), ...rest]);
    expect(diff.closer_number).toBe('987654322');
    expect(diff.advisor_number).toBe('987654321');
  });

  it('fehlende Nummer bleibt leer und wird nicht aus der anderen abgeleitet', () => {
    const only = parseApplicationLines([...page1('987654322', '987654300', ''), ...rest].map((l) => ({ items: l.items.filter((i) => i.s) })));
    expect(only.closer_number).toBe('987654322');
    expect(only.advisor_number).toBeUndefined();
  });

  it('Ersatz-Satz im Text ergibt keinen Ersatzantrag, Policennummer und Policiert-Datum bleiben leer', () => {
    expect('is_replacement' in app).toBe(false);
    const generic = parseContractFromText(text(page1('987654321', '987654300', '987654321')));
    expect(generic).toMatchObject({ customer_name: 'Mustermann', customer_firstname: 'Erika' });
    expect(generic.policy_number).toBeUndefined();
  });

  it('ohne passende Beschriftung bleibt alles leer', () => {
    expect(parseApplicationLines([L([57, 'Hausrat'], [200, 'Beitrag 12,00 EUR'])])).toEqual({});
  });

  it('Laufzeit nur bei ganzen Jahren, sonst leer', () => {
    const odd = parseApplicationLines([
      L([61, 'Vertragsbeginn'], [251, '01.03.2027']),
      L([61, 'Beitragszahlungsdauer'], [234, 'bis 01.01.2067 /']),
    ]);
    expect(odd.start_date).toBe('2027-03-01');
    expect(odd.duration).toBeUndefined();
  });
});

describe('Nummer einer Person zuordnen', () => {
  const people = [{ id: 'a', agency_number: '987 65 4321' }, { id: 'b', agency_number: '987.65.4322' }, { id: 'c', agency_number: null }];
  it('vergleicht nur Ziffern', () => {
    expect(matchAgency('987654322', people)).toBe('b');
    expect(matchAgency('987654321', people)).toBe('a');
    expect(matchAgency('111111111', people)).toBeNull();
    expect(matchAgency(undefined, people)).toBeNull();
  });
  it('mehrdeutig oder nicht freigeschaltet: niemand; eigene Nummer geht vor', () => {
    const dup = [{ id: 'x', agency_number: '987654321' }, { id: 'y', agency_number: '987 654 321' }];
    expect(matchAgency('987654321', dup)).toBeNull();
    expect(matchAgency('987654321', dup, 'y')).toBe('y');
    expect(matchAgency('987654321', [{ id: 'z', agency_number: '987654321', is_approved: false }])).toBeNull();
  });
});
