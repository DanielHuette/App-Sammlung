import { describe, expect, it } from 'vitest';
import { blasenPosition, zugaenglicherName } from '../src/lib/aktionen/hinweis';
import { wellenMasse } from '../src/lib/aktionen/ripple';

const fenster = { width: 400, height: 800 };
const blase = { width: 100, height: 40 };

describe('Hinweis: zugänglicher Name', () => {
  it.each([
    ['', 'Speichert die Karte', 'Speichert die Karte'],
    ['Speichern', 'speichern und schließen', 'speichern und schließen'],
    ['Speichern', 'Legt die Karte ab', 'Speichern: Legt die Karte ab'],
  ])('%s + %s', (text, hinweis, erwartet) => {
    expect(zugaenglicherName(text, hinweis)).toBe(erwartet);
  });
});

describe('Hinweis: Lage der Blase', () => {
  it('steht über dem Element, wenn oben genau der Rand frei bleibt', () => {
    expect(blasenPosition({ left: 150, top: 58, width: 100, height: 30 }, blase, fenster)).toEqual({ left: 150, top: 8, below: false });
  });

  it('steht unter dem Element, wenn oben ein Pixel fehlt', () => {
    expect(blasenPosition({ left: 150, top: 57, width: 100, height: 30 }, blase, fenster)).toEqual({ left: 150, top: 97, below: true });
  });

  it('bleibt links und rechts im Fenster', () => {
    expect(blasenPosition({ left: 0, top: 300, width: 20, height: 30 }, blase, fenster).left).toBe(8);
    expect(blasenPosition({ left: 390, top: 300, width: 10, height: 30 }, blase, fenster).left).toBe(292);
  });

  it('bleibt unten im Fenster', () => {
    expect(blasenPosition({ left: 150, top: 0, width: 100, height: 790 }, blase, fenster).top).toBe(752);
  });
});

describe('Ripple: Größe der Welle', () => {
  it('reicht vom Druckpunkt bis zur fernsten Ecke', () => {
    const rahmen = { left: 10, top: 20, width: 30, height: 40 } as DOMRect;
    expect(wellenMasse(rahmen, 10, 20)).toEqual({ size: 100, left: -50, top: -50 });
    expect(wellenMasse(rahmen, 25, 40)).toEqual({ size: 50, left: -10, top: -5 });
  });
});
