export type StageMode = 'webgl' | 'video' | 'still';

export interface DeviceHints {
  reducedMotion: boolean;
  saveData: boolean;
  webgl: boolean;
  cores: number;
  memoryGb: number | null;
}

export function chooseStageMode(hints: DeviceHints): StageMode {
  if (hints.reducedMotion || hints.saveData) return 'still';
  if (!hints.webgl) return 'video';
  if (hints.cores <= 2 || (hints.memoryGb !== null && hints.memoryGb <= 2)) return 'video';
  return 'webgl';
}

export function readDeviceHints(): DeviceHints {
  const nav = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  let webgl = false;
  try {
    const canvas = document.createElement('canvas');
    webgl = Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    webgl = false;
  }
  return {
    reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
    saveData: nav.connection?.saveData === true,
    webgl,
    cores: nav.hardwareConcurrency || 4,
    memoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
  };
}
