import { extractAccent } from './color';
import { t } from './i18n.svelte';

const MAX_WIDTH = 1200;
const MAX_DATA_URL_LENGTH = 880_000;

export interface PreparedImage {
  dataUrl: string;
  accent: string;
}

export class ImageError extends Error {}

async function decode(file: File): Promise<ImageBitmap> {
  if (!file.type.startsWith('image/')) throw new ImageError(t('img.waehlen'));
  try {
    return await createImageBitmap(file);
  } catch {
    throw new ImageError(t('img.oeffnen'));
  }
}

export async function prepareLogoImage(file: File): Promise<PreparedImage> {
  const bitmap = await decode(file);
  const scale = Math.min(1, MAX_WIDTH / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new ImageError(t('img.canvas'));
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  const sample = document.createElement('canvas');
  sample.width = 96;
  sample.height = Math.max(1, Math.round((96 * canvas.height) / canvas.width));
  const sampleContext = sample.getContext('2d');
  sampleContext?.drawImage(canvas, 0, 0, sample.width, sample.height);
  const accent = extractAccent(sampleContext?.getImageData(0, 0, sample.width, sample.height).data ?? []);

  for (const quality of [0.82, 0.7, 0.55]) {
    let dataUrl = canvas.toDataURL('image/webp', quality);
    if (!dataUrl.startsWith('data:image/webp')) dataUrl = canvas.toDataURL('image/jpeg', quality);
    if (dataUrl.length <= MAX_DATA_URL_LENGTH) return { dataUrl, accent };
  }
  throw new ImageError(t('img.zuGross'));
}
