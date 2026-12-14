import { de } from './texte/de';
import { en } from './texte/en';
import { serverTexteEn } from './texte/server';

export type Sprache = 'de' | 'en';
export type Werte = Record<string, string | number>;

export const SPRACHEN: Sprache[] = ['de', 'en'];
const TEXTE: Record<Sprache, Record<string, string>> = { de, en };
const SCHLUESSEL = 'stammtisch.sprache';
const LOCALES: Record<Sprache, string> = { de: 'de-DE', en: 'en-GB' };

function ausBrowser(sprache: string | undefined): Sprache {
  return (sprache ?? '').toLowerCase().startsWith('de') ? 'de' : 'en';
}

function gespeichert(): Sprache | null {
  try {
    const wert = localStorage.getItem(SCHLUESSEL);
    return wert === 'de' || wert === 'en' ? wert : null;
  } catch {
    return null;
  }
}

function anfang(): Sprache {
  return gespeichert() || ausBrowser(typeof navigator === 'undefined' ? 'de' : navigator.language);
}

const zustand = $state({ sprache: anfang() });

function setzeLang(sprache: Sprache): void {
  if (typeof document !== 'undefined') document.documentElement.lang = sprache;
}

setzeLang(zustand.sprache);

function fuellen(text: string, werte?: Werte): string {
  return werte ? text.replace(/\{(\w+)\}/g, (ganz, name: string) => (name in werte ? String(werte[name]) : ganz)) : text;
}

export function t(key: string, werte?: Werte): string {
  return fuellen(TEXTE[zustand.sprache][key] ?? de[key] ?? key, werte);
}

export function tn(basis: string, n: number, werte?: Werte): string {
  return t(`${basis}.${n === 1 ? 'eins' : 'mehr'}`, { n, ...werte });
}

export const sprache = {
  get sprache(): Sprache {
    return zustand.sprache;
  },
  get locale(): string {
    return LOCALES[zustand.sprache];
  },
  setze(neu: Sprache): void {
    zustand.sprache = neu;
    setzeLang(neu);
    try {
      localStorage.setItem(SCHLUESSEL, neu);
    } catch (e) {
      console.warn('Sprache nicht speicherbar', e);
    }
  },
};

export function escapeHtml(text: string): string {
  return text.replace(/[<>&"']/g, (zeichen) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&#39;' })[zeichen]!);
}

export function linkLabel(label: string | null | undefined): string {
  return label === 'baut auf' ? t('link.bautAuf') : (label ?? '');
}

export function serverText(meldung: string): string {
  return zustand.sprache === 'en' ? (serverTexteEn[meldung] ?? meldung) : meldung;
}
