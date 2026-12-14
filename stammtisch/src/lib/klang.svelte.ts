import { t } from './i18n.svelte';
import { store } from './store.svelte';

export type Spur = 'cafe' | 'musik' | 'kamin';
export type Verfuegbarkeit = 'pruefen' | 'ja' | 'nein';

export interface KlangEinstellungen {
  an: boolean;
  cafe: number;
  musik: number;
  kamin: number;
  spurAn: Record<Spur, boolean>;
}

const STANDARD: KlangEinstellungen = { an: true, cafe: 0.2, musik: 0.35, kamin: 0.25, spurAn: { cafe: true, musik: true, kamin: true } };
const DATEIEN: Record<Spur, string> = { cafe: 'klang/cafe.mp3', musik: 'klang/musik.mp3', kamin: 'klang/kamin.mp3' };
const SCHLUESSEL = 'stammtisch.klang';
const HINWEIS_SCHLUESSEL = 'stammtisch.klang.hinweis';

function standard(): KlangEinstellungen {
  return { ...STANDARD, spurAn: { ...STANDARD.spurAn } };
}

function spurenLesen(wert: unknown): Record<Spur, boolean> {
  const roh = typeof wert === 'object' && wert ? (wert as Record<string, unknown>) : {};
  const lies = (spur: Spur) => (typeof roh[spur] === 'boolean' ? (roh[spur] as boolean) : STANDARD.spurAn[spur]);
  return { cafe: lies('cafe'), musik: lies('musik'), kamin: lies('kamin') };
}

function lautstaerke(wert: unknown, ersatz: number): number {
  return typeof wert === 'number' && Number.isFinite(wert) ? Math.min(1, Math.max(0, wert)) : ersatz;
}

export function einstellungenLesen(text: string | null): KlangEinstellungen {
  if (!text) return standard();
  try {
    const roh = JSON.parse(text);
    return {
      an: typeof roh.an === 'boolean' ? roh.an : STANDARD.an,
      cafe: lautstaerke(roh.cafe, STANDARD.cafe),
      musik: lautstaerke(roh.musik, STANDARD.musik),
      kamin: lautstaerke(roh.kamin, STANDARD.kamin),
      spurAn: spurenLesen(roh.spurAn),
    };
  } catch {
    return standard();
  }
}

function laden(): KlangEinstellungen {
  try {
    return einstellungenLesen(localStorage.getItem(SCHLUESSEL));
  } catch {
    return standard();
  }
}

function speichern(einstellungen: KlangEinstellungen): void {
  try {
    localStorage.setItem(SCHLUESSEL, JSON.stringify(einstellungen));
  } catch (e) {
    console.warn('Klang-Einstellung nicht speicherbar', e);
  }
}

function hinweisGezeigt(): boolean {
  try {
    return localStorage.getItem(HINWEIS_SCHLUESSEL) === 'ja';
  } catch {
    return false;
  }
}

function hinweisMerken(): void {
  try {
    localStorage.setItem(HINWEIS_SCHLUESSEL, 'ja');
  } catch (e) {
    console.warn('Klang-Hinweis nicht speicherbar', e);
  }
}

export function spurHoerbar(einstellungen: KlangEinstellungen, spur: Spur): boolean {
  return einstellungen.an && einstellungen.spurAn[spur];
}

export function ziellautstaerke(einstellungen: KlangEinstellungen, spur: Spur): number {
  return spurHoerbar(einstellungen, spur) ? einstellungen[spur] : 0;
}

export const SPUREN: Spur[] = ['cafe', 'musik', 'kamin'];

export const klang = new (class {
  einstellungen = $state(laden());
  verfuegbar = $state<Record<Spur, Verfuegbarkeit>>({ cafe: 'pruefen', musik: 'pruefen', kamin: 'pruefen' });
  gestartet = false;
  nichtVerfuegbar = $derived(SPUREN.every((spur) => this.verfuegbar[spur] === 'nein'));

  #audio: Partial<Record<Spur, HTMLAudioElement>> = {};
  #gain: Partial<Record<Spur, GainNode>> = {};
  #kontext: AudioContext | null = null;
  #vorbereitet = false;

  vorbereiten(): void {
    if (this.#vorbereitet || typeof window === 'undefined') return;
    this.#vorbereitet = true;
    for (const spur of SPUREN) {
      const audio = new Audio();
      audio.loop = true;
      audio.preload = 'metadata';
      audio.addEventListener('error', () => (this.verfuegbar[spur] = 'nein'));
      audio.addEventListener('loadedmetadata', () => (this.verfuegbar[spur] = 'ja'));
      audio.src = `./${DATEIEN[spur]}`;
      this.#audio[spur] = audio;
    }
    document.addEventListener('visibilitychange', () => {
      if (!this.gestartet) return;
      if (document.visibilityState === 'visible') {
        if (this.einstellungen.an) this.#abspielen();
      } else this.#anhalten();
    });
  }

  starten(): void {
    this.vorbereiten();
    if (this.gestartet) return;
    this.gestartet = true;
    if (!this.einstellungen.an || this.nichtVerfuegbar || document.visibilityState !== 'visible') return;
    this.#abspielen().then((laeuft) => {
      if (laeuft && !hinweisGezeigt()) {
        hinweisMerken();
        store.showToast(t('klang.laeuft'));
      }
    });
  }

  umschalten(): void {
    this.einstellungen.an = !this.einstellungen.an;
    this.#sichern();
    this.gestartet = true;
    if (this.einstellungen.an) {
      this.#abspielen();
    } else {
      for (const spur of SPUREN) this.#rampe(spur, 0, 0.4);
      setTimeout(() => {
        if (!this.einstellungen.an) this.#anhalten();
      }, 450);
    }
  }

  umschaltenSpur(spur: Spur): void {
    this.einstellungen.spurAn[spur] = !this.einstellungen.spurAn[spur];
    this.#sichern();
    if (!this.einstellungen.an) return;
    this.gestartet = true;
    if (this.einstellungen.spurAn[spur]) this.#spurStarten(spur);
    else {
      this.#rampe(spur, 0, 0.4);
      setTimeout(() => {
        if (!spurHoerbar(this.einstellungen, spur)) this.#audio[spur]?.pause();
      }, 450);
    }
  }

  regle(spur: Spur, wert: number): void {
    this.einstellungen[spur] = wert;
    this.#sichern();
    if (spurHoerbar(this.einstellungen, spur)) this.#rampe(spur, wert, 0.15);
  }

  #sichern(): void {
    speichern($state.snapshot(this.einstellungen));
  }

  #verbinden(): void {
    if (this.#kontext) return;
    const Kontext = window.AudioContext ?? (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Kontext) return;
    this.#kontext = new Kontext();
    for (const spur of SPUREN) {
      const audio = this.#audio[spur];
      if (!audio) continue;
      const gain = this.#kontext.createGain();
      gain.gain.value = 0;
      this.#kontext.createMediaElementSource(audio).connect(gain).connect(this.#kontext.destination);
      this.#gain[spur] = gain;
    }
  }

  #rampe(spur: Spur, ziel: number, sekunden: number): void {
    const gain = this.#gain[spur];
    const audio = this.#audio[spur];
    if (gain && this.#kontext) {
      const jetzt = this.#kontext.currentTime;
      gain.gain.cancelScheduledValues(jetzt);
      gain.gain.setValueAtTime(gain.gain.value, jetzt);
      gain.gain.linearRampToValueAtTime(ziel, jetzt + sekunden);
    } else if (audio) audio.volume = ziel;
  }

  #spurStarten(spur: Spur): Promise<boolean> {
    const audio = this.#audio[spur];
    if (!audio || this.verfuegbar[spur] === 'nein' || !spurHoerbar(this.einstellungen, spur)) return Promise.resolve(false);
    this.#rampe(spur, 0, 0);
    return audio.play().then(
      () => {
        this.#rampe(spur, ziellautstaerke(this.einstellungen, spur), 2);
        return true;
      },
      () => false,
    );
  }

  async #abspielen(): Promise<boolean> {
    this.#verbinden();
    const fortsetzen = this.#kontext?.resume().catch(() => undefined);
    const ergebnisse = await Promise.all(SPUREN.map((spur) => this.#spurStarten(spur)));
    await fortsetzen;
    return ergebnisse.some(Boolean);
  }

  #anhalten(): void {
    for (const spur of SPUREN) this.#audio[spur]?.pause();
    this.#kontext?.suspend().catch(() => undefined);
  }
})();
