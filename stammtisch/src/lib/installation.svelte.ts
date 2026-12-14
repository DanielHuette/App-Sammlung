export type InstallWeg = 'android' | 'iphone' | null;

interface InstallEreignis extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function installWeg(lage: { installiert: boolean; ereignis: boolean; ios: boolean }): InstallWeg {
  if (lage.installiert) return null;
  if (lage.ereignis) return 'android';
  if (lage.ios) return 'iphone';
  return null;
}

function eigenstaendig(): boolean {
  if (typeof window === 'undefined') return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  return window.matchMedia?.('(display-mode: standalone)').matches === true || nav.standalone === true;
}

function istIos(): boolean {
  if (typeof navigator === 'undefined') return false;
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

export const installation = new (class {
  #ereignis = $state<InstallEreignis | null>(null);
  #installiert = $state(eigenstaendig());
  #ios = istIos();

  get weg(): InstallWeg {
    return installWeg({ installiert: this.#installiert, ereignis: this.#ereignis !== null, ios: this.#ios });
  }

  lauschen(): void {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      this.#ereignis = e as InstallEreignis;
    });
    window.addEventListener('appinstalled', () => {
      this.#ereignis = null;
      this.#installiert = true;
    });
    window.matchMedia?.('(display-mode: standalone)').addEventListener?.('change', (e) => {
      this.#installiert = e.matches || eigenstaendig();
    });
  }

  async installieren(): Promise<void> {
    const ereignis = this.#ereignis;
    if (!ereignis) return;
    this.#ereignis = null;
    await ereignis.prompt();
    const wahl = await ereignis.userChoice.catch(() => null);
    if (wahl?.outcome === 'accepted') this.#installiert = true;
  }
})();
