export type RpcName =
  | 'create_idea'
  | 'update_idea'
  | 'move_idea'
  | 'create_link'
  | 'rename_link'
  | 'set_reaction'
  | 'change_meeting'
  | 'add_contribution'
  | 'update_contribution'
  | 'set_contribution_status'
  | 'delete_item'
  | 'restore_item'
  | 'send_message'
  | 'edit_message'
  | 'set_message_reaction'
  | 'add_slot';

export interface QueuedOp {
  id: string;
  rpc: RpcName;
  args: Record<string, unknown>;
  createdAt: string;
  attempts: number;
  summary: string;
}

export interface Conflict {
  op: QueuedOp;
  current: Record<string, unknown>;
}

export interface FailedOp {
  op: QueuedOp;
  message: string;
}

export interface QueueState {
  pending: QueuedOp[];
  conflicts: Conflict[];
  failed: FailedOp[];
}

export type SendOutcome =
  | { kind: 'done'; row?: unknown }
  | { kind: 'retry'; message: string }
  | { kind: 'conflict'; current: Record<string, unknown> }
  | { kind: 'rejected'; message: string };

export interface QueueStorage {
  load(): Promise<QueueState | undefined>;
  save(state: QueueState): Promise<void>;
}

export interface QueueHooks {
  send(op: QueuedOp): Promise<SendOutcome>;
  onChange(state: QueueState): void;
  onSent(op: QueuedOp, row: unknown): void;
  schedule(callback: () => void, delayMs: number): void;
}

export const MAX_RETRY_DELAY_MS = 30_000;

export function retryDelay(attempts: number): number {
  return Math.min(MAX_RETRY_DELAY_MS, 1000 * 2 ** Math.max(0, attempts - 1));
}

const VERSIONED_RPCS: Partial<Record<RpcName, string>> = {
  update_idea: 'p_expected_version',
  update_contribution: 'p_expected_version',
  change_meeting: 'p_expected_version',
  edit_message: 'p_expected_version',
};

export function emptyQueueState(): QueueState {
  return { pending: [], conflicts: [], failed: [] };
}

export class OfflineQueue {
  private state: QueueState = emptyQueueState();
  private flushing: Promise<void> | null = null;
  private retryScheduled = false;

  constructor(
    private readonly storage: QueueStorage,
    private readonly hooks: QueueHooks,
  ) {}

  get snapshot(): QueueState {
    return this.state;
  }

  async init(): Promise<void> {
    const stored = await this.storage.load();
    if (stored) this.state = stored;
    this.hooks.onChange(this.state);
  }

  async enqueue(op: QueuedOp): Promise<void> {
    await this.update({ ...this.state, pending: [...this.state.pending, op] });
    await this.flush();
  }

  flush(): Promise<void> {
    if (!this.flushing) {
      this.flushing = this.drain().finally(() => {
        this.flushing = null;
      });
    }
    return this.flushing;
  }

  async resolveConflict(opId: string, choice: 'mine' | 'theirs'): Promise<void> {
    const conflict = this.state.conflicts.find((entry) => entry.op.id === opId);
    if (!conflict) return;
    const conflicts = this.state.conflicts.filter((entry) => entry.op.id !== opId);
    if (choice === 'theirs') {
      await this.update({ ...this.state, conflicts });
      return;
    }
    const versionArg = VERSIONED_RPCS[conflict.op.rpc];
    const currentVersion = conflict.current['version'];
    const args =
      versionArg && typeof currentVersion === 'number'
        ? { ...conflict.op.args, [versionArg]: currentVersion }
        : conflict.op.args;
    const retried: QueuedOp = { ...conflict.op, args, attempts: 0 };
    await this.update({ ...this.state, conflicts, pending: [...this.state.pending, retried] });
    await this.flush();
  }

  async dismissFailed(opId: string): Promise<void> {
    await this.update({ ...this.state, failed: this.state.failed.filter((entry) => entry.op.id !== opId) });
  }

  private async drain(): Promise<void> {
    while (this.state.pending.length > 0) {
      const op = this.state.pending[0]!;
      const outcome = await this.hooks.send(op);
      if (outcome.kind === 'retry') {
        const attempts = op.attempts + 1;
        await this.update({ ...this.state, pending: [{ ...op, attempts }, ...this.state.pending.slice(1)] });
        this.scheduleRetry(retryDelay(attempts));
        return;
      }
      const rest = this.state.pending.slice(1);
      if (outcome.kind === 'done') {
        await this.update({ ...this.state, pending: rest });
        this.hooks.onSent(op, outcome.row);
      } else if (outcome.kind === 'conflict') {
        await this.update({ ...this.state, pending: rest, conflicts: [...this.state.conflicts, { op, current: outcome.current }] });
      } else {
        await this.update({ ...this.state, pending: rest, failed: [...this.state.failed, { op, message: outcome.message }] });
      }
    }
  }

  private scheduleRetry(delayMs: number): void {
    if (this.retryScheduled) return;
    this.retryScheduled = true;
    this.hooks.schedule(() => {
      this.retryScheduled = false;
      void this.flush();
    }, delayMs);
  }

  private async update(next: QueueState): Promise<void> {
    this.state = next;
    await this.storage.save(next);
    this.hooks.onChange(next);
  }
}
