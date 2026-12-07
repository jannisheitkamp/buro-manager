import { describe, expect, it } from 'vitest';
import { buildNameIndex, isSensitive } from './privacy';

const idx = buildNameIndex(['Lea Brandt', 'Jannis Heitkamp', 'Muster & Partner GmbH'], ['Autohaus Service Kalies']);

describe('Privatsphäre-Modus', () => {
  it('erkennt Namen, auch einzeln', () => {
    expect(isSensitive('Neuer Termin von Lea Brandt', idx)).toBe(true);
    expect(isSensitive('Heitkamp', idx)).toBe(true);
    expect(isSensitive('Muster & Partner GmbH', idx)).toBe(true);
    expect(isSensitive('Autohaus Service Kalies', idx)).toBe(true);
  });
  it('erkennt Beträge, Nummern, E-Mails und Adressen', () => {
    expect(isSensitive('1.002 LW', idx)).toBe(true);
    expect(isSensitive('49,90 €', idx)).toBe(true);
    expect(isSensitive('850', idx)).toBe(true);
    expect(isSensitive('0170 1234567', idx)).toBe(true);
    expect(isSensitive('lea@example.com', idx)).toBe(true);
    expect(isSensitive('Hauptstr. 5', idx)).toBe(true);
  });
  it('lässt Oberfläche, Daten und kleine Zahlen sichtbar', () => {
    expect(isSensitive('Anfragen von der Website', idx)).toBe(false);
    expect(isSensitive('07.12.2026', idx)).toBe(false);
    expect(isSensitive('14:30 Uhr', idx)).toBe(false);
    expect(isSensitive('Dezember 2026', idx)).toBe(false);
    expect(isSensitive('4 Anfragen', idx)).toBe(false);
    expect(isSensitive('Service', idx)).toBe(false);
    expect(isSensitive('Partner', idx)).toBe(false);
  });
});
