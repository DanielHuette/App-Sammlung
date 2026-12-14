<script lang="ts">
  import { onMount, tick } from 'svelte';
  import { computeStageLayout, LENS, type StageLayout } from '../../lib/stage/layout';
  import { chooseStageMode, readDeviceHints, type StageMode } from '../../lib/stage/mode';
  import type { HologramRenderer } from '../../lib/stage/holo';

  interface Props {
    focusY?: number;
  }
  let { focusY = 0.4 }: Props = $props();

  let container: HTMLDivElement;
  let solidCanvas = $state<HTMLCanvasElement>();
  let glowCanvas = $state<HTMLCanvasElement>();
  let size = $state({ width: 0, height: 0 });
  let mode = $state<StageMode>('still');
  let liveReady = $state(false);
  let region = $state<{ x: number; y: number; width: number; height: number } | null>(null);
  let renderer: HologramRenderer | null = null;
  const BASE = import.meta.env.BASE_URL;

  const layout: StageLayout = $derived(computeStageLayout(size.width, size.height, focusY));
  const plateStyle = $derived(
    `left:${layout.offsetX}px;top:${layout.offsetY}px;width:${layout.width}px;height:${layout.height}px`,
  );
  const canvasStyle = $derived(
    region
      ? `left:${layout.offsetX + region.x * layout.scale}px;top:${layout.offsetY + region.y * layout.scale}px;` +
          `width:${region.width * layout.scale}px;height:${region.height * layout.scale}px;` +
          `--glow-blur:${Math.max(0.5, 5 * layout.scale)}px`
      : 'display:none',
  );

  async function startLive(): Promise<void> {
    if (!solidCanvas || !glowCanvas) return;
    try {
      const holo = await import('../../lib/stage/holo');
      renderer = new holo.HologramRenderer({ solid: solidCanvas, glow: glowCanvas }, {
        onTooSlow: () => {
          renderer?.dispose();
          renderer = null;
          liveReady = false;
          mode = 'video';
        },
      });
      region = {
        x: holo.RENDER_REGION.x + (LENS.x - renderer.lensInFrame.x),
        y: holo.RENDER_REGION.y + (LENS.y - renderer.lensInFrame.y),
        width: holo.RENDER_REGION.width,
        height: holo.RENDER_REGION.height,
      };
      resizeRenderer();
      renderer.start();
      liveReady = true;
    } catch (error) {
      console.warn('3D-Darstellung nicht möglich, zeige Video', error);
      mode = 'video';
    }
  }

  function resizeRenderer(): void {
    if (!renderer || !region || layout.scale === 0) return;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
    renderer.setPixelSize(Math.round(region.width * layout.scale * ratio), Math.round(region.height * layout.scale * ratio));
  }

  $effect(() => {
    void layout;
    resizeRenderer();
  });

  onMount(() => {
    const observer = new ResizeObserver(([entry]) => {
      if (entry) size = { width: entry.contentRect.width, height: entry.contentRect.height };
    });
    observer.observe(container);
    mode = chooseStageMode(readDeviceHints());
    if (mode === 'webgl') void tick().then(startLive);
    const onVisibility = () => (document.visibilityState === 'visible' ? renderer?.start() : renderer?.stop());
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', onVisibility);
      renderer?.dispose();
      renderer = null;
    };
  });
</script>

<div class="stage" bind:this={container} aria-hidden="true">
  {#if mode === 'webgl'}
    <img class="plate" src={`${BASE}buehne/grundbild.webp`} alt="" style={plateStyle} />
    {#if !liveReady}
      <img class="plate" src={`${BASE}buehne/standbild.webp`} alt="" style={plateStyle} />
    {/if}
    <canvas class="layer solid" bind:this={solidCanvas} style={canvasStyle}></canvas>
    <canvas class="layer glow" bind:this={glowCanvas} style={canvasStyle}></canvas>
  {:else if mode === 'video'}
    <video
      class="plate"
      src={`${BASE}buehne/drehung.mp4`}
      poster={`${BASE}buehne/standbild.webp`}
      style={plateStyle}
      autoplay
      muted
      loop
      playsinline
      preload="auto"
    ></video>
  {:else}
    <img class="plate" src={`${BASE}buehne/standbild.webp`} alt="" style={plateStyle} />
  {/if}
</div>

<style>
  .stage {
    position: absolute;
    inset: 0;
    overflow: hidden;
    background: #6b4a2c;
  }
  .plate,
  .layer {
    position: absolute;
    display: block;
    max-width: none;
    object-fit: fill;
  }
  .glow {
    mix-blend-mode: screen;
    mix-blend-mode: plus-lighter;
    filter: blur(var(--glow-blur, 1px));
    pointer-events: none;
  }
</style>
