import { describe, expect, it } from 'vitest';
import { findDuplicates, pdfFormFill } from './contractForm';

// Erfundene Werte
const people = [
  { id: 'me', agency_number: '900000001', full_name: 'Ich', is_approved: true },
  { id: 'kollege', agency_number: '900000002', full_name: 'Kollege', is_approved: true },
];
const today = '2026-12-23';

describe('PDF ins Formular', () => {
  it('zweites PDF: was es nicht enthält, wird zurückgesetzt statt vom ersten übernommen', () => {
    const first = pdfFormFill(
      { customer_name: 'Muster', customer_firstname: 'Anna', policy_number: 'P-1', start_date: '2027-01-01', category: 'life', sub_category: 'BU', net_premium: 30, payment_method: 'monthly' },
      { gross_premium: 45, end_date: '2070-01-01', duration: 43, submission_date: '2026-12-20', closer_number: '900000002', advisor_number: '900000002' },
      people, 'me', today,
    );
    expect(first.values).toMatchObject({ customerName: 'Muster', grossPremium: 45, duration: 43, closedBy: 'kollege', managedBy: 'kollege' });
    expect(first.others).toEqual(['Abschlussstelle: Kollege', 'Betreuungsstelle: Kollege']);

    const second = pdfFormFill({ customer_name: 'Beispiel', category: 'property', sub_category: 'PHV' }, {}, people, 'me', today);
    expect(second.values).toEqual({
      customerName: 'Beispiel', customerFirstname: '', policyNumber: '',
      category: 'property', subCategory: 'PHV',
      startDate: '', endDate: '', submissionDate: today,
      netPremium: '', grossPremium: '', paymentMethod: 'monthly', duration: 1,
      closedBy: 'me', managedBy: 'me',
    });
  });

  it('Antragswerte gehen vor den allgemeinen, unbekannte Nummer bleibt bei mir', () => {
    const r = pdfFormFill({ net_premium: 99, payment_method: 'yearly' }, { net_premium: 32.5, payment_method: 'monthly', closer_number: '911111111' }, people, 'me', today);
    expect(r.values).toMatchObject({ netPremium: 32.5, paymentMethod: 'monthly', closedBy: 'me', category: 'life', subCategory: 'Leben' });
    expect(r.unknown).toEqual(['Abschlussstelle 911111111']);
  });
});

describe('Doppelte Verträge', () => {
  const entries = [
    { id: '1', user_id: 'me', policy_number: '54 900-001', customer_name: 'Muster', customer_firstname: 'Anna', sub_category: 'BU', start_date: '2027-01-01' },
    { id: '2', user_id: 'kollege', policy_number: 'X-2', customer_name: 'Beispiel', customer_firstname: '', sub_category: 'PHV', start_date: '2027-02-01' },
  ];
  const cand = { policy_number: '', customer_name: 'Neu', customer_firstname: '', sub_category: 'BU', start_date: '2027-01-01' };

  it('gleiche Scheinnummer (ohne Leer-/Sonderzeichen) bei eigenem Vertrag', () => {
    expect(findDuplicates(entries, { ...cand, policy_number: '54900001' }, 'me')).toEqual([{ id: '1', reason: 'policy' }]);
  });
  it('gleicher Kunde, Produkt und Beginn (Groß-/Kleinschreibung egal)', () => {
    expect(findDuplicates(entries, { ...cand, customer_name: ' muster ', customer_firstname: 'ANNA' }, 'me')).toEqual([{ id: '1', reason: 'customer' }]);
  });
  it('nicht: fremder Vertrag, der gerade bearbeitete, leere Werte, anderer Beginn', () => {
    expect(findDuplicates(entries, { ...cand, policy_number: 'X-2', customer_name: 'Beispiel', sub_category: 'PHV', start_date: '2027-02-01' }, 'me')).toEqual([]);
    expect(findDuplicates(entries, { ...cand, policy_number: '54900001' }, 'me', '1')).toEqual([]);
    expect(findDuplicates(entries, { ...cand, customer_name: 'Muster', customer_firstname: 'Anna', start_date: '' }, 'me')).toEqual([]);
    expect(findDuplicates(entries, { ...cand, customer_name: 'Muster', customer_firstname: 'Anna', start_date: '2027-03-01' }, 'me')).toEqual([]);
  });
});
