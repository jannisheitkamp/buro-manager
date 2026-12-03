import { describe, expect, it } from 'vitest';
import { checkDigit, parseAddress, parseIdText, parseMrz, titleCase } from './idCard';

describe('Ausweis auslesen', () => {
  it('rechnet Prüfziffern nach ICAO', () => {
    expect(checkDigit('640812')).toBe(5);
    expect(checkDigit('T22000129')).toBe(3);
  });

  it('liest die Rückseite des Personalausweises (Musterausweis)', () => {
    const r = parseMrz(['IDD<<T220001293<<<<<<<<<<<<<<<', '6408125<2010315D<<<<<<<<<<<<<4', 'MUSTERMANN<<ERIKA<<<<<<<<<<<<<']);
    expect(r).toMatchObject({ lastName: 'Mustermann', firstName: 'Erika', birthDate: '1964-08-12', expiry: '2020-10-31', verified: true });
  });

  it('verkraftet typische Lesefehler', () => {
    const r = parseMrz(['IDD<<T22OOO1293<<<<<<<<<<<<<<<', '64O8125 <2010315D<<<<<<<<<<<<<4', 'MUSTERMANN<<ERIKA<MARIA«<<<<<KKK']);
    expect(r).toMatchObject({ lastName: 'Mustermann', firstName: 'Erika Maria', birthDate: '1964-08-12', verified: true });
  });

  it('liest den Reisepass', () => {
    const r = parseMrz(['P<D<<MUSTERMANN<<ERIKA<<<<<<<<<<<<<<<<<<<<<<', 'C01X00T478D<<6408125F2702283<<<<<<<<<<<<<<<4']);
    expect(r).toMatchObject({ lastName: 'Mustermann', firstName: 'Erika', birthDate: '1964-08-12', expiry: '2027-02-28', verified: true });
  });

  it('erkennt Geburtsjahre nach 2000', () => {
    const r = parseMrz(['IDD<<L01X00T471<<<<<<<<<<<<<<<', '0503127<3108125D<<<<<<<<<<<<<0', 'MUELLER<<JONAS<<<<<<<<<<<<<<<<']);
    expect(r?.birthDate).toBe('2005-03-12');
    expect(r?.lastName).toBe('Mueller');
  });

  it('findet die Anschrift', () => {
    expect(parseAddress(['ANSCHRIFT / ADDRESS', '51147 KÖLN', 'HEIDESTRASSE 17'])).toBe('Heidestraße 17, 51147 Köln');
    expect(parseAddress(['Anschrift', 'AM HOMBRUCHSKAMP 6 A', '44225 DORTMUND'])).toBe('Am Hombruchskamp 6a, 44225 Dortmund');
    expect(parseAddress(['60311 FRANKFURT AM MAIN', 'ZEIL 1'])).toBe('Zeil 1, 60311 Frankfurt am Main');
    expect(parseAddress(['nichts brauchbares'])).toBeNull();
  });

  it('setzt alles zusammen und nimmt sonst das Datum der Vorderseite', () => {
    const back = parseIdText('6408125<2010315D<<<<<<<<<<<<<4\nMUSTERMANN<<ERIKA<<<<<<<<<<<<<', 'ANSCHRIFT\n51147 KÖLN\nHEIDESTRASSE 17');
    expect(back).toMatchObject({ lastName: 'Mustermann', address: 'Heidestraße 17, 51147 Köln' });
    const front = parseIdText('', 'Geburtstag 12.08.1964 in Berlin');
    expect(front).toMatchObject({ birthDate: '1964-08-12', lastName: null, verified: false });
  });

  it('schreibt Namen und Orte schön', () => {
    expect(titleCase('HANS-PETER')).toBe('Hans-Peter');
    expect(titleCase('OSTPREUSSENSTRASSE')).toBe('Ostpreussenstraße');
  });
});
