// Staff recovery tasks: pure helpers. Tasks are created by the service as claims progress
// (review-claim when answers pass, prepare-handoff after approval) and carry NO private data.
import { fail, ok } from './schema';
import type { Result } from './schema';

export type TaskKind = 'review-claim' | 'prepare-handoff' | 'search-for-item' | 'notify-reporter';
export type TaskStatus = 'open' | 'assigned' | 'in-progress' | 'done' | 'cancelled';

export type RecoveryTask = {
  id: string;
  kind: TaskKind;
  /** Set for claim tasks. */
  claimId?: string;
  /** Set when a specific found item is involved. */
  itemId?: string;
  /** Set for search / notify tasks. */
  reportId?: string;
  /** Where staff should go (the item's checkpoint, or the first place to search). Use findRoute to guide them. */
  checkpointId: string;
  notes?: string;
  title: string;
  status: TaskStatus;
  assigneeId?: string;
  createdAt: string;
  updatedAt: string;
};

const NEXT: Record<TaskStatus, TaskStatus[]> = {
  open: ['assigned', 'cancelled'],
  assigned: ['assigned', 'in-progress', 'done', 'cancelled'], // 'assigned' again = reassign
  'in-progress': ['done', 'cancelled'],
  done: [],
  cancelled: [],
};

export function canMoveTask(from: TaskStatus, to: TaskStatus): boolean {
  return NEXT[from].includes(to);
}

export function moveTask(task: RecoveryTask, to: TaskStatus, now: string, assigneeId?: string): Result<RecoveryTask> {
  if (!canMoveTask(task.status, to)) return fail('invalid-transition', `A ${task.status} task cannot become ${to}.`);
  if (to === 'assigned' && !assigneeId?.trim()) return fail('assignee-required', 'Choose a staff member to assign.', 'assigneeId');
  const next: RecoveryTask = { ...task, status: to, updatedAt: now };
  if (to === 'assigned') next.assigneeId = assigneeId!;
  return ok(next);
}

/** Least-loaded staff member (open + assigned + in-progress tasks); ties go to the lowest id. */
export function suggestAssignee(tasks: RecoveryTask[], staffIds: string[]): string | undefined {
  const load = (id: string) => tasks.filter(t => t.assigneeId === id && (t.status === 'assigned' || t.status === 'in-progress')).length;
  return [...staffIds].sort((a, b) => load(a) - load(b) || a.localeCompare(b))[0];
}
