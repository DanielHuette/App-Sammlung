import type { Action } from 'svelte/action';

export interface RippleOptionen {
  bereich?: string;
}

export function wellenMasse(rahmen: DOMRect, x: number, y: number): { size: number; left: number; top: number } {
  const dx = Math.max(x - rahmen.left, rahmen.left + rahmen.width - x);
  const dy = Math.max(y - rahmen.top, rahmen.top + rahmen.height - y);
  const size = Math.ceil(2 * Math.hypot(dx, dy));
  return { size, left: Math.round(x - rahmen.left - size / 2), top: Math.round(y - rahmen.top - size / 2) };
}

function wenigerBewegung(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function welle(element: HTMLElement, x: number, y: number): void {
  const rahmen = element.getBoundingClientRect();
  if (rahmen.width === 0 || rahmen.height === 0) return;
  if (getComputedStyle(element).position === 'static') element.style.position = 'relative';
  let huelle = element.querySelector<HTMLSpanElement>(':scope > .ripple-huelle');
  if (!huelle) {
    huelle = document.createElement('span');
    huelle.className = 'ripple-huelle';
    huelle.setAttribute('aria-hidden', 'true');
    element.append(huelle);
  }
  const masse = wellenMasse(rahmen, x, y);
  const span = document.createElement('span');
  span.className = 'ripple-welle';
  span.style.width = span.style.height = `${masse.size}px`;
  span.style.left = `${masse.left}px`;
  span.style.top = `${masse.top}px`;
  huelle.append(span);
  setTimeout(() => {
    span.remove();
    if (huelle && huelle.childElementCount === 0) huelle.remove();
  }, 500);
}

export const ripple: Action<HTMLElement, RippleOptionen | undefined> = (knoten, anfang) => {
  let optionen = anfang;
  function druecken(e: PointerEvent): void {
    if (e.button > 0 || wenigerBewegung()) return;
    const ziel = e.target instanceof Element ? e.target : null;
    const treffer = optionen?.bereich ? ziel?.closest<HTMLElement>(optionen.bereich) : knoten;
    const element = treffer?.classList.contains('tippbar-flaeche') ? (treffer.closest<HTMLElement>('.tippbar') ?? treffer) : treffer;
    if (element && knoten.contains(element) && !element.closest('.ohne-welle') && !element.matches(':disabled, [aria-disabled="true"]')) welle(element, e.clientX, e.clientY);
  }
  knoten.addEventListener('pointerdown', druecken, { passive: true });
  return {
    update(neu) {
      optionen = neu;
    },
    destroy() {
      knoten.removeEventListener('pointerdown', druecken);
    },
  };
};
