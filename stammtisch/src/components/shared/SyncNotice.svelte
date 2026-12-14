<script lang="ts">
  import { TriangleAlert } from '@lucide/svelte';
  import { hinweis } from '../../lib/aktionen/hinweis';
  import { sprache, t, tn } from '../../lib/i18n.svelte';
  import { store } from '../../lib/store.svelte';
  import Sheet from './Sheet.svelte';

  let open = $state(false);
  const conflicts = $derived(store.queueState.conflicts);
  const failed = $derived(store.queueState.failed);
  const total = $derived(conflicts.length + failed.length);

  function text(value: unknown): string {
    return typeof value === 'string' ? value : value == null ? '' : JSON.stringify(value);
  }

  function describe(args: Record<string, unknown>): string {
    const parts = [args['p_title'], args['p_body'], args['p_location'], args['p_reason'], args['p_label']]
      .map(text)
      .filter(Boolean);
    if (args['p_starts_at']) parts.push(new Date(String(args['p_starts_at'])).toLocaleString(sprache.locale));
    return parts.join(' · ');
  }

  function describeCurrent(row: Record<string, unknown>): string {
    const parts = [row['title'], row['body'], row['location']].map(text).filter(Boolean);
    if (row['starts_at']) parts.push(new Date(String(row['starts_at'])).toLocaleString(sprache.locale));
    return parts.join(' · ');
  }
</script>

{#if total > 0}
  <button class="notice" type="button" use:hinweis={t('sync.hinweis')} onclick={() => (open = true)}>
    <TriangleAlert size={18} />
    {#if conflicts.length > 0}
      {tn('sync.konflikte', conflicts.length)}
    {:else}
      {tn('sync.abgelehnt', failed.length)}
    {/if}
  </button>
{/if}

{#if open}
  <Sheet title={t('sync.titel')} onclose={() => (open = false)}>
    {#each conflicts as conflict (conflict.op.id)}
      <article class="card item">
        <h3>{conflict.op.summary}</h3>
        <p class="faint">{t('sync.inzwischen')}</p>
        <div class="compare">
          <div><span class="chip">{t('sync.deine')}</span><p>{describe(conflict.op.args)}</p></div>
          <div><span class="chip">{t('sync.aktuell')}</span><p>{describeCurrent(conflict.current)}</p></div>
        </div>
        <div class="actions">
          <button class="btn btn-small" type="button" use:hinweis={t('sync.aktuelle.hinweis')} onclick={() => store.resolveConflict(conflict.op.id, 'theirs')}>{t('sync.aktuelleBehalten')}</button>
          <button class="btn btn-primary btn-small" type="button" use:hinweis={t('sync.meine.hinweis')} onclick={() => store.resolveConflict(conflict.op.id, 'mine')}>{t('sync.meineSpeichern')}</button>
        </div>
      </article>
    {/each}
    {#each failed as entry (entry.op.id)}
      <article class="card item">
        <h3>{entry.op.summary}</h3>
        <p class="error-text">{entry.message}</p>
        <p class="kept">{describe(entry.op.args)}</p>
        <div class="actions">
          <button class="btn btn-small" type="button" use:hinweis={t('sync.kopieren.hinweis')} onclick={() => navigator.clipboard?.writeText(describe(entry.op.args))}>{t('sync.kopieren')}</button>
          <button class="btn btn-small" type="button" use:hinweis={t('sync.ausblenden.hinweis')} onclick={() => store.dismissFailed(entry.op.id)}>{t('sync.ausblenden')}</button>
        </div>
      </article>
    {/each}
    {#if total === 0}
      <p class="muted">{t('sync.alles')}</p>
    {/if}
  </Sheet>
{/if}

<style>
  .notice {
    display: flex;
    align-items: center;
    gap: 0.5rem;
    width: 100%;
    padding: 0.7rem 1rem;
    border: 1px solid color-mix(in oklab, var(--brick) 30%, var(--card));
    border-radius: var(--radius);
    background: var(--brick-tint);
    color: var(--brick);
    font-weight: 600;
    text-align: left;
  }
  .item { padding: 1rem; display: grid; gap: 0.6rem; margin-bottom: 0.75rem; }
  .compare { display: grid; gap: 0.6rem; }
  .compare p, .kept { white-space: pre-wrap; overflow-wrap: anywhere; margin-top: 0.3rem; }
  .actions { display: flex; gap: 0.5rem; justify-content: flex-end; flex-wrap: wrap; }
</style>
