<script lang="ts">
  import Kaminfeuer from './Kaminfeuer.svelte';

  const BASE = import.meta.env.BASE_URL;
  const bild = { breite: 1896, hoehe: 1272 };
  const flamme = { x: 725, y: 560, w: 100, h: 130 };
  const masse = `--bild-breite:${bild.breite};--bild-hoehe:${bild.hoehe}`;
  const schein = `--schein-x:${(((flamme.x + flamme.w / 2) / bild.breite) * 100).toFixed(2)}%;--schein-y:${(((flamme.y + flamme.h / 2) / bild.hoehe) * 100).toFixed(2)}%`;
</script>

<div class="hintergrund" aria-hidden="true">
  <div class="rahmen" style={masse}>
    <img class="szene" src="{BASE}buehne/grundbild.webp" alt="" decoding="async" draggable="false" />
    <Kaminfeuer quelle={`${BASE}buehne/flamme.webp`} bildBreite={bild.breite} bildHoehe={bild.hoehe} {...flamme} />
  </div>
  <div class="abdunklung"></div>
  <div class="rahmen" style="{masse};{schein}">
    <div class="glut g1"></div>
    <div class="glut g2"></div>
  </div>
</div>

<style>
  .hintergrund {
    position: fixed;
    inset: 0;
    z-index: -2;
    overflow: hidden;
    pointer-events: none;
    background: #1b110a;
    contain: strict;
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
  .abdunklung {
    position: absolute;
    inset: 0;
    background:
      linear-gradient(180deg, rgb(24 14 7 / 0.84) 0%, rgb(30 18 9 / 0.76) 36%, rgb(30 18 9 / 0.76) 64%, rgb(20 12 6 / 0.86) 100%);
  }
  .glut {
    position: absolute;
    inset: 0;
    background: radial-gradient(34% 40% at var(--schein-x) var(--schein-y), rgb(255 140 48 / 0.26) 0%, rgb(255 140 48 / 0.1) 45%, rgb(255 140 48 / 0) 100%);
    will-change: opacity;
  }
  .g1 {
    opacity: 0.6;
    animation: glut 2.3s ease-in-out infinite alternate;
  }
  .g2 {
    opacity: 0.4;
    animation: glut-nach 3.7s ease-in-out -1.2s infinite alternate;
  }
  @keyframes glut {
    0% { opacity: 0.35; }
    40% { opacity: 0.8; }
    100% { opacity: 0.5; }
  }
  @keyframes glut-nach {
    0% { opacity: 0.25; }
    65% { opacity: 0.7; }
    100% { opacity: 0.4; }
  }
  @media (prefers-reduced-motion: reduce) {
    .glut { animation: none; }
  }
</style>
