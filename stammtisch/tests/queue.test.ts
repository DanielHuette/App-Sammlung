import { describe, expect, it } from 'vitest';
import {
  OfflineQueue, emptyQueueState, retryDelay, type QueueState, type QueuedOp, type SendOutcome,
} from '../src/lib/queue';

function op(id: string, overrides: Partial<QueuedOp> = {}): QueuedOp {
  return {
    id, rpc: 'update_idea', args: { p_id: 'idea-1', p_title: id, p_body: '', p_expected_version: 1 },
    createdAt: '2026-10-01T10:00:00Z', attempts: 0, summary: `Karte ${id}`, ...overrides,
  };
}

function setup(outcomes: SendOutcome[], stored?: QueueState) {
  let saved: QueueState | undefined = stored;
  const sent: string[] = [];
  const sentArgs: Record<string, unknown>[] = [];
  const delivered: unknown[] = [];
  const scheduled: { callback: () => void; delayMs: number }[] = [];
  const queue = new OfflineQueue(
    { load: async () => saved, save: async (state) => { saved = structuredClone(state); } },
    {
      send: async (item) => {
        sent.push(item.id);
        sentArgs.push(item.args);
        return outcomes.shift() ?? { kind: 'done' };
      },
      onChange: () => undefined,
      onSent: (_item, row) => delivered.push(row),
      schedule: (callback, delayMs) => scheduled.push({ callback, delayMs }),
    },
  );
  return { queue, sent, sentArgs, delivered, scheduled, saved: () => saved };
}

describe('Offline-Warteschlange', () => {
  it('speichert jede Eingabe, bevor sie gesendet wird', async () => {
    const { queue, saved } = setup([{ kind: 'retry', message: 'offline' }]);
    await queue.init();
    await queue.enqueue(op('a'));
    expect(saved()?.pending.map((item) => item.id)).toEqual(['a']);
    expect(saved()?.pending[0]?.attempts).toBe(1);
  });

  it('sendet nach Netzausfall später in derselben Reihenfolge', async () => {
    const { queue, sent, scheduled } = setup([
      { kind: 'retry', message: 'offline' },
      { kind: 'retry', message: 'offline' },
    ]);
    await queue.init();
    await queue.enqueue(op('a'));
    await queue.enqueue(op('b'));
    expect(sent).toEqual(['a', 'a']);
    expect(scheduled).toHaveLength(1);
    scheduled[0]!.callback();
    await queue.flush();
    expect(sent).toEqual(['a', 'a', 'a', 'b']);
    expect(queue.snapshot.pending).toEqual([]);
  });

  it('übernimmt gespeicherte Eingaben nach einem Neustart', async () => {
    const { queue, sent } = setup([], { ...emptyQueueState(), pending: [op('alt')] });
    await queue.init();
    await queue.flush();
    expect(sent).toEqual(['alt']);
  });

  it('meldet Konflikte, statt zu überschreiben, und sendet danach weiter', async () => {
    const { queue, sent } = setup([{ kind: 'conflict', current: { version: 4, title: 'fremd' } }]);
    await queue.init();
    await queue.enqueue(op('a'));
    await queue.enqueue(op('b'));
    expect(sent).toEqual(['a', 'b']);
    expect(queue.snapshot.conflicts.map((entry) => entry.op.id)).toEqual(['a']);
  });

  it('„meine Fassung behalten“ sendet erneut mit der aktuellen Version', async () => {
    const { queue, sent, sentArgs } = setup([{ kind: 'conflict', current: { version: 4 } }, { kind: 'done', row: { version: 5 } }]);
    await queue.init();
    await queue.enqueue(op('a'));
    await queue.resolveConflict('a', 'mine');
    expect(sent).toEqual(['a', 'a']);
    expect(sentArgs.map((args) => args['p_expected_version'])).toEqual([1, 4]);
    expect(queue.snapshot.conflicts).toEqual([]);
  });

  it('„aktuelle Fassung behalten“ verwirft nur den Konflikt', async () => {
    const { queue, sent } = setup([{ kind: 'conflict', current: { version: 2 } }]);
    await queue.init();
    await queue.enqueue(op('a'));
    await queue.resolveConflict('a', 'theirs');
    expect(sent).toEqual(['a']);
    expect(queue.snapshot.conflicts).toEqual([]);
  });

  it('bewahrt abgelehnte Eingaben mit Begründung auf', async () => {
    const { queue } = setup([{ kind: 'rejected', message: 'Fremde Karten können nicht bearbeitet werden.' }]);
    await queue.init();
    await queue.enqueue(op('a'));
    expect(queue.snapshot.failed).toEqual([{ op: expect.objectContaining({ id: 'a' }), message: 'Fremde Karten können nicht bearbeitet werden.' }]);
    await queue.dismissFailed('a');
    expect(queue.snapshot.failed).toEqual([]);
  });

  it('reicht die Antwort des Servers weiter', async () => {
    const { queue, delivered } = setup([{ kind: 'done', row: { id: 'idea-1', version: 2 } }]);
    await queue.init();
    await queue.enqueue(op('a'));
    expect(delivered).toEqual([{ id: 'idea-1', version: 2 }]);
  });

  it('wartet mit wachsendem Abstand, höchstens 30 Sekunden', () => {
    expect([1, 2, 3, 4, 10].map(retryDelay)).toEqual([1000, 2000, 4000, 8000, 30000]);
  });
});
