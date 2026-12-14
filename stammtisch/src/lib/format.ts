import { sprache, t } from './i18n.svelte';

const TIME_ZONE = 'Europe/Berlin';

interface Formatierer {
  dateLong: Intl.DateTimeFormat;
  dateShort: Intl.DateTimeFormat;
  time: Intl.DateTimeFormat;
  relative: Intl.RelativeTimeFormat;
  weekdayDate: Intl.DateTimeFormat;
}

const formatiererJeSprache = new Map<string, Formatierer>();

function formatierer(): Formatierer {
  const locale = sprache.locale;
  let f = formatiererJeSprache.get(locale);
  if (!f) {
    f = {
      dateLong: new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TIME_ZONE }),
      dateShort: new Intl.DateTimeFormat(locale, { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: TIME_ZONE }),
      time: new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE }),
      relative: new Intl.RelativeTimeFormat(locale, { numeric: 'auto' }),
      weekdayDate: new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long', timeZone: TIME_ZONE }),
    };
    formatiererJeSprache.set(locale, f);
  }
  return f;
}

export function formatMeetingDate(iso: string | null): string {
  return iso ? formatierer().dateLong.format(new Date(iso)) : t('termin.offen');
}

export function formatMeetingTime(iso: string | null): string {
  return iso ? t('zeit.uhr', { zeit: formatierer().time.format(new Date(iso)) }) : '';
}

export function formatDateTime(iso: string | null): string {
  if (!iso) return '–';
  const date = new Date(iso);
  return t('zeit.datumUhr', { datum: formatierer().dateShort.format(date), zeit: formatierer().time.format(date) });
}

export function formatRelative(iso: string, now: Date = new Date()): string {
  const seconds = Math.round((new Date(iso).getTime() - now.getTime()) / 1000);
  const abs = Math.abs(seconds);
  const { relative, dateShort } = formatierer();
  if (abs < 45) return t('zeit.geradeEben');
  if (abs < 3600) return relative.format(Math.round(seconds / 60), 'minute');
  if (abs < 86_400) return relative.format(Math.round(seconds / 3600), 'hour');
  if (abs < 7 * 86_400) return relative.format(Math.round(seconds / 86_400), 'day');
  return dateShort.format(new Date(iso));
}

export function localInputToIso(date: string, clock: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\d{2}:\d{2}$/.test(clock)) return null;
  const guess = new Date(`${date}T${clock}:00Z`);
  const offsetMinutes = berlinOffsetMinutes(guess);
  return new Date(guess.getTime() - offsetMinutes * 60_000).toISOString();
}

export function isoToLocalInput(iso: string | null): { date: string; clock: string } {
  if (!iso) return { date: '', clock: '19:00' };
  const parts = new Intl.DateTimeFormat('en-CA', {
    year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: TIME_ZONE,
  }).formatToParts(new Date(iso));
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return { date: `${get('year')}-${get('month')}-${get('day')}`, clock: `${get('hour')}:${get('minute')}` };
}

function berlinOffsetMinutes(date: Date): number {
  const local = isoToLocalInput(date.toISOString());
  const asUtc = Date.parse(`${local.date}T${local.clock}:00Z`);
  return Math.round((asUtc - date.getTime()) / 60_000);
}

export const CONTRIBUTION_KIND_LABEL = {
  get idee() { return t('art.idee'); },
  get anregung() { return t('art.anregung'); },
  get anliegen() { return t('art.anliegen'); },
  get vorschlag() { return t('art.vorschlag'); },
};

const dayKey = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit', timeZone: TIME_ZONE });

export function formatDay(iso: string, now: Date = new Date()): string {
  const day = dayKey.format(new Date(iso));
  if (day === dayKey.format(now)) return t('zeit.heute');
  if (day === dayKey.format(new Date(now.getTime() - 86_400_000))) return t('zeit.gestern');
  return formatierer().weekdayDate.format(new Date(iso));
}

export function dayOf(iso: string): string {
  return dayKey.format(new Date(iso));
}
