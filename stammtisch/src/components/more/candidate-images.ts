import { store } from '../../lib/store.svelte';
import type { LogoCandidate } from '../../lib/types';

const cache = new Map<string, Promise<string | null>>();

export function assetUrl(path: string): string {
  return path.startsWith('/') ? `${import.meta.env.BASE_URL}${path.slice(1)}` : path;
}

export function candidateImageSource(candidate: LogoCandidate): Promise<string | null> {
  if (candidate.image_url) return Promise.resolve(assetUrl(candidate.image_url));
  let pending = cache.get(candidate.id);
  if (!pending) {
    pending = store.candidateImage(candidate.id).catch((error: unknown) => {
      cache.delete(candidate.id);
      console.warn('Logo-Bild nicht ladbar', error);
      return null;
    });
    cache.set(candidate.id, pending);
  }
  return pending;
}
