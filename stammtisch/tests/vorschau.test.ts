import { describe, expect, it } from 'vitest';
import { textanfang, vorschauMasse } from '../src/lib/vorschau';

describe('Textanfang für Dokument-Vorschauen', () => {
  it('entfernt BOM, vereinheitlicht Zeilenenden und schneidet Rand ab', () => {
    expect(textanfang('﻿  Zeile 1\r\nZeile 2\rZeile 3\n ')).toBe('Zeile 1\nZeile 2\nZeile 3');
  });

  it('liefert für leeren Text keine Vorschau', () => {
    expect(textanfang(' \r\n ')).toBeNull();
  });

  it('kürzt nach 600 Zeichen, ohne Zeichen zu zerteilen', () => {
    expect(textanfang('a'.repeat(600))).toHaveLength(600);
    expect(textanfang('a'.repeat(601))).toHaveLength(600);
    expect(Array.from(textanfang('😀'.repeat(601))!)).toHaveLength(600);
  });
});

describe('Maße des Vorschaubilds', () => {
  it('verkleinert auf 600 Pixel Breite, vergrößert nie', () => {
    expect(vorschauMasse(1200, 800)).toEqual({ width: 600, height: 400, scale: 0.5 });
    expect(vorschauMasse(600, 400)).toEqual({ width: 600, height: 400, scale: 1 });
    expect(vorschauMasse(300, 200)).toEqual({ width: 300, height: 200, scale: 1 });
  });

  it('begrenzt die Höhe auf 900 Pixel', () => {
    expect(vorschauMasse(600, 900).height).toBe(900);
    expect(vorschauMasse(600, 901).height).toBe(900);
  });
});
