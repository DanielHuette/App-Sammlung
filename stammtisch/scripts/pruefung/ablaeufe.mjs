/**
 * Browserprüfung aller Abläufe im Handy-Format (390 × 844) mit Bildschirmfotos nach pruefung/NN-name.png.
 *
 * Voraussetzung: frische lokale Datenbank, lokale Schnittstelle, lokale Edge Functions und die gebaute App:
 *   npm run lokal:db
 *   npm run lokal:api &              (Schnittstelle und Speicher auf 54321)
 *   npm run lokal:funktionen &       (Edge Functions unter Deno auf 54323)
 *   npm run build:lokal && npm run preview &
 *   npm run pruefung
 */
import { mkdir, readFile, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Playwright ist global installiert; require() findet es über NODE_PATH, ein ESM-Import nicht.
const { chromium } = createRequire(import.meta.url)('playwright');

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'pruefung');
const APP = process.env.PRUEF_APP ?? 'http://127.0.0.1:4173';
const INVITE = process.env.PRUEF_EINLADUNG ?? 'MUENSTER26';
const MODERATOR = process.env.PRUEF_MODERATOR ?? 'MODERATOR-LOKAL-1';
const PHONE = {
  viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'de-DE', timezoneId: 'Europe/Berlin',
  permissions: ['microphone', 'notifications'],
};

const results = [];
const consoleErrors = [];
const openPages = [];
let activeBrowser = null;
let shotNumber = 0;

function check(name, condition, detail = '') {
  results.push({ name, ok: Boolean(condition), detail });
}

async function shot(page, name) {
  await page.waitForTimeout(450);
  shotNumber += 1;
  const file = `${String(shotNumber).padStart(2, '0')}-${name}.png`;
  await page.screenshot({ path: join(OUT, file) });
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) check(`Kein seitliches Verrutschen (${file})`, false, `${overflow} px zu breit`);
  return file;
}

async function newPhone(browser, label) {
  const context = await browser.newContext(PHONE);
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  openPages.push({ label, page });
  page.on('console', (message) => {
    if (message.type() === 'error') consoleErrors.push(`${label}: ${message.text()}`);
  });
  page.on('pageerror', (error) => consoleErrors.push(`${label}: ${error.message}`));
  return { context, page };
}

async function joinTable(page, name, moderatorCode) {
  await page.goto(APP);
  await page.getByLabel('Einladungscode').fill(INVITE);
  await page.getByLabel('Dein Name am Tisch').fill(name);
  if (moderatorCode) {
    await page.getByRole('button', { name: 'Ich moderiere' }).click();
    await page.getByLabel('Moderator-Code').fill(moderatorCode);
  }
  await page.getByRole('button', { name: 'Platz nehmen' }).click();
}

const tab = (page, name) => page.getByRole('navigation', { name: 'Bereiche' }).getByRole('button', { name });
const dialog = (page, name) => page.getByRole('dialog', { name, exact: true });

async function createCard(page, title, body, tags) {
  await page.getByRole('button', { name: 'Karte', exact: true }).click();
  const form = dialog(page, 'Neue Karte');
  await form.getByLabel('Titel').fill(title);
  await form.getByLabel('Gedanke').fill(body);
  if (tags) {
    await form.getByRole('textbox', { name: /Schlagwörter/ }).fill(tags);
    await form.getByRole('textbox', { name: /Schlagwörter/ }).press('Enter');
  }
  return form;
}

async function openCardFromList(page, title) {
  await tab(page, 'Ideen').click();
  await page.getByRole('button', { name: 'Liste' }).click();
  await page.getByRole('button', { name: new RegExp(title) }).first().click();
  return dialog(page, 'Karte');
}

async function waitForDownload(page, action) {
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), action()]);
  const path = await download.path();
  return { name: download.suggestedFilename(), content: await readFile(path) };
}

async function main() {
  await rm(OUT, { recursive: true, force: true });
  await mkdir(OUT, { recursive: true });
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] });
  activeBrowser = browser;

  // ------------------------------------------------------------------ Einladung
  const daniel = await newPhone(browser, 'Daniel');
  await daniel.page.goto(`${APP}/?einladung=${INVITE}`);
  await daniel.page.waitForTimeout(3500);
  const stageMode = await daniel.page.evaluate(() => {
    const canvas = document.querySelector('canvas.solid');
    if (canvas && getComputedStyle(canvas).display !== 'none') return 'webgl';
    return document.querySelector('.stage video') ? 'video' : 'still';
  });
  await shot(daniel.page, 'einladung');
  check(`Startbildschirm zeigt Bühne (Darstellung: ${stageMode})`, await daniel.page.locator('.stage .plate').count() > 0);
  check('Einladungscode aus dem Link übernommen', (await daniel.page.getByLabel('Einladungscode').inputValue()) === INVITE);
  const manifest = await (await daniel.page.request.get(`${APP}/manifest.webmanifest`)).json();
  check('Installierbar: Manifest mit relativem Start und Bereich', manifest.start_url === './' && manifest.scope === './' && manifest.display === 'standalone');
  const swScope = await daniel.page.evaluate(() => Promise.race([
    navigator.serviceWorker.ready.then((registration) => registration.scope),
    new Promise((resolve) => setTimeout(() => resolve('kein Service Worker nach 10 s'), 10000)),
  ]));
  check('Service Worker aktiv mit Bereich der App', swScope === `${APP}/`, swScope);

  await joinTable(daniel.page, 'Daniel', MODERATOR);
  await tab(daniel.page, 'Mehr').waitFor();

  // ------------------------------------------------------------ Logo-Kandidaten
  await tab(daniel.page, 'Mehr').click();
  await daniel.page.getByRole('button', { name: 'Kandidaten und Ergebnis verwalten' }).click();
  const admin = dialog(daniel.page, 'Logo-Abstimmung');
  await admin.getByLabel('Name').fill('Tafelrunde im Kerzenlicht');
  await admin.getByLabel('Bild').setInputFiles(join(ROOT, 'public/buehne/standbild.webp'));
  await admin.getByRole('button', { name: 'Hinzufügen' }).click();
  await admin.getByText('Tafelrunde im Kerzenlicht').waitFor({ timeout: 15000 });
  await admin.getByLabel('Name').fill('Sockel vor dem Kamin');
  await admin.getByLabel('Bild').setInputFiles(join(ROOT, 'public/buehne/grundbild.webp'));
  await admin.getByRole('button', { name: 'Hinzufügen' }).click();
  // Ab drei Kandidaten beginnt die Abstimmung, auch für den Moderator.
  await daniel.page.getByRole('heading', { name: 'Welches Bild steht für unseren Stammtisch?' }).waitFor({ timeout: 15000 });
  check('Ab 3 Kandidaten startet die Abstimmung', true);
  await daniel.page.getByRole('button', { name: 'Später abstimmen' }).click();
  await tab(daniel.page, 'Mehr').click();
  await daniel.page.getByRole('button', { name: 'Kandidaten und Ergebnis verwalten' }).click();
  await admin.getByText('Sockel vor dem Kamin').waitFor();
  await shot(daniel.page, 'logo-kandidaten');
  check('Moderator lädt Logo-Kandidaten hoch', await admin.locator('li.candidate').count() === 3);
  await admin.getByRole('button', { name: 'Schließen' }).first().click();
  await daniel.page.getByRole('button', { name: 'Jetzt abstimmen' }).click();
  for (const button of await daniel.page.locator('button.candidate').all()) await button.click();
  await daniel.page.getByRole('button', { name: 'Stimmen abgeben' }).click();
  await tab(daniel.page, 'Ideen').waitFor();

  // ------------------------------------------------------------ Logo-Abstimmung
  const alice = await newPhone(browser, 'Alice');
  await joinTable(alice.page, 'Alice');
  await alice.page.getByRole('heading', { name: 'Welches Bild steht für unseren Stammtisch?' }).waitFor();
  for (const button of await alice.page.locator('button.candidate').all()) await button.click();
  await shot(alice.page, 'logo-abstimmung');
  check('Abstimmung verlangt genau 3', await alice.page.getByRole('button', { name: 'Stimmen abgeben' }).isEnabled());
  await alice.page.getByRole('button', { name: 'Stimmen abgeben' }).click();
  await tab(alice.page, 'Ideen').waitFor();

  const bob = await newPhone(browser, 'Bob');
  await joinTable(bob.page, 'Bob');
  await bob.page.getByRole('button', { name: 'Später abstimmen' }).click();
  await tab(bob.page, 'Ideen').waitFor();

  // ------------------------------------------------------- Karten mit Schlagwörtern
  const first = await createCard(alice.page, 'Radweg am Kanal beleuchten', 'Abends ist die Strecke zwischen Hafen und Uni stockdunkel. Solarleuchten? https://www.muenster.de', 'stadt, licht');
  await shot(alice.page, 'karte-anlegen');
  await first.getByRole('button', { name: 'Karte hinlegen' }).click();
  await dialog(alice.page, 'Karte').getByRole('button', { name: 'Schließen' }).click();
  for (const [title, body, tags] of [
    ['Bürgerhaushalt nutzen', 'Die Stadt fördert Projekte aus dem Bürgerhaushalt.', 'stadt'],
    ['KI-Sprechstunde in der Stadtbücherei', 'Einmal im Monat Fragen beantworten.', 'ki, bildung'],
  ]) {
    const form = await createCard(alice.page, title, body, tags);
    await form.getByRole('button', { name: 'Karte hinlegen' }).click();
    await dialog(alice.page, 'Karte').getByRole('button', { name: 'Schließen' }).click();
  }

  // ------------------------------------------------- Folgekarte und Stammbaum
  const base = await openCardFromList(alice.page, 'Bürgerhaushalt nutzen');
  await base.getByRole('button', { name: 'Weiterentwickeln' }).click();
  const branch = dialog(alice.page, 'Weiterentwickeln');
  await branch.getByLabel('Titel').fill('Antrag: Licht am Kanal aus dem Bürgerhaushalt');
  await branch.getByLabel('Gedanke').fill('Wir reichen den Radweg als Projekt ein. Wer schreibt mit?');
  await shot(alice.page, 'folgekarte-abzweigen');
  check('Folgekarte übernimmt Schlagwörter der Ausgangskarte', await branch.getByText('#stadt').count() === 1);
  await branch.getByRole('button', { name: 'Karte hinlegen' }).click();
  const child = dialog(alice.page, 'Karte');
  await child.getByRole('heading', { name: 'Antrag: Licht am Kanal aus dem Bürgerhaushalt' }).waitFor();
  await child.getByText('„Bürgerhaushalt nutzen“').waitFor();
  check('Folgekarte zeigt „baut auf … auf“', await child.getByRole('button', { name: /Baut auf/ }).count() === 1);
  await alice.page.waitForTimeout(1500);
  check('Folgekarte automatisch verknüpft', await child.getByText('baut auf', { exact: true }).count() === 1);
  await shot(alice.page, 'folgekarte-detail');
  await child.getByRole('button', { name: /Stammbaum/ }).click();
  const tree = dialog(alice.page, 'Stammbaum');
  await tree.getByText('Bürgerhaushalt nutzen').waitFor();
  await shot(alice.page, 'stammbaum');
  check('Stammbaum zeigt Vorfahren und aktuelle Karte', await tree.locator('.node').count() === 2);
  await tree.getByRole('button', { name: 'Schließen' }).click();
  await child.getByRole('button', { name: 'Schließen' }).click();

  // --------------------------------------------------------- Verknüpfen und Faden
  const card = await openCardFromList(alice.page, 'Radweg am Kanal beleuchten');
  await card.getByRole('button', { name: 'Verknüpfen' }).click();
  const linkForm = dialog(alice.page, 'Verknüpfen');
  await linkForm.getByLabel('Beschriftung (optional)').fill('braucht Raum');
  await linkForm.getByText('KI-Sprechstunde in der Stadtbücherei').click();
  await shot(alice.page, 'karten-verknuepfen');
  await linkForm.getByRole('button', { name: 'Verknüpfung anlegen' }).click();
  await card.getByText('braucht Raum').waitFor();
  await card.getByRole('button', { name: /Daumen hoch/ }).click();
  const threadInput = card.getByLabel('Gedanken dazu …');
  await threadInput.pressSequentially('Frag mal @Bo', { delay: 20 });
  await alice.page.getByRole('option', { name: '@Bob' }).click();
  await threadInput.pressSequentially('ob der Bezirksbeirat mitmacht.', { delay: 5 });
  await shot(alice.page, 'erwaehnung-vorschlag');
  await card.getByRole('button', { name: 'Senden' }).click();
  await card.locator('.message').filter({ hasText: 'Bezirksbeirat' }).waitFor();
  check('Erwähnung wird im Text hervorgehoben', await card.locator('.mention', { hasText: '@Bob' }).count() === 1);
  await shot(alice.page, 'karte-detail-gespraech');
  await alice.page.goBack();
  await card.waitFor({ state: 'detached' });
  check('Zurück-Taste schließt das Blatt und bleibt in der App', alice.page.url().startsWith(APP) && await tab(alice.page, 'Ideen').isVisible());

  // --------------------------------------------------------- Liste, Filter, Netz
  await alice.page.getByRole('button', { name: 'Liste' }).click();
  check('Listenansicht zeigt 4 Karten', await alice.page.locator('ul.list > li article').count() === 4);
  await alice.page.getByRole('group', { name: 'Nach Schlagwort filtern' }).getByRole('button', { name: /#ki/ }).click();
  await shot(alice.page, 'liste-filter');
  check('Schlagwort-Filter in der Liste', await alice.page.locator('ul.list > li article').count() === 1);
  await alice.page.getByRole('button', { name: 'Netzwerk' }).click();
  await alice.page.locator('.svelte-flow__node').first().waitFor();
  check('Schlagwort-Filter im Netz', await alice.page.locator('.svelte-flow__node').count() === 1);
  await alice.page.getByRole('button', { name: 'Alle zeigen' }).click();
  await alice.page.waitForTimeout(900);
  await shot(alice.page, 'netzwerk');
  check('Netzwerk zeigt 4 Karten und 2 Verknüpfungen', await alice.page.locator('.svelte-flow__node').count() === 4
    && await alice.page.locator('.svelte-flow__edge').count() === 2);
  const stripes = await alice.page.locator('.svelte-flow__node .node').evaluateAll((nodes) => new Set(nodes.map((node) => getComputedStyle(node).borderTopColor)).size);
  check('Netz färbt Karten nach Schlagwort', stripes >= 2, `${stripes} Farben`);

  // ------------------------------------------------- Frage der Woche (Moderator)
  await daniel.page.reload();
  const pinCard = await openCardFromList(daniel.page, 'KI-Sprechstunde in der Stadtbücherei');
  check('Fremde Karte: kein Bearbeiten-Knopf', await pinCard.getByRole('button', { name: 'Bearbeiten' }).count() === 0);
  await pinCard.getByRole('button', { name: 'Frage der Woche' }).click();
  await pinCard.getByText('Frage der Woche', { exact: true }).first().waitFor();
  await pinCard.getByRole('button', { name: 'Schließen' }).click();
  await alice.page.waitForTimeout(3500);
  await tab(alice.page, 'Nächster Stammtisch').click();
  await alice.page.locator('.pinned').waitFor({ timeout: 10000 });
  check('Frage der Woche oben im Stammtisch-Bereich', await alice.page.locator('.pinned', { hasText: 'KI-Sprechstunde' }).count() === 1);

  // --------------------------------------------------- Termin ändern mit Begründung
  await alice.page.getByRole('button', { name: 'Termin ändern' }).click();
  const meetingForm = dialog(alice.page, 'Termin ändern');
  await meetingForm.getByLabel('Datum').fill('2026-11-12');
  await meetingForm.getByLabel('Uhrzeit').fill('19:30');
  await meetingForm.getByLabel('Ort').fill('Hafenkäserei, Münster');
  check('Ohne Begründung nicht speicherbar', await meetingForm.getByRole('button', { name: 'Änderung eintragen' }).isDisabled());
  await meetingForm.getByLabel('Begründung (Pflicht)').fill('Raum ist an dem Abend frei, Beamer vorhanden.');
  await shot(alice.page, 'termin-aendern');
  await meetingForm.getByRole('button', { name: 'Änderung eintragen' }).click();
  await alice.page.getByRole('heading', { name: /12\. November 2026/ }).waitFor();
  await alice.page.getByRole('button', { name: /1 Änderung/ }).click();
  await alice.page.getByText('„Raum ist an dem Abend frei, Beamer vorhanden.“').waitFor();
  await shot(alice.page, 'termin-protokoll');
  check('Änderungsprotokoll zeigt Begründung', true);

  // ----------------------------------------------------------------- Beiträge
  for (const [kind, title, idea, tags] of [['Anliegen', 'Beamer und Verlängerungskabel organisieren', '', 'technik'], ['Vorschlag', 'Kurzvortrag: Bürgerhaushalt in 5 Minuten', 'Bürgerhaushalt nutzen', 'stadt']]) {
    await alice.page.getByRole('button', { name: 'Beitrag', exact: true }).click();
    const contributionForm = dialog(alice.page, 'Neuer Beitrag');
    await contributionForm.getByText(kind, { exact: true }).click();
    await contributionForm.getByLabel('Titel').fill(title);
    if (idea) await contributionForm.getByLabel('Bezug zu einer Ideen-Karte (optional)').selectOption({ label: idea });
    await contributionForm.getByRole('textbox', { name: /Schlagwörter/ }).fill(tags);
    await contributionForm.getByRole('textbox', { name: /Schlagwörter/ }).press('Enter');
    if (idea) await shot(alice.page, 'beitrag-anlegen');
    await contributionForm.getByRole('button', { name: 'Beitrag einreichen' }).click();
  }
  await alice.page.getByRole('heading', { name: 'Kurzvortrag: Bürgerhaushalt in 5 Minuten' }).waitFor();
  check('Zwei Beiträge mit Schlagwörtern sichtbar', await alice.page.locator('ul.items article').count() === 2
    && await alice.page.locator('ul.items .tags', { hasText: '#technik' }).count() === 1);
  await alice.page.locator('ul.items article', { hasText: 'Kurzvortrag' }).getByRole('button', { name: /Daumen hoch/ }).click();

  // --------------------------------------------------------------------- Slots
  for (const [page, title, minutes] of [[alice.page, 'Agenten in 10 Minuten', '10 Min.'], [bob.page, 'Lokale Sprachmodelle auf dem Laptop', '15 Min.']]) {
    if (page === bob.page) await tab(bob.page, 'Nächster Stammtisch').click();
    await page.getByRole('button', { name: 'Slot anbieten' }).click();
    await page.getByLabel('Thema deines Kurzbeitrags').fill(title);
    await page.getByText(minutes, { exact: true }).click();
    await page.getByRole('button', { name: 'Slot anbieten' }).click();
    await page.locator('.slot', { hasText: title }).waitFor({ timeout: 10000 });
  }
  await alice.page.waitForTimeout(3000);
  await alice.page.locator('.slot', { hasText: 'Lokale Sprachmodelle' }).getByRole('button', { name: /Daumen hoch/ }).click();
  await tab(daniel.page, 'Nächster Stammtisch').click();
  await daniel.page.locator('.slot', { hasText: 'Agenten' }).waitFor({ timeout: 10000 });
  await daniel.page.waitForTimeout(3000);
  await daniel.page.getByRole('button', { name: 'Agenten in 10 Minuten nach oben' }).click();
  await daniel.page.waitForTimeout(800);
  await daniel.page.locator('.slots').scrollIntoViewIfNeeded();
  await shot(daniel.page, 'slots-reihenfolge');
  const order = await daniel.page.locator('.slot strong').allTextContents();
  check('Moderator setzt die Reihenfolge der Slots', order[0] === 'Agenten in 10 Minuten', order.join(' | '));
  check('Slots zeigen Uhrzeit ab Terminbeginn', await daniel.page.locator('.slot', { hasText: 'Agenten' }).getByText('19:30 Uhr').count() === 1);
  check('Teilnehmer sehen keine Pfeile für die Reihenfolge', await alice.page.getByRole('button', { name: /nach oben/ }).count() === 0);

  // ---------------------------------------------------------------------- Chat
  await tab(bob.page, 'Chat').click();
  const bobInput = bob.page.getByLabel('Nachricht an alle …');
  await bobInput.pressSequentially('Hallo @Al', { delay: 20 });
  await bob.page.getByRole('option', { name: '@Alice' }).click();
  await bobInput.pressSequentially(`schau mal hier: ${APP}/ – wäre das was für den Abend?`, { delay: 2 });
  await bob.page.getByRole('button', { name: 'Senden' }).click();
  await bob.page.locator('.message', { hasText: 'wäre das was für den Abend' }).waitFor();
  await bob.page.locator('.preview').first().waitFor({ timeout: 15000 });
  check('Linkvorschau mit Titel der Seite', await bob.page.locator('.preview', { hasText: 'KI Stammtisch Münster' }).count() === 1);

  await alice.page.waitForTimeout(3000);
  check('Ungelesen-Zähler am Chat', await tab(alice.page, /Chat \(\d+ neu\)/).count() === 1);
  await tab(alice.page, 'Chat').click();
  const bobMessage = alice.page.locator('.message', { hasText: 'wäre das was für den Abend' }).first();
  await bobMessage.waitFor({ timeout: 10000 });
  check('Gruppenchat zeigt Faden-Nachricht als „Antwort zu Karte“', await alice.page.locator('.context', { hasText: 'Antwort zu Karte „Radweg am Kanal beleuchten“' }).count() === 1);
  await bobMessage.getByRole('button', { name: 'Reagieren' }).click();
  await bobMessage.getByRole('button', { name: 'Reaktion 🍻' }).click();
  await bobMessage.getByRole('button', { name: 'Weitere Aktionen' }).click();
  await alice.page.getByRole('menuitem', { name: 'Antworten' }).click();
  await alice.page.getByLabel('Nachricht an alle …').fill('Gute Idee! Ich bring den Beamer mit.');
  await alice.page.getByRole('button', { name: 'Senden' }).click();
  const reply = alice.page.locator('.message', { hasText: 'Ich bring den Beamer mit' });
  await reply.waitFor();
  check('Antwort zitiert die Nachricht', await reply.locator('.quote', { hasText: 'Bob:' }).count() === 1);
  check('Reaktion sichtbar', await bobMessage.locator('.reactions', { hasText: '🍻 1' }).count() === 1);
  await shot(alice.page, 'chat-antwort-reaktion');

  await alice.page.locator('input[type="file"]').setInputFiles(join(ROOT, 'public', 'icons', 'icon-192.png'));
  await alice.page.locator('.message img[alt="icon-192.png"]').waitFor({ timeout: 20000 });
  check('Bild-Anhang hochgeladen und angezeigt', true);
  await alice.page.getByRole('button', { name: 'Sprachnachricht aufnehmen' }).click();
  await alice.page.getByRole('status').filter({ hasText: 'Aufnahme' }).waitFor();
  await alice.page.waitForTimeout(2200);
  await shot(alice.page, 'sprachnachricht-aufnahme');
  await alice.page.getByRole('button', { name: 'Senden' }).click();
  await alice.page.locator('.message audio').waitFor({ timeout: 20000 });
  const audioOk = await alice.page.locator('.message audio').evaluate((audio) => new Promise((resolve) => {
    if (audio.readyState >= 1) resolve(true);
    audio.addEventListener('loadedmetadata', () => resolve(true), { once: true });
    audio.addEventListener('error', () => resolve(false), { once: true });
    setTimeout(() => resolve(audio.readyState >= 1), 5000);
  }));
  check('Sprachnachricht aufgenommen, hochgeladen und abspielbar', audioOk);
  await shot(alice.page, 'chat-anhaenge');

  const own = alice.page.locator('.message', { hasText: 'Ich bring den Beamer mit' });
  await own.getByRole('button', { name: 'Weitere Aktionen' }).click();
  await alice.page.getByRole('menuitem', { name: 'Bearbeiten' }).click();
  await alice.page.getByLabel('Nachricht an alle …').fill('Gute Idee! Ich bring Beamer und Kabel mit.');
  await alice.page.getByRole('button', { name: 'Änderung speichern' }).click();
  await alice.page.locator('.message', { hasText: 'Beamer und Kabel' }).getByRole('button', { name: 'bearbeitet' }).click();
  await dialog(alice.page, 'Verlauf der Nachricht').getByText('Ich bring den Beamer mit.').waitFor();
  check('Bearbeiten mit Verlauf', true);
  await dialog(alice.page, 'Verlauf der Nachricht').getByRole('button', { name: 'Schließen' }).click();

  await bobMessage.getByRole('button', { name: 'Weitere Aktionen' }).click();
  await alice.page.getByRole('menuitem', { name: 'Daraus eine Karte machen' }).click();
  const fromChat = dialog(alice.page, 'Karte aus dem Chat');
  await fromChat.getByLabel('Titel').fill('Abendprogramm aus dem Chat');
  await shot(alice.page, 'daraus-eine-karte');
  await fromChat.getByRole('button', { name: 'Karte hinlegen' }).click();
  const newCard = dialog(alice.page, 'Karte');
  await newCard.getByRole('heading', { name: 'Abendprogramm aus dem Chat' }).waitFor();
  check('Karte aus Chat-Nachricht verweist auf die Nachricht', await newCard.getByRole('button', { name: /Aus dem Chat: Bob/ }).count() === 1);
  await newCard.getByRole('button', { name: /Aus dem Chat: Bob/ }).click();
  await alice.page.locator('.message.highlighted', { hasText: 'wäre das was für den Abend' }).waitFor({ timeout: 5000 });
  check('Von der Karte zurück zur Nachricht (beidseitig erreichbar)', true);
  await alice.page.waitForTimeout(1000);
  check('Nachricht zeigt die daraus entstandene Karte', await bobMessage.getByText('Daraus wurde die Karte „Abendprogramm aus dem Chat“').count() === 1);

  // ------------------------------------------------- Neu seit dem letzten Besuch
  await daniel.page.reload();
  await tab(daniel.page, 'Ideen').waitFor();
  await daniel.page.waitForTimeout(1500);
  await tab(daniel.page, 'Ideen').click();
  const ideasLabel = await tab(daniel.page, 'Ideen').getAttribute('aria-label');
  await daniel.page.getByRole('button', { name: 'Liste' }).click();
  await shot(daniel.page, 'neu-seit-besuch');
  check('Neues seit dem letzten Besuch hervorgehoben', /\(\d+ neu\)/.test(ideasLabel ?? '') && await daniel.page.locator('ul.list .badge', { hasText: 'neu' }).count() >= 4, ideasLabel ?? '');

  // ------------------------------------------------- Papierkorb
  const doomed = await openCardFromList(alice.page, 'Abendprogramm aus dem Chat');
  await doomed.getByRole('button', { name: 'Löschen' }).click();
  await tab(daniel.page, 'Mehr').click();
  await daniel.page.waitForTimeout(3500);
  await daniel.page.getByRole('button', { name: 'Papierkorb' }).click();
  const trash = dialog(daniel.page, 'Papierkorb');
  await trash.getByText('Abendprogramm aus dem Chat').waitFor({ timeout: 10000 });
  await shot(daniel.page, 'papierkorb');
  await trash.getByRole('button', { name: 'Wiederherstellen' }).first().click();
  await trash.getByText('Der Papierkorb ist leer.').waitFor({ timeout: 10000 });
  check('Moderator stellt Karte aus dem Papierkorb wieder her', true);
  await trash.getByRole('button', { name: 'Schließen' }).click();

  // ------------------------------------------------- Benachrichtigungen und Export
  await tab(alice.page, 'Mehr').click();
  await alice.page.getByRole('heading', { name: 'Benachrichtigungen' }).scrollIntoViewIfNeeded();
  // Headless Chromium meldet Benachrichtigungen immer als blockiert; die App erklärt dann den Weg in die Einstellungen.
  await alice.page.getByText('Benachrichtigungen sind für diese Seite blockiert.').waitFor({ timeout: 10000 });
  check('Blockierte Benachrichtigungen werden erklärt', true);
  const aliceSession = await alice.page.evaluate(() => localStorage.getItem('stammtisch.sitzung'));
  const android = await browser.newContext(PHONE);
  const androidPage = await android.newPage();
  await androidPage.addInitScript((value) => {
    localStorage.setItem('stammtisch.sitzung', value);
    Object.defineProperty(Notification, 'permission', { get: () => 'default' });
  }, aliceSession);
  await androidPage.goto(`${APP}/#/mehr`);
  await androidPage.getByRole('button', { name: 'Einschalten' }).waitFor({ timeout: 15000 });
  await androidPage.getByRole('heading', { name: 'Benachrichtigungen' }).scrollIntoViewIfNeeded();
  await shot(androidPage, 'benachrichtigungen');
  check('Push-Einstellungen mit Einschalten und Chat-Option', await androidPage.getByLabel('Auch bei jeder Nachricht im Gruppenchat').count() === 1);
  await android.close();
  const iphone = await browser.newContext({ ...PHONE, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1' });
  const iphonePage = await iphone.newPage();
  await iphonePage.addInitScript((value) => localStorage.setItem('stammtisch.sitzung', value), aliceSession);
  await iphonePage.goto(`${APP}/#/mehr`);
  await iphonePage.getByText('Zum Home-Bildschirm').waitFor({ timeout: 15000 });
  await iphonePage.getByRole('heading', { name: 'Benachrichtigungen' }).scrollIntoViewIfNeeded();
  await shot(iphonePage, 'benachrichtigungen-iphone');
  check('iPhone im Browser: Anleitung „Zum Home-Bildschirm“', true);
  await iphone.close();

  await alice.page.getByRole('heading', { name: 'Export' }).scrollIntoViewIfNeeded();
  await shot(alice.page, 'export');
  const ideasExport = await waitForDownload(alice.page, () => alice.page.locator('.group', { hasText: 'Ideennetz' }).getByRole('button', { name: 'JSON' }).click());
  const ideasData = JSON.parse(ideasExport.content.toString('utf8'));
  check('Export Ideennetz als JSON', /^ideennetz-\d{4}-\d{2}-\d{2}\.json$/.test(ideasExport.name) && ideasData.karten.length === 5 && ideasData.verknuepfungen.length === 2, ideasExport.name);
  const ideasMd = await waitForDownload(alice.page, () => alice.page.locator('.group', { hasText: 'Ideennetz' }).getByRole('button', { name: 'Markdown' }).click());
  check('Export Ideennetz als Markdown', ideasMd.content.toString('utf8').includes('- braucht Raum → KI-Sprechstunde in der Stadtbücherei'));
  const png = await waitForDownload(alice.page, () => alice.page.getByRole('button', { name: 'Bild (PNG)' }).click());
  check('Export Ideennetz als PNG', png.content.subarray(1, 4).toString() === 'PNG' && png.content.length > 20000, `${png.content.length} Bytes`);
  const chatExport = await waitForDownload(alice.page, () => alice.page.locator('.group', { hasText: 'Chat' }).getByRole('button', { name: 'JSON' }).click());
  const chatData = JSON.parse(chatExport.content.toString('utf8'));
  check('Export Chat als JSON (mit Bezug und Reaktionen)', chatData.nachrichten.some((entry) => entry.bezug === 'Karte: Radweg am Kanal beleuchten')
    && chatData.nachrichten.some((entry) => entry.reaktionen.length === 1));
  const chatMd = await waitForDownload(alice.page, () => alice.page.locator('.group', { hasText: 'Chat' }).getByRole('button', { name: 'Markdown' }).click());
  check('Export Chat als Markdown', chatMd.content.toString('utf8').includes('# Stammtisch-Chat'));

  // ------------------------------------------------- Offline-Eingabe
  await alice.context.setOffline(true);
  await tab(alice.page, 'Ideen').click();
  const offlineForm = await createCard(alice.page, 'Offline notiert: Lastenrad-Verleih', '', '');
  await offlineForm.getByRole('button', { name: 'Karte hinlegen' }).click();
  await dialog(alice.page, 'Karte').getByRole('button', { name: 'Schließen' }).click();
  await shot(alice.page, 'offline');
  check('Offline-Hinweis sichtbar', await alice.page.getByText('Offline', { exact: true }).isVisible());
  await alice.context.setOffline(false);
  await alice.page.locator('.topbar .chip', { hasText: 'wird gesendet' }).waitFor({ state: 'detached', timeout: 20000 });
  check('Offline-Eingabe wird später gesendet', true);

  // ------------------------------------------------- Ergebnis freigeben
  await tab(daniel.page, 'Mehr').click();
  await daniel.page.getByRole('button', { name: 'Kandidaten und Ergebnis verwalten' }).click();
  const release = dialog(daniel.page, 'Logo-Abstimmung');
  await release.getByRole('button', { name: 'Ergebnis freigeben' }).click();
  const tied = release.getByRole('button', { name: 'Gewinner' });
  await daniel.page.waitForTimeout(800);
  if (await tied.count() > 0) await tied.first().click();
  await release.getByText('Das Ergebnis ist freigegeben.').waitFor({ timeout: 10000 });
  await release.getByRole('button', { name: 'Schließen' }).first().click();

  // ------------------------------------------------- Termin abschließen und Protokoll
  await tab(daniel.page, 'Nächster Stammtisch').click();
  await daniel.page.getByRole('button', { name: 'Termin abschließen' }).click();
  await dialog(daniel.page, 'Termin abschließen?').getByRole('button', { name: 'Abschließen und archivieren' }).click();
  await daniel.page.getByText(/übernommen vom/).first().waitFor({ timeout: 10000 });
  check('Offene Beiträge in den nächsten Termin übernommen', await daniel.page.locator('ul.items article').count() === 2);
  await daniel.page.getByRole('button', { name: /Archiv \(1\)/ }).click();
  const archive = dialog(daniel.page, 'Archiv');
  await archive.locator('summary').first().click();
  await archive.getByRole('button', { name: 'Protokoll' }).click();
  const protocol = dialog(daniel.page, 'Protokoll');
  await protocol.getByText('Agenten in 10 Minuten').waitFor();
  await shot(daniel.page, 'protokoll');
  check('Protokoll: Beiträge mit Daumen und Ergebnis', await protocol.locator('.row', { hasText: 'Kurzvortrag: Bürgerhaushalt' }).getByText('übertragen').count() === 1
    && await protocol.getByText('1 Daumen').count() >= 1);
  check('Protokoll: neue Karten und Chat-Highlights', await protocol.getByText('Radweg am Kanal beleuchten').count() >= 1
    && await protocol.locator('.quote', { hasText: 'wäre das was für den Abend' }).count() === 1);
  await protocol.locator('.quote').last().scrollIntoViewIfNeeded();
  await shot(daniel.page, 'protokoll-highlights');
  const pdf = await waitForDownload(daniel.page, () => protocol.getByRole('button', { name: 'Als PDF' }).click());
  check('Protokoll als PDF herunterladbar', pdf.content.subarray(0, 5).toString() === '%PDF-' && /^protokoll-stammtisch-2026-11-12\.pdf$/.test(pdf.name), `${pdf.name}, ${pdf.content.length} Bytes`);
  await protocol.getByRole('button', { name: 'Schließen' }).click();
  await archive.getByRole('button', { name: 'Schließen' }).click();

  await alice.page.waitForTimeout(3500);
  await tab(alice.page, 'Nächster Stammtisch').click();
  await alice.page.locator('.watermark').waitFor({ timeout: 10000 });
  await shot(alice.page, 'nach-freigabe');
  check('Gewähltes Logo wird Wasserzeichen', await alice.page.locator('.watermark').count() === 1);

  await browser.close();

  const relevantErrors = consoleErrors.filter((line) => !/realtime|websocket|ERR_INTERNET_DISCONNECTED|Failed to fetch|net::ERR|Failed to load resource/i.test(line));
  check('Keine Fehler in der Browser-Konsole', relevantErrors.length === 0, relevantErrors.slice(0, 3).join(' | '));
  const failed = results.filter((entry) => !entry.ok);
  for (const entry of results) process.stdout.write(`${entry.ok ? 'BESTANDEN' : 'FEHLER   '}  ${entry.name}${!entry.ok && entry.detail ? `  (${entry.detail})` : ''}\n`);
  process.stdout.write(`\n${results.length - failed.length} von ${results.length} Prüfungen bestanden. Bildschirmfotos: ${OUT}\n`);
  process.exitCode = failed.length === 0 ? 0 : 1;
}

main().catch(async (error) => {
  process.stderr.write(`Abbruch: ${error.stack ?? error.message}\n`);
  for (const { label, page } of openPages) {
    await page.screenshot({ path: join(OUT, `abbruch-${label}.png`) }).catch(() => undefined);
  }
  process.stderr.write(`Letzte Konsolenfehler: ${consoleErrors.slice(-5).join(' | ')}\n`);
  await activeBrowser?.close();
  process.exitCode = 2;
});
