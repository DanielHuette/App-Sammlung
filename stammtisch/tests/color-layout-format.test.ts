import { describe, expect, it } from 'vitest';
import { contrastRatio, extractAccent, FALLBACK_ACCENT, readableAccent, SURFACE } from '../src/lib/color';
import { isoToLocalInput, localInputToIso } from '../src/lib/format';
import { computeStageLayout, HOLOGRAM_FOCUS, PLATE, plateToScreen } from '../src/lib/stage/layout';

function pixels(colors: [number, number, number][], repeat: number[]): Uint8ClampedArray {
  const out: number[] = [];
  colors.forEach((rgb, index) => {
    for (let i = 0; i < repeat[index]!; i += 1) out.push(...rgb, 255);
  });
  return new Uint8ClampedArray(out);
}

describe('Akzentfarbe', () => {
  it('nimmt die kräftigste Farbfamilie und macht sie lesbar', () => {
    const accent = extractAccent(pixels([[212, 150, 60], [30, 30, 30], [90, 120, 200]], [60, 200, 10]));
    expect(contrastRatio(accent, SURFACE)).toBeGreaterThanOrEqual(4.5);
    const r = parseInt(accent.slice(1, 3), 16), b = parseInt(accent.slice(5, 7), 16);
    expect(r).toBeGreaterThan(b);
  });

  it('fällt bei farblosen Bildern auf Bronze zurück', () => {
    expect(extractAccent(pixels([[128, 128, 128]], [50]))).toBe(FALLBACK_ACCENT);
  });

  it('dunkelt zu helle Farben ab', () => {
    expect(contrastRatio(readableAccent('#f5d27a'), SURFACE)).toBeGreaterThanOrEqual(4.5);
  });
});

describe('Bühnenlage', () => {
  it('füllt ein Handy hochkant und hält das Hologramm mittig', () => {
    const layout = computeStageLayout(390, 844, 0.4);
    expect(layout.height).toBeCloseTo(844);
    const focus = plateToScreen(layout, HOLOGRAM_FOCUS.x, HOLOGRAM_FOCUS.y);
    expect(focus.x).toBeCloseTo(195, 0);
    expect(layout.offsetX).toBeLessThanOrEqual(0);
    expect(layout.offsetX + layout.width).toBeGreaterThanOrEqual(390);
  });

  it('lässt im Querformat keinen Rand frei', () => {
    const layout = computeStageLayout(1440, 600, 0.5);
    expect(layout.width).toBeCloseTo(1440);
    expect(layout.offsetY + layout.height).toBeGreaterThanOrEqual(600 - 1e-6);
    expect(layout.width / layout.height).toBeCloseTo(PLATE.width / PLATE.height);
  });
});

describe('Termin-Zeiten (Berlin)', () => {
  it('rechnet Winter- und Sommerzeit korrekt um', () => {
    expect(localInputToIso('2026-12-03', '19:30')).toBe('2026-12-03T18:30:00.000Z');
    expect(localInputToIso('2026-07-03', '19:30')).toBe('2026-07-03T17:30:00.000Z');
    expect(isoToLocalInput('2026-12-03T18:30:00.000Z')).toEqual({ date: '2026-12-03', clock: '19:30' });
    expect(localInputToIso('03.12.2026', '19:30')).toBeNull();
  });
});
