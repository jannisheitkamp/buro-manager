import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { fetchAll } from '@/lib/fetchAll';

/*
 * Privatsphäre-Modus für Präsentationen: Namen, Beträge, Telefonnummern,
 * E-Mails und Adressen werden auf allen Seiten unscharf.
 * Es wird nichts an den Daten geändert, nur die Anzeige im Browser.
 */

export type NameIndex = { words: Set<string>; phrases: string[] };

const STOP = new Set(['von', 'van', 'der', 'den', 'die', 'das', 'und', 'mit', 'zum', 'zur', 'herr', 'frau', 'gmbh', 'mbh', 'co.', 'ohne', 'namen']);
const COMPANY = /\b(gmbh|mbh|ag|kg|ohg|gbr|ug|e\.\s?v|e\.\s?k|co\.?|inc|ltd|&)\b|&/i;

const words = (s: string) => s.toLowerCase().split(/[^\p{L}'-]+/u).filter(Boolean);

/** Baut aus Personen- und Firmennamen eine Suchliste. Firmennamen nur als ganzer Name, damit Wörter wie „Service“ nicht überall unscharf werden. */
export function buildNameIndex(names: Array<string | null | undefined>, companies: Array<string | null | undefined> = []): NameIndex {
  const idx: NameIndex = { words: new Set(), phrases: [] };
  const phrases = new Set<string>();
  for (const n of names) {
    if (!n?.trim()) continue;
    if (COMPANY.test(n)) {
      phrases.add(n.trim().toLowerCase());
      continue;
    }
    for (const w of words(n)) if (w.length >= 3 && !STOP.has(w)) idx.words.add(w);
  }
  for (const c of companies) if (c && c.trim().length >= 4) phrases.add(c.trim().toLowerCase());
  idx.phrases = [...phrases];
  return idx;
}

const DATES = /\b\d{1,2}\.\d{1,2}\.(\d{2,4})?|\b\d{1,2}:\d{2}\b|\b(19|20)\d{2}\b/g;
const NUMBER = /\d{3,}|\d+[.,]\d+|€/;
const EMAIL = /[^\s@]+@[^\s@]+\.[a-z]{2,}/i;
const STREET = /[\p{L}-]*(straße|strasse|str\.|weg|allee|platz|gasse|ring|damm|ufer)\s*\d/iu;

/** Ist dieser Text vertraulich? Daten und Uhrzeiten allein bleiben sichtbar. */
export function isSensitive(text: string, idx: NameIndex): boolean {
  const t = text.trim();
  if (!t) return false;
  if (EMAIL.test(t) || STREET.test(t)) return true;
  if (NUMBER.test(t.replace(DATES, ' '))) return true;
  const lower = t.toLowerCase();
  if (idx.phrases.some((p) => lower.includes(p))) return true;
  return words(t).some((w) => idx.words.has(w));
}

/* ------------------------------------------------------------------ */
/* Anzeige                                                             */
/* ------------------------------------------------------------------ */

const ATTR = 'data-pv';
const SKIP = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE']);
let index: NameIndex = { words: new Set(), phrases: [] };
let observer: MutationObserver | null = null;
let fieldTimer: number | undefined;

function evaluate(el: Element) {
  if (SKIP.has(el.tagName) || el.closest('[data-privacy-ignore]')) return;
  let text = '';
  if (el instanceof HTMLInputElement) {
    if (['checkbox', 'radio', 'range', 'color', 'file', 'button', 'submit'].includes(el.type)) return;
    text = el.value;
  } else if (el instanceof HTMLTextAreaElement) text = el.value;
  else if (el instanceof HTMLSelectElement) text = el.selectedOptions[0]?.text ?? '';
  else for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) text += `${n.nodeValue} `;
  if (isSensitive(text, index)) el.setAttribute(ATTR, '');
  else if (el.hasAttribute(ATTR)) el.removeAttribute(ATTR);
}

function scan(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) {
    if (root.parentElement) evaluate(root.parentElement);
    return;
  }
  if (!(root instanceof Element) || SKIP.has(root.tagName)) return;
  evaluate(root);
  root.querySelectorAll('*').forEach(evaluate);
}

const onInput = (e: Event) => {
  if (e.target instanceof Element) evaluate(e.target);
};

function start() {
  document.documentElement.classList.add('privacy');
  scan(document.body);
  observer?.disconnect();
  observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === 'characterData') {
        if (m.target.parentElement) evaluate(m.target.parentElement);
      } else {
        if (m.target instanceof Element) evaluate(m.target);
        m.addedNodes.forEach(scan);
      }
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true });
  document.addEventListener('input', onInput, true);
  document.addEventListener('change', onInput, true);
  // Felder, die React nachträglich befüllt, lösen keine DOM-Änderung aus
  window.clearInterval(fieldTimer);
  fieldTimer = window.setInterval(() => document.querySelectorAll('input, textarea, select').forEach(evaluate), 800);
}

function stop() {
  observer?.disconnect();
  observer = null;
  document.removeEventListener('input', onInput, true);
  document.removeEventListener('change', onInput, true);
  window.clearInterval(fieldTimer);
  document.documentElement.classList.remove('privacy');
  document.querySelectorAll(`[${ATTR}]`).forEach((el) => el.removeAttribute(ATTR));
}

async function pageAll<T>(table: string, columns: string): Promise<T[]> {
  // Bei einem Fehler zählt, was bis dahin geladen ist
  const { data } = await fetchAll<T>((from, to) => supabase.from(table).select(columns).order('id').range(from, to) as unknown as PromiseLike<{ data: T[] | null; error: unknown }>);
  return data;
}

/** Lädt alle Namen, die die angemeldete Person sehen darf (Kunden, Leads, Kollegen, Rückrufe). */
async function loadNames() {
  const [profiles, customers, leads, callbacks] = await Promise.all([
    pageAll<{ full_name: string | null }>('profiles', 'full_name'),
    pageAll<{ first_name: string | null; last_name: string | null; customer_type: string | null }>('customers', 'first_name, last_name, customer_type'),
    pageAll<{ customer_name: string | null }>('leads', 'customer_name'),
    pageAll<{ customer_name: string | null }>('callbacks', 'customer_name'),
  ]);
  const persons = [
    ...profiles.map((p) => p.full_name),
    ...customers.filter((c) => c.customer_type !== 'company').flatMap((c) => [c.first_name, c.last_name]),
    ...leads.map((l) => l.customer_name),
    ...callbacks.map((c) => c.customer_name),
  ];
  const companies = customers.filter((c) => c.customer_type === 'company').map((c) => [c.first_name, c.last_name].filter(Boolean).join(' '));
  index = buildNameIndex(persons, companies);
  if (observer) scan(document.body);
}

const KEY = 'privacy-mode';
const readInitial = () => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
};

export const usePrivacy = create<{ on: boolean; toggle: () => void }>((set, get) => ({
  on: readInitial(),
  toggle: () => {
    const on = !get().on;
    try {
      localStorage.setItem(KEY, on ? '1' : '0');
    } catch {
      /* ignorieren */
    }
    if (on) {
      start();
      void loadNames();
    } else stop();
    set({ on });
  },
}));

/** Nach dem Anmelden aufrufen: stellt einen eingeschalteten Modus wieder her. */
export function restorePrivacy() {
  if (!usePrivacy.getState().on) return;
  start();
  void loadNames();
}
