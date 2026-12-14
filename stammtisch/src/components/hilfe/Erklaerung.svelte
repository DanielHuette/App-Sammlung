<script lang="ts">
  import { fly } from 'svelte/transition';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { erklaerung } from '../../lib/erklaerung.svelte';
  import { t } from '../../lib/i18n.svelte';

  interface Seite {
    titel: string;
    text: string;
    tipp?: string;
  }

  const seiten = $derived<Seite[]>([
    { titel: t('erkl.1.titel'), text: t('erkl.1.text'), tipp: t('erkl.1.tipp') },
    { titel: t('erkl.2.titel'), text: t('erkl.2.text') },
    { titel: t('erkl.3.titel'), text: t('erkl.3.text') },
    { titel: t('erkl.4.titel'), text: t('erkl.4.text') },
  ]);
  let index = $state(0);
  let dialog = $state<HTMLDivElement>();

  $effect(() => {
    dialog?.focus();
  });

  const seite = $derived(seiten[index] as Seite);
  const letzte = $derived(index === seiten.length - 1);

  function weiter(): void {
    if (letzte) erklaerung.schliessen();
    else index = index + 1;
  }

  function taste(e: KeyboardEvent): void {
    if (e.key === 'Escape') erklaerung.schliessen();
    if (e.key === 'ArrowRight') weiter();
    if (e.key === 'ArrowLeft' && index > 0) index = index - 1;
  }
</script>

<svelte:window onkeydown={taste} />

<div class="schleier" role="presentation"></div>
<div class="erklaerung flaeche" role="dialog" aria-modal="true" aria-labelledby="erklaerung-titel" tabindex="-1" bind:this={dialog}>
  <p class="zaehler">{t('erkl.zaehler', { n: index + 1, gesamt: seiten.length })}</p>
  {#key index}
    <div class="seite" in:fly={{ x: 24, duration: 220 }}>
      <div class="schema" aria-hidden="true">
        {#if index === 0}
          <svg viewBox="0 0 280 150">
            <rect class="tisch" x="0" y="0" width="280" height="150" rx="16" />
            <g class="karte" transform="translate(22 22) rotate(-3)">
              <rect width="112" height="78" rx="10" />
              <rect class="streifen" width="112" height="7" rx="3" />
              <rect class="zeile stark" x="12" y="20" width="70" height="8" rx="4" />
              <rect class="zeile" x="12" y="36" width="88" height="6" rx="3" />
              <rect class="zeile" x="12" y="48" width="64" height="6" rx="3" />
              <circle class="kopf" cx="20" cy="66" r="6" />
            </g>
            <g class="karte" transform="translate(146 30) rotate(2)">
              <rect width="104" height="86" rx="10" />
              <rect class="seite-papier" x="10" y="10" width="44" height="56" rx="3" />
              <path class="falz" d="M42 10 v12 h12" />
              <rect class="zeile" x="16" y="30" width="30" height="4" rx="2" />
              <rect class="zeile" x="16" y="40" width="26" height="4" rx="2" />
              <rect class="zeile" x="16" y="50" width="30" height="4" rx="2" />
              <rect class="marke" x="60" y="12" width="36" height="13" rx="6.5" />
              <rect class="zeile stark" x="10" y="73" width="70" height="7" rx="3.5" />
            </g>
            <g transform="translate(176 118)">
              <rect class="knopf" width="86" height="26" rx="13" />
              <path class="plus" d="M16 13 h12 M22 7 v12" />
              <rect class="knopf-text" x="36" y="10" width="36" height="6" rx="3" />
            </g>
          </svg>
        {:else if index === 1}
          <svg viewBox="0 0 280 150">
            <rect class="tisch" x="0" y="0" width="280" height="150" rx="16" />
            <defs>
              <marker id="pfeil" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
                <path class="pfeilspitze" d="M0 0 L10 5 L0 10 z" />
              </marker>
            </defs>
            <path class="linie" d="M78 50 C 120 50, 150 50, 190 50" marker-end="url(#pfeil)" />
            <rect class="etikett" x="104" y="38" width="62" height="18" rx="9" />
            <text class="etikett-text" x="135" y="51">{t('erkl.2.braucht')}</text>
            <path class="linie" d="M48 70 C 48 96, 48 100, 48 104" marker-end="url(#pfeil)" />
            <path class="linie zart" d="M48 70 C 70 96, 100 100, 116 106" marker-end="url(#pfeil)" />
            <g class="karte">
              <rect x="16" y="30" width="64" height="40" rx="8" />
              <rect class="zeile stark" x="26" y="42" width="38" height="6" rx="3" />
              <rect class="zeile" x="26" y="54" width="30" height="5" rx="2.5" />
            </g>
            <g class="karte">
              <rect x="192" y="30" width="72" height="40" rx="8" />
              <rect class="zeile stark" x="202" y="42" width="44" height="6" rx="3" />
              <rect class="zeile" x="202" y="54" width="34" height="5" rx="2.5" />
            </g>
            <g class="karte neu">
              <rect x="16" y="106" width="64" height="32" rx="8" />
              <rect class="zeile stark" x="26" y="117" width="36" height="6" rx="3" />
            </g>
            <g class="karte neu">
              <rect x="96" y="106" width="64" height="32" rx="8" />
              <rect class="zeile stark" x="106" y="117" width="40" height="6" rx="3" />
            </g>
            <g transform="translate(196 96)">
              <circle class="ast-punkt" cx="20" cy="8" r="6" />
              <path class="ast" d="M20 14 v10 M20 24 h-16 v8 M20 24 h16 v8" />
              <circle class="ast-punkt zart" cx="4" cy="38" r="5" />
              <circle class="ast-punkt zart" cx="36" cy="38" r="5" />
            </g>
          </svg>
        {:else if index === 2}
          <svg viewBox="0 0 280 150">
            <rect class="tisch" x="0" y="0" width="280" height="150" rx="16" />
            <g class="karte" transform="translate(16 18)">
              <rect width="74" height="80" rx="10" />
              <rect class="kalender-kopf" width="74" height="22" rx="10" />
              <rect class="kalender-kopf" y="12" width="74" height="10" />
              <text class="kalender-zahl" x="37" y="60">12</text>
              <rect class="zeile" x="18" y="66" width="38" height="5" rx="2.5" />
            </g>
            <g transform="translate(104 18)">
              {#each [0, 1, 2] as i (i)}
                <g class="karte" transform="translate(0 {i * 27})">
                  <rect width="160" height="22" rx="7" />
                  <rect class="zeile stark" x="10" y="8" width={78 - i * 14} height="6" rx="3" />
                  <rect class="marke" x="122" y="5" width="30" height="12" rx="6" />
                </g>
              {/each}
            </g>
            <g transform="translate(16 112)">
              <rect class="slot" width="70" height="18" rx="6" />
              <rect class="slot zwei" x="74" width="46" height="18" rx="6" />
              <rect class="slot drei" x="124" width="92" height="18" rx="6" />
              <g class="karte" transform="translate(222 -10)">
                <rect width="34" height="38" rx="5" />
                <rect class="zeile" x="7" y="9" width="20" height="4" rx="2" />
                <rect class="zeile" x="7" y="17" width="16" height="4" rx="2" />
                <rect class="zeile" x="7" y="25" width="20" height="4" rx="2" />
              </g>
            </g>
          </svg>
        {:else}
          <svg viewBox="0 0 280 150">
            <rect class="tisch" x="0" y="0" width="280" height="150" rx="16" />
            <g class="blase">
              <rect x="16" y="16" width="150" height="30" rx="12" />
              <rect class="zeile" x="28" y="28" width="96" height="6" rx="3" />
            </g>
            <g class="blase eigen">
              <rect x="96" y="56" width="168" height="30" rx="12" />
              <text class="erwaehnung" x="108" y="76">@Anna</text>
              <rect class="zeile" x="158" y="68" width="88" height="6" rx="3" />
            </g>
            <g class="blase">
              <rect x="16" y="96" width="132" height="38" rx="12" />
              <rect class="zeile" x="28" y="108" width="100" height="6" rx="3" />
              <rect class="zeile" x="28" y="120" width="70" height="6" rx="3" />
            </g>
            <path class="linie" d="M152 115 C 180 115, 186 115, 204 115" marker-end="url(#pfeil-chat)" />
            <defs>
              <marker id="pfeil-chat" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto">
                <path class="pfeilspitze" d="M0 0 L10 5 L0 10 z" />
              </marker>
            </defs>
            <g class="karte neu" transform="translate(208 96)">
              <rect width="56" height="38" rx="8" />
              <rect class="zeile stark" x="9" y="11" width="34" height="6" rx="3" />
              <rect class="zeile" x="9" y="23" width="26" height="5" rx="2.5" />
            </g>
          </svg>
        {/if}
      </div>
      <h2 id="erklaerung-titel">{seite.titel}</h2>
      <p>{seite.text}</p>
      {#if seite.tipp}
        <p class="tipp">{seite.tipp}</p>
      {/if}
    </div>
  {/key}
  <div class="punkte" aria-hidden="true">
    {#each seiten as _, i}
      <span class:aktiv={i === index}></span>
    {/each}
  </div>
  <div class="knoepfe">
    <button class="btn btn-quiet" type="button" use:hinweis={t('erkl.ueberspringen.hinweis')} onclick={() => erklaerung.schliessen()}>{t('erkl.ueberspringen')}</button>
    <button class="btn btn-primary" type="button" onclick={weiter}>{letzte ? t('erkl.los') : t('allg.weiter')}</button>
  </div>
</div>

<style>
  .schleier {
    position: fixed;
    inset: 0;
    z-index: 900;
    background: rgb(18 10 4 / 0.72);
  }
  .erklaerung {
    position: fixed;
    left: 50%;
    top: 50%;
    z-index: 901;
    transform: translate(-50%, -50%);
    width: min(100vw - 32px, 420px);
    max-height: calc(100dvh - 32px);
    overflow-y: auto;
    display: grid;
    gap: 0.8rem;
    padding: 1.1rem 1.2rem 1rem;
    border-radius: var(--radius-lg);
    background: var(--card);
    border: 1px solid var(--line);
    box-shadow: var(--shadow-lg);
  }
  .erklaerung:focus {
    outline: none;
  }
  .zaehler {
    font-size: 0.74rem;
    font-weight: 800;
    letter-spacing: 0.12em;
    text-transform: uppercase;
    color: var(--accent-strong);
  }
  .seite {
    display: grid;
    gap: 0.6rem;
  }
  .seite p {
    color: var(--ink-soft);
    line-height: 1.55;
  }
  .seite .tipp {
    color: var(--ink);
    font-size: 0.9rem;
    padding: 0.5rem 0.7rem;
    border-radius: var(--radius-sm);
    background: var(--accent-wash);
  }
  .schema svg {
    display: block;
    width: 100%;
    height: auto;
  }
  .punkte {
    display: flex;
    justify-content: center;
    gap: 0.4rem;
  }
  .punkte span {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--line-strong);
    transition: transform 160ms, background-color 160ms;
  }
  .punkte span.aktiv {
    background: var(--accent);
    transform: scale(1.3);
  }
  .knoepfe {
    display: flex;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .knoepfe .btn-primary {
    min-width: 140px;
  }
  .tisch {
    fill: color-mix(in oklab, var(--accent) 10%, var(--paper-deep));
  }
  .karte rect:first-child,
  .karte > rect:only-child {
    fill: var(--card-raised);
    stroke: var(--line-strong);
    stroke-width: 1.2;
  }
  .karte.neu rect:first-child {
    stroke: var(--accent);
    stroke-dasharray: 4 3;
  }
  .streifen {
    fill: var(--accent);
  }
  .zeile {
    fill: var(--line-strong);
  }
  .zeile.stark {
    fill: var(--ink-soft);
  }
  .kopf {
    fill: var(--gold-soft);
    stroke: var(--gold);
  }
  .seite-papier {
    fill: #fff;
    stroke: var(--line-strong);
  }
  .falz {
    fill: none;
    stroke: var(--line-strong);
  }
  .marke {
    fill: var(--accent-tint);
    stroke: color-mix(in oklab, var(--accent) 40%, transparent);
  }
  .knopf {
    fill: var(--accent);
  }
  .plus {
    stroke: #fffaf1;
    stroke-width: 2.4;
    stroke-linecap: round;
  }
  .knopf-text {
    fill: #fffaf1;
    opacity: 0.85;
  }
  .linie {
    fill: none;
    stroke: var(--accent);
    stroke-width: 2;
  }
  .linie.zart {
    stroke-dasharray: 4 4;
  }
  .pfeilspitze {
    fill: var(--accent);
  }
  .etikett {
    fill: var(--card-raised);
    stroke: var(--line-strong);
  }
  .etikett-text {
    font: 600 10px var(--font-body);
    fill: var(--ink-paper);
    text-anchor: middle;
  }
  .ast {
    fill: none;
    stroke: var(--ink-soft);
    stroke-width: 1.6;
  }
  .ast-punkt {
    fill: var(--accent);
  }
  .ast-punkt.zart {
    fill: var(--gold-soft);
    stroke: var(--gold);
  }
  .kalender-kopf {
    fill: var(--brick);
  }
  .kalender-zahl {
    font: 700 24px var(--font-display);
    fill: var(--ink-paper);
    text-anchor: middle;
  }
  .slot {
    fill: var(--accent-tint);
    stroke: var(--accent);
  }
  .slot.zwei {
    fill: var(--gold-soft);
    stroke: var(--gold);
  }
  .slot.drei {
    fill: var(--moss-tint);
    stroke: var(--moss);
  }
  .blase rect:first-child {
    fill: var(--card-raised);
    stroke: var(--line-strong);
  }
  .blase.eigen rect:first-child {
    fill: color-mix(in oklab, var(--accent) 12%, var(--card));
  }
  .erwaehnung {
    font: 700 11px var(--font-body);
    fill: var(--accent-strong-paper);
  }
</style>
