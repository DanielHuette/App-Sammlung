import { t } from './i18n.svelte';

export type PushSituation = 'aktiv' | 'moeglich' | 'abgelehnt' | 'iphone-installieren' | 'nicht-unterstuetzt' | 'nicht-eingerichtet';

export interface PushEnvironment {
  hasServiceWorker: boolean;
  hasPushManager: boolean;
  hasNotification: boolean;
  permission: NotificationPermission | 'unbekannt';
  isIos: boolean;
  isStandalone: boolean;
  subscribed: boolean;
  vapidKey: string;
}

export function pushSituation(env: PushEnvironment): PushSituation {
  if (!env.vapidKey) return 'nicht-eingerichtet';
  if (env.isIos && !env.isStandalone) return 'iphone-installieren';
  if (!env.hasServiceWorker || !env.hasPushManager || !env.hasNotification) return 'nicht-unterstuetzt';
  if (env.permission === 'denied') return 'abgelehnt';
  return env.subscribed && env.permission === 'granted' ? 'aktiv' : 'moeglich';
}

export function base64UrlToBytes(value: string): Uint8Array<ArrayBuffer> {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/').padEnd(Math.ceil(value.length / 4) * 4, '=');
  const binary = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function readPushEnvironment(vapidKey: string, subscribed: boolean): PushEnvironment {
  const nav = navigator as Navigator & { standalone?: boolean };
  const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  return {
    hasServiceWorker: 'serviceWorker' in navigator,
    hasPushManager: 'PushManager' in window,
    hasNotification: 'Notification' in window,
    permission: 'Notification' in window ? Notification.permission : 'unbekannt',
    isIos,
    isStandalone: window.matchMedia('(display-mode: standalone)').matches || nav.standalone === true,
    subscribed,
    vapidKey,
  };
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ?? null;
}

export async function subscribePush(vapidKey: string): Promise<PushSubscription> {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error(t('push.nichtErlaubt'));
  const registration = await navigator.serviceWorker.ready;
  const existing = await registration.pushManager.getSubscription();
  if (existing) return existing;
  return registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: base64UrlToBytes(vapidKey) });
}

export function subscriptionKeys(subscription: PushSubscription): { endpoint: string; p256dh: string; auth: string } {
  const json = subscription.toJSON();
  const p256dh = json.keys?.['p256dh'];
  const auth = json.keys?.['auth'];
  if (!json.endpoint || !p256dh || !auth) throw new Error(t('push.unvollstaendig'));
  return { endpoint: json.endpoint, p256dh, auth };
}
