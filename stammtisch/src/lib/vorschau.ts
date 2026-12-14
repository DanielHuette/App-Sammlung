import type { DokumentArt } from './types';

export interface Vorschau {
  text: string | null;
  image: string | null;
}

export function textanfang(text: string): string | null {
  const sauber = text.replace(/^﻿/, '').replace(/\r\n?/g, '\n').trim();
  return sauber ? Array.from(sauber).slice(0, 600).join('') : null;
}

export function vorschauMasse(width: number, height: number): { width: number; height: number; scale: number } {
  const scale = Math.min(1, 600 / width);
  return {
    width: Math.round(width * scale),
    height: Math.min(900, Math.round(height * scale)),
    scale,
  };
}

const QUALITAETEN = [0.8, 0.65, 0.5, 0.35];

function alsDataUrl(canvas: HTMLCanvasElement, typ: string): string | null {
  for (const qualitaet of QUALITAETEN) {
    const url = canvas.toDataURL(typ, qualitaet);
    if (!url.startsWith(`data:${typ};base64,`)) return null;
    if (url.length <= 300_000) return url;
  }
  return null;
}

function alsWebp(canvas: HTMLCanvasElement): string | null {
  return alsDataUrl(canvas, 'image/webp');
}

function bildDaten(canvas: HTMLCanvasElement): string | null {
  return canvas.toDataURL('image/webp', QUALITAETEN[0]).startsWith('data:image/webp;base64,')
    ? alsWebp(canvas)
    : alsDataUrl(canvas, 'image/jpeg');
}

function leinwand(width: number, height: number): { canvas: HTMLCanvasElement; context: CanvasRenderingContext2D } | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) return null;
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, width, height);
  return { canvas, context };
}

async function bildVorschau(datei: Blob): Promise<string | null> {
  const bitmap = await createImageBitmap(datei);
  try {
    const masse = vorschauMasse(bitmap.width, bitmap.height);
    const flaeche = leinwand(masse.width, masse.height);
    if (!flaeche) return null;
    flaeche.context.drawImage(bitmap, 0, 0, Math.round(bitmap.width * masse.scale), Math.round(bitmap.height * masse.scale));
    return bildDaten(flaeche.canvas);
  } finally {
    bitmap.close();
  }
}

async function pdfVorschau(datei: Blob): Promise<string | null> {
  const [pdfjs, worker] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ]);
  pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
  const aufgabe = pdfjs.getDocument({ data: new Uint8Array(await datei.arrayBuffer()) });
  const dokument = await aufgabe.promise;
  try {
    const seite = await dokument.getPage(1);
    const scale = 600 / seite.getViewport({ scale: 1 }).width;
    const viewport = seite.getViewport({ scale });
    const masse = { width: Math.round(viewport.width), height: Math.min(900, Math.round(viewport.height)) };
    const flaeche = leinwand(masse.width, masse.height);
    if (!flaeche) return null;
    await seite.render({ canvas: flaeche.canvas, canvasContext: flaeche.context, viewport }).promise;
    return bildDaten(flaeche.canvas);
  } finally {
    await aufgabe.destroy();
  }
}

export async function erzeugeVorschau(datei: Blob, art: DokumentArt): Promise<Vorschau> {
  try {
    if (art === 'text') return { text: textanfang(await datei.text()), image: null };
    if (art === 'bild') return { text: null, image: await bildVorschau(datei) };
    if (art === 'pdf') return { text: null, image: await pdfVorschau(datei) };
  } catch (error) {
    console.warn('Vorschau nicht erzeugbar', error);
  }
  return { text: null, image: null };
}
