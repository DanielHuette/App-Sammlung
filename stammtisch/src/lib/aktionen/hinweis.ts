import type { Action } from 'svelte/action';

const MAUS_VERZOEGERUNG = 350;

interface Rechteck {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface BlasenPosition {
  left: number;
  top: number;
  below: boolean;
}

function sichtbarerText(element: HTMLElement): string {
  return (element.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function zugaenglicherName(text: string, hinweis: string): string {
  if (!text || hinweis.toLocaleLowerCase('de-DE').startsWith(text.toLocaleLowerCase('de-DE'))) return hinweis;
  return `${text}: ${hinweis}`;
}

export function blasenPosition(ziel: Rechteck, blase: { width: number; height: number }, fenster: { width: number; height: number }): BlasenPosition {
  const left = Math.min(Math.max(8, ziel.left + ziel.width / 2 - blase.width / 2), Math.max(8, fenster.width - blase.width - 8));
  const oben = ziel.top - blase.height - 10;
  if (oben >= 8) return { left: Math.round(left), top: Math.round(oben), below: false };
  return { left: Math.round(left), top: Math.round(Math.min(ziel.top + ziel.height + 10, fenster.height - blase.height - 8)), below: true };
}

let blase: HTMLDivElement | null = null;
let besitzer: HTMLElement | null = null;

function blaseHolen(): HTMLDivElement {
  if (!blase) {
    blase = document.createElement('div');
    blase.className = 'hinweis-blase';
    blase.id = 'hinweis-blase';
    blase.setAttribute('role', 'tooltip');
    document.body.append(blase);
  }
  return blase;
}

function zeigen(element: HTMLElement, text: string): void {
  const b = blaseHolen();
  b.textContent = text;
  b.classList.remove('sichtbar');
  b.style.left = '0px';
  b.style.top = '0px';
  b.hidden = false;
  const ziel = element.getBoundingClientRect();
  const pos = blasenPosition(ziel, b.getBoundingClientRect(), { width: innerWidth, height: innerHeight });
  b.style.left = `${pos.left}px`;
  b.style.top = `${pos.top}px`;
  b.classList.toggle('unten', pos.below);
  b.style.setProperty('--pfeil-x', `${Math.round(ziel.left + ziel.width / 2 - pos.left)}px`);
  besitzer = element;
  requestAnimationFrame(() => b.classList.add('sichtbar'));
}

function verbergen(element: HTMLElement): void {
  if (besitzer !== element || !blase) return;
  besitzer = null;
  blase.classList.remove('sichtbar');
  blase.hidden = true;
}

export const hinweis: Action<HTMLElement, string> = (element, anfangsText) => {
  let text = anfangsText;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let start: { x: number; y: number } | null = null;
  let gezeigt = false;
  const eigenesLabel = element.hasAttribute('aria-label');

  function beschriften(): void {
    if (eigenesLabel) {
      element.setAttribute('aria-description', text);
      return;
    }
    const name = zugaenglicherName(sichtbarerText(element), text);
    if (element.getAttribute('aria-label') !== name) element.setAttribute('aria-label', name);
  }

  const beobachter = eigenesLabel ? null : new MutationObserver(beschriften);
  beobachter?.observe(element, { childList: true, characterData: true, subtree: true });

  function abbrechen(): void {
    if (timer) clearTimeout(timer);
    timer = null;
  }
  function druecken(e: PointerEvent): void {
    if (e.pointerType === 'mouse') return;
    abbrechen();
    gezeigt = false;
    start = { x: e.clientX, y: e.clientY };
    timer = setTimeout(() => {
      timer = null;
      gezeigt = true;
      zeigen(element, text);
    }, 500);
  }
  function bewegen(e: PointerEvent): void {
    if (start && timer && Math.hypot(e.clientX - start.x, e.clientY - start.y) > 10) {
      abbrechen();
      start = null;
    }
  }
  function loslassen(): void {
    abbrechen();
    start = null;
    if (gezeigt) verbergen(element);
  }
  function betreten(e: PointerEvent): void {
    if (e.pointerType !== 'mouse') return;
    abbrechen();
    timer = setTimeout(() => {
      timer = null;
      zeigen(element, text);
    }, MAUS_VERZOEGERUNG);
  }
  function verlassen(): void {
    abbrechen();
    start = null;
    verbergen(element);
  }
  function klicken(e: MouseEvent): void {
    if (gezeigt) {
      gezeigt = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    } else verbergen(element);
  }
  function kontextmenue(e: Event): void {
    if (gezeigt || timer) e.preventDefault();
  }

  beschriften();
  element.classList.add('mit-hinweis');
  element.addEventListener('pointerdown', druecken, { passive: true });
  element.addEventListener('pointermove', bewegen, { passive: true });
  element.addEventListener('pointerup', loslassen);
  element.addEventListener('pointercancel', loslassen);
  element.addEventListener('pointerenter', betreten);
  element.addEventListener('pointerleave', verlassen);
  element.addEventListener('click', klicken, { capture: true });
  element.addEventListener('contextmenu', kontextmenue);
  return {
    update(neuerText: string) {
      text = neuerText;
      beschriften();
      if (besitzer === element && blase) blase.textContent = text;
    },
    destroy() {
      beobachter?.disconnect();
      abbrechen();
      verbergen(element);
      element.removeEventListener('pointerdown', druecken);
      element.removeEventListener('pointermove', bewegen);
      element.removeEventListener('pointerup', loslassen);
      element.removeEventListener('pointercancel', loslassen);
      element.removeEventListener('pointerenter', betreten);
      element.removeEventListener('pointerleave', verlassen);
      element.removeEventListener('click', klicken, { capture: true });
      element.removeEventListener('contextmenu', kontextmenue);
    },
  };
};
