import { describe, expect, it } from 'vitest';
import { appointmentSentence, customerVars, missingVars, niceList, niceName, renderTemplate, STARTER_TEMPLATES, unknownVars } from './templates';

describe('Textvorlagen', () => {
  const c = { first_name: 'Greta', last_name: 'Roth', contact_person: null };
  const vars = customerVars(c, 'Alex Berger', { Lücke: 'Hausrat' }, new Date('2026-12-02T10:00:00'));

  it('ersetzt Platzhalter, auch in anderer Schreibweise', () => {
    expect(renderTemplate('Hallo {Vorname} {nachname}, es fehlt {LÜCKE}. {Berater}, {Datum}', vars)).toBe('Hallo Greta Roth, es fehlt Hausrat. Alex Berger, 02.12.2026');
  });

  it('leert bekannte Platzhalter ohne Wert und lässt unbekannte stehen', () => {
    expect(renderTemplate('{Versicherer}|{Vornme}', vars)).toBe('|{Vornme}');
  });

  it('meldet fehlende Werte und Tippfehler', () => {
    expect(missingVars('{Vorname} {Versicherer} {Frist}', vars)).toEqual(['Versicherer', 'Frist']);
    expect(unknownVars('{Vorname} {Vornme} {Datum}')).toEqual(['Vornme']);
  });

  it('Startvorlagen nutzen nur bekannte Platzhalter', () => {
    for (const t of STARTER_TEMPLATES) expect(unknownVars(`${t.subject} ${t.body}`)).toEqual([]);
  });

  it('schreibt Kürzel aus und verbindet Listen lesbar', () => {
    expect(niceName('PHV')).toBe('Privathaftpflichtversicherung');
    expect(niceName('KFZ')).toBe('Kfz-Versicherung');
    expect(niceName('Rechtsschutz')).toBe('Rechtsschutzversicherung');
    expect(niceName('Altersvorsorge')).toBe('Altersvorsorge');
    expect(niceName('Hausrat Plus')).toBe('Hausrat Plus');
    expect(niceList(['PHV', 'UNF', 'BU'])).toBe('Privathaftpflichtversicherung, Unfallversicherung und Berufsunfähigkeitsversicherung');
    expect(niceList(['HR'])).toBe('Hausratversicherung');
  });

  it('Terminsatz mit und ohne Buchungslink', () => {
    expect(appointmentSentence('https://calendly.com/alex')).toContain('https://calendly.com/alex');
    expect(appointmentSentence(null)).toContain('Wunschtermin');
    const v = customerVars(c, 'Alex', {}, new Date(), 'https://calendly.com/alex');
    expect(renderTemplate('{Terminlink}', v)).toBe('https://calendly.com/alex');
    expect(missingVars('{Terminlink}', customerVars(c, 'Alex'))).toEqual(['Terminlink']);
  });
});
