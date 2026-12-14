<script lang="ts">
  import { Coffee } from '@lucide/svelte';
  import { onMount } from 'svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t } from '../../lib/i18n.svelte';
  import { klang, SPUREN, type Spur } from '../../lib/klang.svelte';

  const namen = $derived<Record<Spur, string>>({ cafe: t('klang.cafe'), musik: t('klang.musik'), kamin: t('klang.kamin') });
  const einstellungen = $derived(klang.einstellungen);
  const verfuegbar = $derived(klang.verfuegbar);
  const nichtVerfuegbar = $derived(klang.nichtVerfuegbar);
  let offen = $state(false);
  let huelle = $state<HTMLDivElement>();
  const knopfHinweis = $derived(nichtVerfuegbar ? t('klang.nichtVerfuegbar.hinweis') : t('klang.knopf.hinweis'));

  function ersterDruck(): void {
    window.removeEventListener('pointerdown', ersterDruck, true);
    klang.starten();
  }

  function umschalten(): void {
    if (!nichtVerfuegbar) offen = !offen;
  }

  function aussen(e: PointerEvent): void {
    if (offen && huelle && !huelle.contains(e.target as Node)) offen = false;
  }

  function taste(e: KeyboardEvent): void {
    if (e.key === 'Escape') offen = false;
  }

  onMount(() => {
    klang.vorbereiten();
    if (!klang.gestartet) window.addEventListener('pointerdown', ersterDruck, true);
    return () => window.removeEventListener('pointerdown', ersterDruck, true);
  });
</script>

<svelte:window onpointerdown={aussen} onkeydown={taste} />

<div class="atmosphaere" bind:this={huelle}>
  <button
    type="button"
    class="icon-btn tasse"
    class:aus={!einstellungen.an}
    class:ausgegraut={nichtVerfuegbar}
    aria-haspopup="dialog"
    aria-disabled={nichtVerfuegbar}
    aria-expanded={offen}
    use:hinweis={knopfHinweis}
    onclick={umschalten}
  >
    <Coffee size={22} />
  </button>
  {#if offen}
    <div class="fenster card" role="dialog" aria-label={t('klang.titel')}>
      <div class="kopf">
        <strong>{t('klang.titel')}</strong>
        <button
          type="button"
          class="schalter"
          role="switch"
          aria-checked={einstellungen.an}
          use:hinweis={t('klang.schalter.hinweis')}
          onclick={() => klang.umschalten()}
        >
          <span class="spur-knopf" aria-hidden="true"></span>
          <span>{einstellungen.an ? t('klang.an') : t('klang.aus')}</span>
        </button>
      </div>
      {#each SPUREN as spur (spur)}
        {@const gesperrt = verfuegbar[spur] === 'nein'}
        <div class="spur" class:gesperrt>
          <div class="spur-kopf">
            <label for="klang-{spur}">{namen[spur]}{gesperrt ? t('klang.spurNichtVerfuegbar') : ''}</label>
            <button
              type="button"
              class="schalter klein"
              role="switch"
              aria-checked={einstellungen.spurAn[spur]}
              aria-label={namen[spur]}
              disabled={!einstellungen.an || gesperrt}
              use:hinweis={t('klang.spurSchalter.hinweis', { spur: namen[spur] })}
              onclick={() => klang.umschaltenSpur(spur)}
            >
              <span class="spur-knopf" aria-hidden="true"></span>
            </button>
          </div>
          <input
            id="klang-{spur}"
            type="range"
            min="0"
            max="1"
            step="0.05"
            value={einstellungen[spur]}
            disabled={!einstellungen.an || !einstellungen.spurAn[spur] || gesperrt}
            oninput={(e) => klang.regle(spur, Number(e.currentTarget.value))}
          />
        </div>
      {/each}
      <p class="faint">{t('klang.geraet')}</p>
    </div>
  {/if}
</div>

<style>
  .atmosphaere {
    position: relative;
  }
  .tasse {
    color: var(--ink);
  }
  .tasse.aus {
    color: var(--ink-faint);
  }
  .tasse.aus::after {
    content: '';
    position: absolute;
    left: 11px;
    right: 11px;
    top: 50%;
    height: 2px;
    border-radius: 2px;
    background: currentColor;
    transform: rotate(-38deg);
  }
  .tasse.ausgegraut {
    opacity: 0.42;
    cursor: not-allowed;
  }
  .fenster {
    position: absolute;
    right: 0;
    top: calc(100% + 8px);
    z-index: 50;
    width: min(82vw, 290px);
    display: grid;
    gap: 0.8rem;
    padding: 0.9rem 1rem;
    box-shadow: var(--shadow-lg);
  }
  .kopf {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .schalter {
    display: inline-flex;
    align-items: center;
    gap: 0.5rem;
    min-height: 40px;
    padding: 0 0.3rem;
    border: 0;
    background: none;
    color: var(--ink-soft);
    font-weight: 700;
  }
  .spur-knopf {
    position: relative;
    width: 44px;
    height: 26px;
    border-radius: 999px;
    background: var(--line-strong);
    transition: background-color 0.16s;
  }
  .spur-knopf::after {
    content: '';
    position: absolute;
    top: 3px;
    left: 3px;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: #fffaf1;
    box-shadow: var(--shadow-sm);
    transition: transform 0.16s;
  }
  .schalter[aria-checked='true'] .spur-knopf {
    background: var(--accent);
  }
  .schalter[aria-checked='true'] .spur-knopf::after {
    transform: translateX(18px);
  }
  .spur {
    display: grid;
    gap: 0.1rem;
    font-size: 0.88rem;
    font-weight: 600;
    color: var(--ink-soft);
  }
  .spur.gesperrt {
    opacity: 0.6;
  }
  .spur-kopf {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.5rem;
  }
  .schalter.klein {
    min-height: 32px;
  }
  .schalter.klein .spur-knopf {
    width: 36px;
    height: 22px;
  }
  .schalter.klein .spur-knopf::after {
    width: 16px;
    height: 16px;
  }
  .schalter.klein[aria-checked='true'] .spur-knopf::after {
    transform: translateX(14px);
  }
  .schalter:disabled {
    opacity: 0.5;
  }
  input[type='range'] {
    width: 100%;
    accent-color: var(--accent);
    min-height: 32px;
  }
</style>
