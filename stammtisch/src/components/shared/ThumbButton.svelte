<script lang="ts">
  import { ThumbsUp } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { t } from '../../lib/i18n.svelte';
  import { hasThumb, thumbsCount, type Target } from '../../lib/selectors';
  import { store } from '../../lib/store.svelte';

  interface Props {
    target: Target;
    compact?: boolean;
  }
  let { target, compact = false }: Props = $props();
  const count = $derived(thumbsCount(store.view.data.reactions, target));
  const mine = $derived(hasThumb(store.view.data.reactions, store.session?.memberId ?? null, target));

  function toggle(event: MouseEvent): void {
    event.stopPropagation();
    store.setReaction(target, !mine);
  }
</script>

<button
  type="button"
  class="thumb"
  class:mine
  class:compact
  use:hinweis={t('daumen.hinweis')}
  aria-pressed={mine}
  aria-label={mine ? t('daumen.zurueck', { n: count }) : t('daumen.hoch', { n: count })}
  onclick={toggle}
>
  <ThumbsUp size={compact ? 16 : 18} />
  <span>{count}</span>
</button>

<style>
  .thumb {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    min-height: 40px;
    padding: 0.3rem 0.8rem;
    border-radius: 999px;
    border: 1px solid var(--line-strong);
    background: var(--card-raised);
    color: var(--ink-soft);
    font-weight: 700;
    font-size: 0.9rem;
    transition: background-color 150ms ease, color 150ms ease, transform 120ms ease;
  }
  .thumb:active { transform: scale(0.94); }
  .thumb.compact { min-height: 32px; padding: 0.2rem 0.6rem; font-size: 0.82rem; }
  .thumb.mine {
    background: var(--gold-soft);
    border-color: var(--gold);
    color: #6b4a12;
  }
</style>
