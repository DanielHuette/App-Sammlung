<script lang="ts">
  interface Props {
    quelle: string;
    bildBreite: number;
    bildHoehe: number;
    x: number;
    y: number;
    w: number;
    h: number;
  }
  let props: Props = $props();

  const anteil = (wert: number, ganz: number) => `${((wert / ganz) * 100).toFixed(4)}%`;
  const lage = $derived(
    `left:${anteil(props.x, props.bildBreite)};top:${anteil(props.y, props.bildHoehe)};width:${anteil(props.w, props.bildBreite)};height:${anteil(props.h, props.bildHoehe)}`,
  );
</script>

<div class="kaminfeuer" style={lage} aria-hidden="true">
  {#each [1, 2, 3] as zunge (zunge)}
    <img class="zunge z{zunge}" src={props.quelle} alt="" decoding="async" draggable="false" />
  {/each}
</div>

<style>
  .kaminfeuer {
    position: absolute;
    pointer-events: none;
  }
  .zunge {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    mix-blend-mode: screen;
    transform-origin: 50% 100%;
    will-change: transform, opacity;
    animation-timing-function: ease-in-out;
    animation-iteration-count: infinite;
    animation-direction: alternate;
  }
  .z1 {
    animation-name: zucken;
    animation-duration: 0.7s;
    animation-delay: -0.13s;
  }
  .z2 {
    animation-name: wiegen;
    animation-duration: 1.1s;
    animation-delay: -0.41s;
  }
  .z3 {
    animation-name: flackern;
    animation-duration: 1.6s;
    animation-delay: -0.87s;
  }
  @keyframes zucken {
    0% { opacity: 0.35; transform: translateX(-1%) scaleY(0.96); }
    45% { opacity: 0.6; transform: translateX(1.5%) scaleY(1.05); }
    100% { opacity: 0.3; transform: translateX(-0.5%) scaleY(0.98); }
  }
  @keyframes wiegen {
    0% { opacity: 0.25; transform: translateX(2%) scaleY(1.02); }
    40% { opacity: 0.65; transform: translateX(-3%) scaleY(1.08); }
    100% { opacity: 0.3; transform: translateX(1%) scaleY(0.94); }
  }
  @keyframes flackern {
    0% { opacity: 0.2; transform: translateX(-3%) scaleY(0.94); }
    60% { opacity: 0.5; transform: translateX(3%) scaleY(1.06); }
    100% { opacity: 0.6; transform: translateX(0) scaleY(1); }
  }
  @media (prefers-reduced-motion: reduce) {
    .kaminfeuer { display: none; }
  }
</style>
