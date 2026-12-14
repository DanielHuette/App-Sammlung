import { createStore, del, get, set, type UseStore } from 'idb-keyval';
import type { Session } from './types';

const SESSION_KEY = 'stammtisch.sitzung';
let database: UseStore | null = null;

function db(): UseStore {
  database ??= createStore('ki-stammtisch', 'ablage');
  return database;
}

export async function loadValue<T>(key: string): Promise<T | undefined> {
  try {
    return await get<T>(key, db());
  } catch (error) {
    console.warn('Ablage nicht lesbar', key, error);
    return undefined;
  }
}

export async function saveValue(key: string, value: unknown): Promise<void> {
  try {
    await set(key, value, db());
  } catch (error) {
    console.warn('Ablage nicht beschreibbar', key, error);
  }
}

export async function removeValue(key: string): Promise<void> {
  try {
    await del(key, db());
  } catch (error) {
    console.warn('Ablage nicht löschbar', key, error);
  }
}

export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' && parsed !== null &&
      typeof (parsed as Session).token === 'string' && typeof (parsed as Session).memberId === 'string'
    ) {
      return parsed as Session;
    }
    return null;
  } catch {
    return null;
  }
}

export function writeSession(session: Session | null): void {
  try {
    if (session) localStorage.setItem(SESSION_KEY, JSON.stringify(session));
    else localStorage.removeItem(SESSION_KEY);
  } catch (error) {
    console.warn('Sitzung nicht speicherbar', error);
  }
}

export function readText(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function writeText(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch (error) {
    console.warn('Wert nicht speicherbar', key, error);
  }
}
