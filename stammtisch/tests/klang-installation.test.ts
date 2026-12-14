import { describe, expect, it } from 'vitest';
import { installWeg } from '../src/lib/installation.svelte';
import { einstellungenLesen, spurHoerbar, ziellautstaerke } from '../src/lib/klang.svelte';

const STANDARD = { an: true, cafe: 0.2, musik: 0.35, kamin: 0.25, spurAn: { cafe: true, musik: true, kamin: true } };

describe('Klang-Einstellungen lesen', () => {
  it.each([
    ['fehlend', null],
    ['leer', ''],
    ['kein JSON', '{an:'],
  ])('nimmt bei %s die Standardwerte', (_fall, text) => {
    expect(einstellungenLesen(text)).toEqual(STANDARD);
  });

  it('übernimmt gültige Werte', () => {
    const gespeichert = { an: false, cafe: 0, musik: 1, kamin: 0.5, spurAn: { cafe: false, musik: true, kamin: false } };
    expect(einstellungenLesen(JSON.stringify(gespeichert))).toEqual(gespeichert);
  });

  it('begrenzt Lautstärken auf 0 bis 1 und ersetzt ungültige', () => {
    const e = einstellungenLesen(JSON.stringify({ cafe: -0.1, musik: 1.1, kamin: '0.5', an: 'ja' }));
    expect([e.cafe, e.musik, e.kamin, e.an]).toEqual([0, 1, 0.25, true]);
  });

  it('ergänzt fehlende oder falsche Spurschalter einzeln', () => {
    expect(einstellungenLesen(JSON.stringify({ spurAn: { cafe: false, musik: 'nein' } })).spurAn).toEqual({ cafe: false, musik: true, kamin: true });
    expect(einstellungenLesen(JSON.stringify({ spurAn: null })).spurAn).toEqual(STANDARD.spurAn);
  });

  it('macht eine Spur nur hörbar, wenn Klang und Spur an sind', () => {
    expect(ziellautstaerke(STANDARD, 'musik')).toBe(0.35);
    expect(spurHoerbar({ ...STANDARD, an: false }, 'musik')).toBe(false);
    expect(ziellautstaerke({ ...STANDARD, spurAn: { ...STANDARD.spurAn, musik: false } }, 'musik')).toBe(0);
  });
});

describe('Installationsweg', () => {
  it.each([
    [{ installiert: true, ereignis: true, ios: true }, null],
    [{ installiert: false, ereignis: true, ios: true }, 'android'],
    [{ installiert: false, ereignis: false, ios: true }, 'iphone'],
    [{ installiert: false, ereignis: false, ios: false }, null],
  ])('%o → %s', (lage, weg) => {
    expect(installWeg(lage)).toBe(weg);
  });
});
