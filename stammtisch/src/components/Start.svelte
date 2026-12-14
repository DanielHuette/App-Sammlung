<script lang="ts">
  import { Download, Share, SquarePlus } from '@lucide/svelte';
  import { hinweis } from '../lib/aktionen/hinweis';
  import { t } from '../lib/i18n.svelte';
  import { installation } from '../lib/installation.svelte';
  import { klang } from '../lib/klang.svelte';
  import Kaminfeuer from './shared/Kaminfeuer.svelte';
  import Sheet from './shared/Sheet.svelte';
  import SprachWahl from './shared/SprachWahl.svelte';

  interface Props {
    onweiter: () => void;
  }
  let { onweiter }: Props = $props();
  let iphoneHilfe = $state(false);
  const BASE = import.meta.env.BASE_URL;

  $effect(() => klang.vorbereiten());

  function weiter(): void {
    klang.starten();
    onweiter();
  }

  const hoch = $state({ ja: false });
  $effect(() => {
    const mq = window.matchMedia('(orientation: portrait)');
    const setzen = () => (hoch.ja = mq.matches);
    setzen();
    mq.addEventListener('change', setzen);
    return () => mq.removeEventListener('change', setzen);
  });
  const standbild = $derived(`${BASE}buehne/${hoch.ja ? 'standbild-hoch' : 'standbild'}.webp`);
  const schleife = $derived(`${BASE}buehne/${hoch.ja ? 'drehung-hoch' : 'drehung'}.mp4`);
  const bild = $derived(
    hoch.ja
      ? { breite: 1080, hoehe: 1934, flamme: `${BASE}buehne/flamme-hoch.webp`, x: 395, y: 965, w: 85, h: 100 }
      : { breite: 1896, hoehe: 1272, flamme: `${BASE}buehne/flamme.webp`, x: 725, y: 560, w: 100, h: 130 },
  );
  const ruhig = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
</script>

<main class="start">
  <div class="buehne">
    <div class="rahmen" style={`--bild-breite:${bild.breite};--bild-hoehe:${bild.hoehe}`}>
      {#if ruhig}
        <img class="szene" src={standbild} alt="" fetchpriority="high" decoding="async" draggable="false" />
      {:else}
        {#key schleife}
          <video class="szene" src={schleife} poster={standbild} autoplay muted loop playsinline disablepictureinpicture aria-hidden="true"></video>
        {/key}
        <Kaminfeuer quelle={bild.flamme} bildBreite={bild.breite} bildHoehe={bild.hoehe} x={bild.x} y={bild.y} w={bild.w} h={bild.h} />
      {/if}
    </div>
  </div>
  <div class="verlauf" aria-hidden="true"></div>
  <div class="oben"><SprachWahl kompakt /></div>
  <section class="unten">
    <h1>{t('app.titel')}</h1>
    <p class="untertitel">{t('start.untertitel')}</p>
    <div class="knoepfe">
      <button class="btn btn-primary btn-block weiter" type="button" use:hinweis={t('start.weiter.hinweis')} onclick={weiter}>{t('allg.weiter')}</button>
      {#if installation.weg === 'android'}
        <button class="btn btn-block installieren" type="button" use:hinweis={t('start.installieren.hinweis')} onclick={() => installation.installieren()}>
          <Download size={18} /> {t('start.installieren')}
        </button>
      {:else if installation.weg === 'iphone'}
        <button class="btn btn-block installieren" type="button" use:hinweis={t('start.iphone.hinweis')} onclick={() => (iphoneHilfe = true)}>
          <SquarePlus size={18} /> {t('start.iphone')}
        </button>
      {/if}
    </div>
    <div class="marke">
      <span>{t('start.poweredBy')}</span>
      <img src="{BASE}logos/repocity-blau.webp" alt="RepoCity – AI for everyone" width="640" height="400" decoding="async" draggable="false" />
    </div>
  </section>
</main>

{#if iphoneHilfe}
  <Sheet title={t('start.iphone.titel')} onclose={() => (iphoneHilfe = false)}>
    <ol class="schritte">
      <li>
        <span class="nummer">1</span>
        <span>{t('push.schritt1.vor')} <Share size={17} aria-label={t('push.teilen')} /> {@html t('push.schritt1.nach')}</span>
      </li>
      <li>
        <span class="nummer">2</span>
        <span>{@html t('push.schritt2')} <SquarePlus size={17} aria-hidden="true" /></span>
      </li>
    </ol>
    <p class="faint">{t('start.iphone.danach')}</p>
  </Sheet>
{/if}

<style>
  .start {
    position: fixed;
    inset: 0;
    overflow: hidden;
    background: #0d0806;
    color: #fff6e8;
  }
  .buehne {
    position: absolute;
    inset: 0;
    overflow: hidden;
    container-type: size;
  }
  .rahmen {
    position: absolute;
    left: 50%;
    top: 50%;
    width: max(100vw, 100vh * var(--bild-breite) / var(--bild-hoehe));
    height: max(100vh, 100vw * var(--bild-hoehe) / var(--bild-breite));
    width: max(100cqw, 100cqh * var(--bild-breite) / var(--bild-hoehe));
    height: max(100cqh, 100cqw * var(--bild-hoehe) / var(--bild-breite));
    transform: translate(-50%, -50%);
  }
  .szene {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
  .verlauf {
    position: absolute;
    inset: auto 0 0 0;
    height: 62%;
    background: linear-gradient(
      180deg,
      rgb(13 8 6 / 0) 0%,
      rgb(13 8 6 / 0.55) 32%,
      rgb(13 8 6 / 0.86) 62%,
      rgb(13 8 6 / 0.94) 100%
    );
    pointer-events: none;
  }
  .oben {
    position: absolute;
    top: calc(var(--safe-top) + 12px);
    right: max(12px, env(safe-area-inset-right));
  }
  .unten {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    gap: 0.6rem;
    max-width: 520px;
    margin: 0 auto;
    padding: 0 1.25rem calc(1.5rem + var(--safe-bottom));
    animation: auftauchen 700ms 120ms cubic-bezier(0.2, 0.7, 0.3, 1) both;
  }
  h1 {
    color: #fff6e8;
    font-size: clamp(2rem, 9vw, 2.75rem);
    line-height: 1.05;
    text-shadow: 0 2px 18px rgb(0 0 0 / 0.45);
  }
  .untertitel {
    color: #f3e4cc;
    font-size: 1.05rem;
    line-height: 1.4;
    max-width: 30ch;
  }
  .knoepfe { display: grid; gap: 0.6rem; margin-top: 0.75rem; }
  .weiter { min-height: 52px; font-size: 1.05rem; }
  .installieren { min-height: 48px; }
  .marke {
    display: flex;
    align-items: flex-end;
    justify-self: end;
    gap: 0.45rem;
    margin-top: 0.1rem;
  }
  .marke span {
    color: #f3e4cc;
    font-size: 11px;
    line-height: 1;
    opacity: 0.7;
  }
  .marke img {
    display: block;
    width: auto;
    height: 44px;
    border-radius: 6px;
    opacity: 0.9;
  }
  .schritte { list-style: none; margin: 0; padding: 0; display: grid; gap: 0.9rem; }
  .schritte li { display: flex; gap: 0.75rem; align-items: flex-start; line-height: 1.45; }
  .schritte :global(svg) { vertical-align: -3px; color: var(--accent-strong); }
  .nummer {
    flex: none;
    display: inline-grid;
    place-items: center;
    width: 28px;
    height: 28px;
    border-radius: 999px;
    background: var(--accent-tint);
    color: var(--accent-strong);
    font-weight: 800;
    font-size: 0.9rem;
  }
  @media (orientation: portrait) {
    .buehne {
      inset: -23.9% 0 auto 0;
      height: 112%;
    }
  }
  @keyframes auftauchen {
    from { opacity: 0; transform: translateY(16px); }
    to { opacity: 1; transform: none; }
  }
  @media (prefers-reduced-motion: reduce) {
    .unten { animation: none; }
  }
  @media (min-width: 900px) {
    .unten { padding-bottom: calc(3rem + var(--safe-bottom)); }
  }
</style>
