import { useCallback, useEffect, useState } from 'react';
import type { Mall, PublicClaimView, RecoveryTask, ReviewPacket } from '@never-lose-it/recovery-logic';
import { api, apiFetch, post, staffHeaders } from './api';
import { Modal } from './workflows';

async function loadDesk(staffId: string) {
  const headers = staffHeaders(staffId);
  const [tasks, reviews] = await Promise.all([
    api<RecoveryTask[]>('/staff/tasks', { headers }),
    api<ReviewPacket[]>('/staff/claims', { headers }),
  ]);
  // The review endpoint only returns under-review claims. Approved collections are represented by staff tasks.
  const handoffs = tasks.filter(
    (task) => task.kind === 'prepare-handoff' && task.claimId && !['done', 'cancelled'].includes(task.status),
  );
  const collections: ReviewPacket[] = handoffs.flatMap((task) =>
    task.claimId && task.itemId
      ? [
          {
            claimId: task.claimId,
            itemId: task.itemId,
            itemTitle: task.title,
            status: 'approved' as const,
            attempts: 0,
            prompts: [],
            caution: 'Check photo ID in person before handing over.',
          },
        ]
      : [],
  );
  return { tasks, claims: [...reviews, ...collections] };
}

export function StaffDesk({
  connected,
  mall,
  onChanged,
  identity,
}: {
  identity?: string;
  connected: boolean;
  mall?: Mall;
  onChanged: () => void;
}) {
  const [staffId, setStaffId] = useState(identity ?? 'staff-demo');
  const [tasks, setTasks] = useState<RecoveryTask[]>([]);
  const [claims, setClaims] = useState<ReviewPacket[]>([]);
  const [idChecked, setIdChecked] = useState<Record<string, boolean>>({});
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [photo, setPhoto] = useState<string>();
  const [loading, setLoading] = useState(false);
  const [showCompleted, setShowCompleted] = useState(false);
  const checkpointName = (id?: string) =>
    mall?.floors.flatMap((floor) => floor.checkpoints).find((point) => point.id === id)?.name ??
    id ??
    'No checkpoint assigned';
  useEffect(
    () => () => {
      if (photo) URL.revokeObjectURL(photo);
    },
    [photo],
  );
  const refresh = useCallback(async () => {
    const next = await loadDesk(staffId);
    setTasks(next.tasks);
    setClaims(next.claims);
  }, [staffId]);
  useEffect(() => {
    if (!connected || !staffId.trim()) {
      setTasks([]);
      setClaims([]);
      return;
    }
    let current = true;
    setLoading(true);
    setTasks([]);
    setClaims([]);
    setError('');
    loadDesk(staffId)
      .then((next) => {
        if (current) {
          setTasks(next.tasks);
          setClaims(next.claims);
        }
      })
      .catch((error) => {
        if (current) setError((error as Error).message);
      })
      .finally(() => {
        if (current) setLoading(false);
      });
    return () => {
      current = false;
    };
  }, [connected, staffId]);
  async function action(work: () => Promise<unknown>, success: string) {
    if (busy) return;
    setBusy(true);
    setError('');
    setMessage('');
    try {
      await work();
      setMessage(success);
      await refresh();
      onChanged();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function viewPhoto(id: string) {
    await action(async () => {
      const response = await apiFetch(`/staff/images/${encodeURIComponent(id)}`, {
        headers: staffHeaders(staffId),
      });
      if (!response.ok)
        throw new Error(
          response.status === 404 ? 'No uploaded photo on file.' : 'Staff photo access failed.',
        );
      const image = await response.blob();
      setPhoto(URL.createObjectURL(image));
    }, 'Private staff photo loaded.');
  }
  const active = tasks.filter((task) => task.status !== 'done' && task.status !== 'cancelled');
  return (
    <main id="main" className="staff-screen">
      <div className="staff-heading">
        <div>
          <h1>Recovery desk</h1>
          {!identity && <p>Demo staff access · Server state is in memory.</p>}
        </div>
        {!identity && (
          <label>
            Staff ID
            <input value={staffId} disabled={busy} onChange={(event) => setStaffId(event.target.value)} />
          </label>
        )}
        <button
          className="secondary-button"
          disabled={!connected || busy || !staffId.trim()}
          onClick={() => action(refresh, 'Desk refreshed.')}
        >
          Refresh
        </button>
      </div>
      {!connected && (
        <p className="form-error">Connect to the recovery backend to manage tasks and claims.</p>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <p role="status" className="staff-message">
        {loading ? 'Loading recovery desk…' : message}
      </p>
      <div className="staff-columns">
        <section>
          <h2>
            Tasks <span>{active.length} active</span>
          </h2>
          {!loading && !tasks.length && (
            <p className="modal-description">
              No tasks loaded. Submit a report or verification to create work.
            </p>
          )}
          {(showCompleted ? tasks : active).map((task) => (
            <article className="staff-task" key={task.id}>
              <div className="task-heading">
                <h3>{task.title}</h3>
                <span>{task.status}</span>
              </div>
              <p>
                {task.kind.replaceAll('-', ' ')} · {checkpointName(task.checkpointId)}
              </p>
              <p>{task.assigneeId ? `Assigned to ${task.assigneeId}` : 'Unassigned'}</p>
              {task.notes && <p>{task.notes}</p>}
              <div className="action-row">
                {(task.itemId || task.reportId) && (
                  <button
                    className="text-link"
                    disabled={busy || !connected}
                    onClick={() => viewPhoto(task.itemId ?? task.reportId!)}
                  >
                    View uploaded photo
                  </button>
                )}
                {task.status !== 'done' && task.status !== 'cancelled' && task.assigneeId !== staffId && (
                  <button
                    className="secondary-button"
                    disabled={busy || !connected}
                    onClick={() =>
                      action(
                        () =>
                          post(
                            `/staff/tasks/${encodeURIComponent(task.id)}/assign`,
                            { assigneeId: staffId },
                            staffHeaders(staffId),
                          ),
                        'Task assigned.',
                      )
                    }
                  >
                    Assign to me
                  </button>
                )}
                {task.assigneeId === staffId && ['assigned', 'in-progress'].includes(task.status) && (
                  <>
                    {task.status === 'assigned' && (
                      <button
                        className="secondary-button"
                        disabled={busy || !connected}
                        onClick={() =>
                          action(
                            () =>
                              post(
                                `/staff/tasks/${encodeURIComponent(task.id)}/status`,
                                { status: 'in-progress' },
                                staffHeaders(staffId),
                              ),
                            'Task started.',
                          )
                        }
                      >
                        Start
                      </button>
                    )}
                    <button
                      className="secondary-button"
                      disabled={busy || !connected}
                      onClick={() =>
                        action(
                          () =>
                            post(
                              `/staff/tasks/${encodeURIComponent(task.id)}/status`,
                              { status: 'done' },
                              staffHeaders(staffId),
                            ),
                          'Task completed.',
                        )
                      }
                    >
                      Done
                    </button>
                    <button
                      className="text-link"
                      disabled={busy || !connected}
                      onClick={() =>
                        action(
                          () =>
                            post(
                              `/staff/tasks/${encodeURIComponent(task.id)}/status`,
                              { status: 'cancelled' },
                              staffHeaders(staffId),
                            ),
                          'Task cancelled.',
                        )
                      }
                    >
                      Cancel task
                    </button>
                  </>
                )}
              </div>
            </article>
          ))}
          {tasks.length > active.length && (
            <button className="text-link" onClick={() => setShowCompleted((value) => !value)}>
              {showCompleted
                ? 'Hide completed tasks'
                : `Show ${tasks.length - active.length} completed tasks`}
            </button>
          )}
        </section>
        <section>
          <h2>Claims for review</h2>
          {!loading && !claims.length && (
            <p className="modal-description">No claims awaiting review or collection.</p>
          )}
          {claims.map((claim) => (
            <article className="staff-claim" key={claim.claimId}>
              <div className="task-heading">
                <h3>{claim.itemTitle}</h3>
                <span>{claim.status}</span>
              </div>
              <p>{claim.claimId}</p>
              <p className="match-disclaimer">{claim.caution}</p>
              <ul>
                {claim.prompts.map((prompt, index) => (
                  <li key={index}>
                    {prompt.prompt} <strong>{prompt.result}</strong>
                  </li>
                ))}
              </ul>
              <label>
                Staff note (optional)
                <input
                  disabled={busy}
                  maxLength={300}
                  value={notes[claim.claimId] ?? ''}
                  onChange={(event) =>
                    setNotes((previous) => ({ ...previous, [claim.claimId]: event.target.value }))
                  }
                />
              </label>
              <div className="action-row">
                <button
                  className="secondary-button"
                  disabled={busy || !connected}
                  onClick={() => viewPhoto(claim.itemId)}
                >
                  View private item photo
                </button>
                {claim.status === 'under-review' && (
                  <>
                    <button
                      className="primary-button"
                      disabled={busy || !connected}
                      onClick={() =>
                        action(
                          () =>
                            post<PublicClaimView>(
                              `/staff/claims/${encodeURIComponent(claim.claimId)}/decision`,
                              { decision: 'approve', note: notes[claim.claimId] },
                              staffHeaders(staffId),
                            ),
                          'Claim approved. Complete the ID check before handoff.',
                        )
                      }
                    >
                      Approve claim
                    </button>
                    <button
                      className="secondary-button"
                      disabled={busy || !connected}
                      onClick={() =>
                        action(
                          () =>
                            post(
                              `/staff/claims/${encodeURIComponent(claim.claimId)}/decision`,
                              { decision: 'reject', note: notes[claim.claimId] },
                              staffHeaders(staffId),
                            ),
                          'Claim rejected.',
                        )
                      }
                    >
                      Reject claim
                    </button>
                  </>
                )}
              </div>
              {claim.status === 'approved' && (
                <div className="handoff-controls">
                  <label className="checkbox-label">
                    <input
                      type="checkbox"
                      disabled={busy}
                      checked={idChecked[claim.claimId] ?? false}
                      onChange={(event) =>
                        setIdChecked((previous) => ({ ...previous, [claim.claimId]: event.target.checked }))
                      }
                    />
                    I checked the claimant’s demo photo ID in person.
                  </label>
                  <button
                    className="primary-button"
                    disabled={busy || !connected || !idChecked[claim.claimId]}
                    onClick={() =>
                      action(
                        () =>
                          post(
                            `/staff/claims/${encodeURIComponent(claim.claimId)}/handoff`,
                            { idChecked: true, note: notes[claim.claimId] },
                            staffHeaders(staffId),
                          ),
                        'Item handed over. Inventory and tasks updated.',
                      )
                    }
                  >
                    Confirm item handoff
                  </button>
                </div>
              )}
            </article>
          ))}
        </section>
      </div>
      {photo && (
        <Modal title="Private item photo" onClose={() => setPhoto(undefined)}>
          <img
            className="staff-photo-content"
            src={photo}
            alt="Uploaded item photograph for staff review only"
          />
        </Modal>
      )}
    </main>
  );
}
