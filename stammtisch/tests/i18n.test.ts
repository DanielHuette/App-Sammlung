import { beforeEach, describe, expect, it, vi } from 'vitest';
import { de } from '../src/lib/texte/de';
import { en } from '../src/lib/texte/en';

const speicher = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem: (k: string) => speicher.get(k) ?? null,
  setItem: (k: string, v: string) => void speicher.set(k, v),
});

const { escapeHtml, linkLabel, serverText, sprache, t, tn } = await import('../src/lib/i18n.svelte');

const platzhalter = (text: string) => [...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

describe('Wörterbücher', () => {
  it('haben dieselben Schlüssel', () => {
    expect(Object.keys(en).sort()).toEqual(Object.keys(de).sort());
  });

  it('haben je Schlüssel dieselben Platzhalter', () => {
    const abweichend = Object.keys(de).filter((k) => platzhalter(de[k]!).join() !== platzhalter(en[k]!).join());
    expect(abweichend).toEqual([]);
  });
});

describe('Übersetzung', () => {
  beforeEach(() => sprache.setze('de'));

  it('setzt Platzhalter ein und lässt unbekannte stehen', () => {
    expect(t('allg.von', { name: 'Ada' })).toBe('von Ada');
    expect(t('allg.von')).toBe('von {name}');
    expect(t('allg.von', { anderes: 1 })).toBe('von {name}');
  });

  it('gibt bei unbekanntem Schlüssel den Schlüssel zurück', () => {
    expect(t('gibt.es.nicht')).toBe('gibt.es.nicht');
  });

  it('wählt die Pluralform nach der Zahl', () => {
    expect(tn('beitraege', 0)).toBe('0 Beiträge');
    expect(tn('beitraege', 1)).toBe('1 Beitrag');
    expect(tn('beitraege', 2)).toBe('2 Beiträge');
  });

  it('wechselt Sprache, Locale, lang-Attribut und merkt die Wahl', () => {
    sprache.setze('en');
    expect(t('allg.weiter')).toBe(en['allg.weiter']);
    expect(sprache.locale).toBe('en-GB');
    expect(speicher.get('stammtisch.sprache')).toBe('en');
    sprache.setze('de');
    expect(sprache.locale).toBe('de-DE');
  });

  it('übersetzt Servermeldungen nur auf Englisch', () => {
    const meldung = 'Zu dieser Datei gibt es schon eine Karte.';
    expect(serverText(meldung)).toBe(meldung);
    sprache.setze('en');
    expect(serverText(meldung)).toBe('There is already a card for this file.');
    expect(serverText('Unbekannt.')).toBe('Unbekannt.');
  });

  it('übersetzt nur die Standardbeschriftung einer Verknüpfung', () => {
    sprache.setze('en');
    expect(linkLabel('baut auf')).toBe(en['link.bautAuf']);
    expect(linkLabel('widerspricht')).toBe('widerspricht');
    expect(linkLabel(null)).toBe('');
  });

  it('maskiert HTML-Sonderzeichen', () => {
    expect(escapeHtml(`<a href="x">'&'</a>`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;&#39;&lt;/a&gt;');
  });
});
