import { t } from './i18n.svelte';

export interface AppConfig {
  supabaseUrl: string;
  publishableKey: string;
  pollMs: number;
  vapidPublicKey: string;
}

export class ConfigError extends Error {}

export function loadConfig(env: ImportMetaEnv = import.meta.env): AppConfig {
  const supabaseUrl = env.VITE_SUPABASE_URL?.trim() ?? '';
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim() ?? '';
  if (!/^https?:\/\/[^/]+$/.test(supabaseUrl)) {
    throw new ConfigError(t('cfg.url'));
  }
  if (publishableKey.length < 5) {
    throw new ConfigError(t('cfg.key'));
  }
  const pollMs = Number(env.VITE_POLL_MS ?? '20000');
  const vapidPublicKey = env.VITE_VAPID_PUBLIC_KEY?.trim() ?? '';
  if (vapidPublicKey && !/^[A-Za-z0-9_-]{80,100}$/.test(vapidPublicKey)) {
    throw new ConfigError(t('cfg.vapid'));
  }
  return { supabaseUrl, publishableKey, pollMs: Number.isFinite(pollMs) && pollMs >= 1000 ? pollMs : 20000, vapidPublicKey };
}
