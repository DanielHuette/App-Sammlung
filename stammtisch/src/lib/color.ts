export interface Rgb {
  r: number;
  g: number;
  b: number;
}

const HUE_BINS = 24;
export const FALLBACK_ACCENT = '#9a6a2c';
export const SURFACE = '#fffaf1';

export function hexToRgb(hex: string): Rgb {
  const match = /^#([0-9a-f]{6})$/i.exec(hex);
  if (!match) throw new Error(`Ungültige Farbe: ${hex}`);
  const value = parseInt(match[1]!, 16);
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export function rgbToHex({ r, g, b }: Rgb): string {
  const part = (v: number) => Math.round(Math.min(255, Math.max(0, v))).toString(16).padStart(2, '0');
  return `#${part(r)}${part(g)}${part(b)}`;
}

function rgbToHsl({ r, g, b }: Rgb): [number, number, number] {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === rn ? (gn - bn) / d + (gn < bn ? 6 : 0) : max === gn ? (bn - rn) / d + 2 : (rn - gn) / d + 4;
  return [h * 60, s, l];
}

function hslToRgb(h: number, s: number, l: number): Rgb {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const [r, g, b] =
    h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: (r + m) * 255, g: (g + m) * 255, b: (b + m) * 255 };
}

function luminance({ r, g, b }: Rgb): number {
  const channel = (v: number) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

export function contrastRatio(a: string, b: string): number {
  const la = luminance(hexToRgb(a)), lb = luminance(hexToRgb(b));
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

export function readableAccent(hex: string, surface = SURFACE): string {
  let [h, s, l] = rgbToHsl(hexToRgb(hex));
  s = Math.min(Math.max(s, 0.35), 0.75);
  let candidate = rgbToHex(hslToRgb(h, s, l));
  while (contrastRatio(candidate, surface) < 4.5 && l > 0.12) {
    l -= 0.02;
    candidate = rgbToHex(hslToRgb(h, s, l));
  }
  return candidate;
}

export function extractAccent(pixels: ArrayLike<number>): string {
  const weights = new Array<number>(HUE_BINS).fill(0);
  const sums = Array.from({ length: HUE_BINS }, () => ({ r: 0, g: 0, b: 0, w: 0 }));
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    if ((pixels[i + 3] ?? 0) < 128) continue;
    const rgb = { r: pixels[i] ?? 0, g: pixels[i + 1] ?? 0, b: pixels[i + 2] ?? 0 };
    const [h, s, l] = rgbToHsl(rgb);
    if (s < 0.3 || l < 0.2 || l > 0.85) continue;
    const weight = s * (1 - Math.abs(l - 0.5) * 1.4);
    const bin = Math.floor(h / (360 / HUE_BINS)) % HUE_BINS;
    weights[bin]! += weight;
    const sum = sums[bin]!;
    sum.r += rgb.r * weight; sum.g += rgb.g * weight; sum.b += rgb.b * weight; sum.w += weight;
  }
  let best = -1, bestWeight = 0;
  weights.forEach((weight, bin) => {
    if (weight > bestWeight) { best = bin; bestWeight = weight; }
  });
  if (best < 0) return FALLBACK_ACCENT;
  const sum = sums[best]!;
  return readableAccent(rgbToHex({ r: sum.r / sum.w, g: sum.g / sum.w, b: sum.b / sum.w }));
}
