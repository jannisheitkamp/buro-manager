import { describe, expect, it } from 'vitest';
import { ledgerTotals, linesFromTextItems, missingExtracts, normalizePolicy, parseMoney, parseStatement, sameAgent, type Extract, type PdfLine } from './statementParser';
import { calcCommission } from './products';

// Alle Namen, Nummern und Kennzeichen in diesen Schnipseln sind erfunden.

/** Text im Layout von `pdftotext -layout` in Zeilen mit x-Positionen umwandeln (eine Spalte = ein Zeichen) */
function linesFromLayout(text: string): PdfLine[] {
  return text.split('\n').map((row) => {
    const items = [];
    const re = /\S+(?: \S+)*/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(row))) items.push({ x: m.index, x2: m.index + m[0].length, s: m[0] });
    return { items };
  });
}
const parse = (text: string) => parseStatement(linesFromLayout(text));

const LEDGER_HEAD = `
Nürnberg, 29.04.2026
Vermittler-Nummer 999.99.9999
Beleg-    Verwendungszweck                                                 zu Ihren       zu Ihren
Nr.                                                                        Lasten EUR     Gunsten EUR`;

describe('Kontoauszug', () => {
  it('erkennt Auszahlung, Gutschrift und Salden über die Spalte', () => {
    const s = parse(`
Kontoauszug Nr. 10 vom 29.04.2026          Konto 999.99.9999.70.01 - Provision${LEDGER_HEAD}
                                                   Alter Kontostand                             192,34
                           gebucht in 04/2026
 81039    Provisionsauszahlung                                                   192,34
                                                  Zwischensummen                 192,34
                                                  Zwischensaldo                  192,34
                           gebucht in 05/2026
 26021    Vmt.Liste v. 28.04.26 NLV Abschlußprovision       05.26                               548,94
                                                  Zwischensummen                                548,94
                                                  Zwischensaldo                                 548,94

                                                  Neuer Kontostand                              548,94`);
    expect(s.date).toBe('2026-04-29');
    expect(s.agentNumber).toBe('999.99.9999');
    expect(s.extracts).toHaveLength(1);
    const e = s.extracts[0];
    expect(e).toMatchObject({ subAccount: '70.01', no: 10, date: '2026-04-29', balanceBefore: 192.34, balanceAfter: 548.94 });
    expect(e.lines).toEqual([
      { bookingNo: '81039', text: 'Provisionsauszahlung', bookingMonth: null, amount: -192.34, kind: 'payout' },
      { bookingNo: '26021', text: 'Vmt.Liste v. 28.04.26 NLV Abschlußprovision', bookingMonth: '05.26', amount: 548.94, kind: 'credit' },
    ]);
    expect(s.checks.find((c) => c.message.startsWith('Kontoauszug'))?.ok).toBe(true);
  });

  it('liest einen negativen Saldo aus der Lasten-Spalte', () => {
    const s = parse(`
Kontoauszug Nr. 24 vom 14.10.2026          Konto 999.99.9999.70.01 - Provision${LEDGER_HEAD}
                                                   Alter Kontostand                               0,00
 26052    Vmt.Liste v. 13.10.26 NAV Courtage                10.26                 3,91
                                                  Neuer Kontostand                3,91`);
    const e = s.extracts[0];
    expect(e.lines[0]).toMatchObject({ amount: -3.91, kind: 'debit', bookingMonth: '10.26' });
    expect(e.balanceAfter).toBe(-3.91);
  });

  it('meldet eine falsche Saldo-Fortschreibung', () => {
    const s = parse(`
Kontoauszug Nr. 3 vom 29.04.2026          Konto 999.99.9999.91.01 - Stores+Kaution${LEDGER_HEAD}
                                                   Alter Kontostand                              47,25
 26021    Vmt.Liste v. 28.04.26 NLV Stornoreserve           05.26                                61,01
                                                  Neuer Kontostand                              100,00`);
    expect(s.extracts[0].subAccount).toBe('91.01');
    expect(s.checks.filter((c) => !c.ok).length).toBeGreaterThan(0);
  });
});

const LIFE_FIRST = `
Listenart                 Abschlussprovision mit Stornoreserve        Währung       EUR                   29.04.2026
Vermittler-Nummer          999.99.9999                                             MA-ID         100001                                                       Seite 1
                                                NÜRNBERGER Lebensversicherung AG (01)
                           gebucht in 05/2026
Beleg-Nr. 26021
BA/VSNR             02/222000000001                                      Sparte                    Lebensversicherung          Ref. Vermittler
Name VN             MUSTERMANN MAX                                       Beginn/Ablauf             01.05.2026 / 01.05.2073     Zahlweise         Monatlich
Vorgang             PROVISION                                            Fälligkeit                01.05.2026                  Zahlweg
Auslöser            NEUVERTRAG                                           Antrag/Prov-Ber. von      22.04.2026                  Inkassobeitrag
Zusatz-Info         1. Vers.Person:         MUSTERMANN MAX               Dauer:                    47 Jahre                    Jahresbeitrag:    600,00
                    Versicherungssumme:     28.200,00                    für die Zeit vom          01.05.2026 bis 01.06.2026
Tarife              NFX3300                                                                                                                        210,00
                                                                         Buchung                   Abschlussprovision                              189,00
                                                                                                   Stornoreserve                                    21,00`;

const LIFE_SECOND = `
BA/VSNR             02/222000000002                                      Sparte                    Lebensversicherung          Ref. Vermittler
Name VN             MUSTERFRAU ERIKA                                     Beginn/Ablauf             01.05.2026 / 01.05.2068     Zahlweise         Monatlich
Zusatz-Info         1. Vers.Person:         MUSTERFRAU ERIKA             Dauer:                    42 Jahre                    Jahresbeitrag:    793,56
Tarife              B(2025)P                                                                                                                          0,06
                    ABZ(2025)                                                                                                                         1,21
                    SBU3301DC                                                                                                                      398,68
                                                                         Buchung                   Abschlussprovision                              359,94
                                                                                                   Stornoreserve                                    40,01
Endsummen           Abschlussprovision    Mai 26                         Beleg-Nummer 26021        Unterkonto 70.01                                548,94
                    Stornoreserve         Mai 26                         Beleg-Nummer 26021        Unterkonto 91.01                                 61,01`;

const PAGE_BREAK = `
Listenart                 Abschlussprovision mit Stornoreserve        Währung       EUR                   29.04.2026
Vermittler-Nummer          999.99.9999                                             MA-ID         100001                                                       Seite 2
                                                NÜRNBERGER Lebensversicherung AG (01)`;

describe('Detailbelege im Block-Format', () => {
  it('liest zwei Leben-Verträge in einem Beleg mit Stornoreserve', () => {
    const s = parse(LIFE_FIRST + LIFE_SECOND);
    expect(s.maId).toBe('100001');
    expect(s.items).toHaveLength(2);
    const [a, b] = s.items;
    expect(a).toMatchObject({
      bookingNo: '26021', company: '01', policyRaw: '02/222000000001', policyNorm: '222000000001', customer: 'MUSTERMANN MAX',
      line: 'Lebensversicherung', kind: 'abschluss', paymentMethod: 'monthly', start: '2026-05-01', end: '2073-05-01',
      trigger: 'NEUVERTRAG', applicationDate: '2026-04-22', dueDate: '2026-05-01', duration: 47, yearlyPremium: 600,
      periodFrom: '2026-05-01', periodTo: '2026-06-01', bookingMonth: '2026-05', paid: 189, reserve: 21,
    });
    expect(a.tariffs).toEqual([{ name: 'NFX3300', amount: 210 }]);
    expect(b).toMatchObject({ policyNorm: '222000000002', duration: 42, yearlyPremium: 793.56, paid: 359.94, reserve: 40.01 });
    expect(b.tariffs.map((t) => t.name)).toEqual(['B(2025)P', 'ABZ(2025)', 'SBU3301DC']);
    // „Abschlussprovision“ mitten in der Endsummen-Zeile ist kein Betrag des Postens
    expect(s.endTotals).toEqual([
      { bookingNo: '26021', subAccount: '70.01', label: 'Abschlussprovision', month: '2026-05', amount: 548.94 },
      { bookingNo: '26021', subAccount: '91.01', label: 'Stornoreserve', month: '2026-05', amount: 61.01 },
    ]);
  });

  it('gleicht Posten, Endsummen und Kontoauszug je Beleg ab', () => {
    const ledger = `
Kontoauszug Nr. 10 vom 29.04.2026          Konto 999.99.9999.70.01 - Provision${LEDGER_HEAD}
                                                   Alter Kontostand                               0,00
 26021    Vmt.Liste v. 28.04.26 NLV Abschlußprovision       05.26                               548,94
                                                  Neuer Kontostand                              548,94
Kontoauszug Nr. 3 vom 29.04.2026          Konto 999.99.9999.91.01 - Stores+Kaution${LEDGER_HEAD}
                                                   Alter Kontostand                               0,00
 26021    Vmt.Liste v. 28.04.26 NLV Stornoreserve           05.26                                61,01
                                                  Neuer Kontostand                               61,01`;
    const s = parse(ledger + LIFE_FIRST + LIFE_SECOND);
    expect(s.checks).toHaveLength(4);
    expect(s.checks.every((c) => c.ok)).toBe(true);

    const wrong = parse(ledger.replace('548,94\n                                                  Neuer', '500,00\n                                                  Neuer') + LIFE_FIRST + LIFE_SECOND);
    expect(wrong.checks.some((c) => !c.ok && c.message.startsWith('Beleg 26021 (70.01)'))).toBe(true);
  });

  it('überspringt einen Seitenumbruch mitten im Beleg', () => {
    const s = parse(LIFE_FIRST + PAGE_BREAK + LIFE_SECOND);
    expect(s.items.map((i) => [i.policyNorm, i.paid, i.reserve])).toEqual([
      ['222000000001', 189, 21],
      ['222000000002', 359.94, 40.01],
    ]);
    expect(s.endTotals).toHaveLength(2);
  });

  it('liest Buchung und Korrektur desselben KV-Vertrags (netto 0)', () => {
    const s = parse(`
Listenart                 Abschlussprovision                   Währung       EUR                   05.02.2026
                                                NÜRNBERGER Krankenversicherung AG (21)
Beleg-Nr. 26006
BA/VSNR             09/5000001                                        Sparte                    Krankenversicherung         Ref. Vermittler
Auslöser            Einzelbuchung                                     Antrag/Prov-Ber. von      05.01.2026                  Inkassobeitrag
Zusatz-Info         1. Vers.Person:         MUSTER LISA               für die Zeit vom          01.02.2026 bis 01.03.2026
                    Abschlussprovision
Tarife              Z80 EINZEL                                                                                     22,00          3,00 MB        66,00
                                                                      Buchung                   Abschlussprovision                               66,00
BA/VSNR             09/5000001                                        Sparte                    Krankenversicherung         Ref. Vermittler
                    Provisionskorrektur
Tarife              Z80 EINZEL                                                                                     22,00-         3,00 MB        66,00-
                                                                      Buchung                   Abschlussprovision                               66,00-`);
    expect(s.items.map((i) => [i.policyNorm, i.company, i.kind, i.paid, i.trigger])).toEqual([
      ['5000001', '21', 'abschluss', 66, 'Einzelbuchung'],
      ['5000001', '21', 'korrektur', -66, null],
    ]);
    expect(s.items[1].tariffs).toEqual([{ name: 'Z80 EINZEL', amount: -66 }]);
  });

  it('liest KFZ mit SF-Berichtigung und Risikowegfall', () => {
    const s = parse(`
Listenart                 Abschlussprovision                   Währung       EUR                   06.08.2026
                                                NÜRNBERGER Allgemeine Versicherungs-AG (02)
Beleg-Nr. 26040
BA/VSNR             32/700000001                                     Sparte                    KFZ                           Ref. Vermittler
Auslöser            BERICHTIGUNG DER SF-KLASSE KH                    Antrag/Prov-Ber. von      22.07.2026                    Inkassobeitrag
Retouren-Grund      VERTRAGSÄND. TECHN.                              Änd.beginn                22.07.2026                    davon VSteuer
                                                                     SFR                       Courtageberechtigter Betrag   Courtage-Satz    Courtage
Tarife              KFZ HAFTPFLICHT                       32 %                                                  197,34-             3,00 %         5,92-
                    KFZ HAFTPFLICHT                       32 %                                                   98,67              3,00 %         2,96
                                                                     Buchung                   Abschlussprovision                                  2,96-
BA/VSNR             32/700000001                                     Sparte                    KFZ                           Ref. Vermittler
Auslöser            ABRECHNUNG NACH TAGEN                            Antrag/Prov-Ber. von      22.07.2026                    Inkassobeitrag
Retouren-Grund      RISIKOWEGFALL                                    Änd.beginn                24.08.2026                    davon VSteuer
Zusatz-Info         amtliches Kennzeichen    XX-YY 123               für die Zeit vom          24.08.2026 bis 22.10.2026     Hauptfälligkeit   22.07.
                                                                     SFR                       Courtageberechtigter Betrag   Courtage-Satz    Courtage
Tarife              KFZ HAFTPFLICHT                       32 %                                                   86,00-             3,00 %         2,58-
                                                                     Buchung                   Abschlussprovision                                  2,58-`);
    const [a, b] = s.items;
    expect(a).toMatchObject({ kind: 'courtage', company: '02', trigger: 'BERICHTIGUNG DER SF-KLASSE KH', returnReason: 'VERTRAGSÄND. TECHN.', paid: -2.96 });
    expect(a.tariffs.map((t) => t.amount)).toEqual([-5.92, 2.96]);
    expect(b).toMatchObject({ kind: 'courtage', returnReason: 'RISIKOWEGFALL', plate: 'XX-YY 123', periodFrom: '2026-08-24', periodTo: '2026-10-22', paid: -2.58 });
  });
});

describe('Bestandspflege im Tabellen-Format', () => {
  it('liest eine negative Zeile mit Satz und Beitrag', () => {
    const s = parse(`
Listenart                 Bestandspflege                       Währung       EUR                   14.10.2026
                                                NÜRNBERGER Allgemeine Versicherungs-AG (02)
BA       VSNR         Versich.-      Fällig     Bemerkung        Zusatz-          Zahl-      Zahl-    1.     Brutto-   Court.berecht.-   Courtage-     Court.-
                      nehmer                                      info            weise       weg    Jahr    beitrag     Beitrag            satz       Betrag
                           gebucht in 10/2026
Beleg-Nr. 26052
 54   17000001      MUSTER KLA    01.10.2026   PROVISION    BEITR.NACH            1/2        VMT                                52,12-        7,50 %             3,91-
Endsummen           Courtage                     Okt 26             Beleg-Nummer 26052    Unterkonto 70.01                                                       3,91-`);
    expect(s.items).toHaveLength(1);
    expect(s.items[0]).toMatchObject({
      bookingNo: '26052', company: '02', policyRaw: '54 17000001', policyNorm: '17000001', customer: 'MUSTER KLA', kind: 'bestandspflege',
      dueDate: '2026-10-01', paymentMethod: 'half_yearly', trigger: 'PROVISION BEITR.NACH', courtageBase: -52.12, courtageRate: 7.5,
      bookingMonth: '2026-10', paid: -3.91,
    });
    expect(s.endTotals[0]).toEqual({ bookingNo: '26052', subAccount: '70.01', label: 'Courtage', month: '2026-10', amount: -3.91 });
  });
});

describe('Hilfsfunktionen', () => {
  it('normalisiert die VSNR', () => {
    expect(normalizePolicy('02/222000000001')).toBe('222000000001');
    expect(normalizePolicy('54  17000001')).toBe('17000001');
    expect(normalizePolicy('54 17000001')).toBe('17000001');
    expect(normalizePolicy('09/0005000001')).toBe('5000001');
    expect(normalizePolicy('765-000-001')).toBe('765000001');
    expect(normalizePolicy('')).toBe('');
  });

  it('liest Beträge mit nachgestelltem Minus und Tausenderpunkt', () => {
    expect(parseMoney('3,91-')).toBe(-3.91);
    expect(parseMoney('28.200,00')).toBe(28200);
    expect(parseMoney('0,06')).toBe(0.06);
  });

  it('findet Lücken in den Kontoauszug-Nummern je Jahr', () => {
    const ex = [1, 2, 4].map((no) => ({ subAccount: '70.01', no, date: '2026-03-01' }));
    expect(missingExtracts([...ex, { subAccount: '91.01', no: 1, date: '2026-04-01' }, { subAccount: '70.01', no: 1, date: '2027-01-10' }]))
      .toEqual([{ subAccount: '70.01', year: 2026, no: 3 }]);
  });

  it('summiert Gutschriften, Auszahlungen und Reserve über mehrere Auszüge', () => {
    const ex = (subAccount: string, no: number, date: string, before: number, after: number, lines: [number, 'credit' | 'debit' | 'payout'][]): Extract => ({
      subAccount, no, date, balanceBefore: before, balanceAfter: after,
      lines: lines.map(([amount, kind]) => ({ bookingNo: '1', text: '', bookingMonth: null, amount, kind })),
    });
    const t = ledgerTotals([
      ex('70.01', 2, '2026-02-10', 1, -2, [[-3, 'debit']]),
      ex('70.01', 1, '2026-01-10', 0.5, 1, [[10.25, 'credit'], [-9.75, 'payout']]),
      ex('91.01', 1, '2026-01-10', 0, 4.5, [[4.5, 'credit']]),
    ]);
    expect(t).toMatchObject({ credits: 7.25, payouts: 9.75, reserve: 4.5, openingBalance: 0.5, closingBalance: -2, closingDate: '2026-02-10' });
    expect(t.negative).toEqual([{ date: '2026-02-10', balance: -2 }]);
  });

  it('vergleicht Vermittlernummern ohne Punkte', () => {
    expect(sameAgent('123.45.6789', '123456789')).toBe(true);
    expect(sameAgent('123.45.6789', '123.45.6788')).toBe(false);
    expect(sameAgent('', '')).toBe(false);
  });

  it('richtet gedrehte Seiten (Bestandspflege-Tabellen) in Leserichtung aus', () => {
    const lines = linesFromTextItems([
      { str: '17000001', transform: [0, 8, -8, 0, 207, 71], width: 34 },
      { str: '54', transform: [0, 8, -8, 0, 207, 54], width: 8 },
      { str: 'BA', transform: [0, 8, -8, 0, 153, 51], width: 11 },
    ]);
    // gedreht: Zeile = x, Leserichtung = y (nach oben)
    expect(lines.map((l) => l.items.map((i) => [i.s, i.x, i.x2]))).toEqual([[['BA', 51, 62]], [['54', 54, 62], ['17000001', 71, 105]]]);
  });
});

describe('Provisionsregeln laut Abrechnung', () => {
  const base = { net: 0, factor: 12, installments: 0, contractSum: 0, lvFactor: 0 };
  it('Fondsrente: 50 € × 12 × min(47, 35) × 10 ‰ = 210,00', () => {
    expect(calcCommission('promille_sum', { ...base, gross: 50, rate: 10, duration: 47 }).commission).toBeCloseTo(210, 2);
  });
  it('BU: 793,56 × 42 × 12 ‰ (Bewertungszeitraum 45) = 399,95', () => {
    const c = calcCommission('promille_sum', { ...base, gross: 66.13, rate: 12, duration: 42, maxYears: 45 }).commission;
    expect(Math.round(c * 100) / 100).toBe(399.95);
  });
  it('PHV: Courtage vom Netto 58,37 / 1,19 = 49,05 → 7,5 % = 3,68', () => {
    const net = Math.round((58.37 / 1.19) * 100) / 100;
    expect(net).toBe(49.05);
    const c = calcCommission('courtage_rate', { ...base, net, gross: 58.37, factor: 1, rate: 7.5, duration: 0, installments: 1 }).commission;
    expect(Math.round(c * 100) / 100).toBe(3.68);
  });
});
