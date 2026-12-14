<script lang="ts">
  import { sprache } from '../../lib/i18n.svelte';
  interface Props {
    name: string;
    size?: number;
  }
  let { name, size = 28 }: Props = $props();
  const TINTS = [
    ['#f3dcc0', '#7a4a1f'], ['#efe1b8', '#6d5418'], ['#f2d3c7', '#8a3f25'],
    ['#e2e5c4', '#4f5b1f'], ['#ecd9cf', '#704333'], ['#f5e2c8', '#865a22'],
  ] as const;
  const initials = $derived(
    name.split(/\s+/).filter(Boolean).slice(0, 2).map((part) => part[0]?.toLocaleUpperCase(sprache.locale)).join('') || '?',
  );
  const tint = $derived(TINTS[[...name].reduce((sum, char) => sum + char.charCodeAt(0), 0) % TINTS.length]!);
</script>

<span
  class="avatar"
  style="width:{size}px;height:{size}px;font-size:{size * 0.4}px;background:{tint[0]};color:{tint[1]}"
  aria-hidden="true">{initials}</span>

<style>
  .avatar {
    display: inline-grid;
    place-items: center;
    flex: none;
    border-radius: 999px;
    font-weight: 700;
    letter-spacing: 0.02em;
    border: 1px solid rgb(255 255 255 / 0.7);
  }
</style>
