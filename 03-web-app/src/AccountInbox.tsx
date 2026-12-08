import { useEffect, useState } from 'react';
import type { CoordinatorResult, LostReport } from '@never-lose-it/recovery-logic';
import { api, post } from './api';

type Notice = { id: string; title: string; body: string; readAt?: string; checkpointId?: string };
type Props = {
  open: boolean;
  recent: CoordinatorResult[];
  onUnread: (count: number) => void;
  onCheckpoint?: (id: string) => void;
};

export function AccountInbox({ open, recent, onUnread, onCheckpoint }: Props) {
  const [events, setEvents] = useState<Notice[]>([]);
  const [reports, setReports] = useState<LostReport[]>([]);
  const [error, setError] = useState('');
  const [pending, setPending] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    const { signal } = controller;
    setError('');
    let loading = false;
    async function refresh() {
      if (loading || document.hidden) return;
      loading = true;
      try {
        const next = await api<{ events: Notice[]; unread: number }>('/me/notifications?limit=50', {
          signal,
        });
        if (!signal.aborted) {
          setEvents(next.events);
          onUnread(next.unread);
        }
      } catch {
        if (!signal.aborted) setError('Unable to refresh notifications.');
      } finally {
        loading = false;
      }
    }
    void refresh();
    if (open)
      api<LostReport[]>('/me/reports?limit=50', { signal })
        .then((items) => {
          if (!signal.aborted) setReports(items);
        })
        .catch(() => {
          if (!signal.aborted) setError('Unable to load saved reports.');
        });
    const timer = window.setInterval(refresh, 60000);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
    };
  }, [open, recent, onUnread]);
  async function markRead(event: Notice) {
    setPending(event.id);
    try {
      await post('/me/notifications/' + encodeURIComponent(event.id) + '/read', {});
      const next = await api<{ events: Notice[]; unread: number }>('/me/notifications?limit=50');
      setEvents(next.events);
      onUnread(next.unread);
    } catch {
      setError('Unable to mark this notification as read.');
    } finally {
      setPending(undefined);
    }
  }
  if (!open) return null;
  const previous = reports.filter((report) => !recent.some((run) => run.report?.id === report.id));
  return (
    <section aria-label="Account activity">
      <h3>Notifications</h3>
      {error && <p role="alert">{error}</p>}
      {events.length === 0 && <p>No recent notifications.</p>}
      {events.map((event) => (
        <article key={event.id} className="report-card">
          <strong>{event.title}</strong>
          <p>{event.body}</p>
          {event.checkpointId && (
            <button className="text-link" onClick={() => onCheckpoint?.(event.checkpointId!)}>
              {event.title === 'Staff approved your claim' ? 'Open collection point' : 'View checkpoint'}
            </button>
          )}
          {!event.readAt && (
            <button className="text-link" disabled={Boolean(pending)} onClick={() => void markRead(event)}>
              Mark as read
            </button>
          )}
        </article>
      ))}
      {previous.length > 0 && (
        <>
          <h3>Saved reports</h3>
          {previous.map((report) => (
            <article className="report-card" key={report.id}>
              <strong>{report.description}</strong>
              <p>{report.category}</p>
            </article>
          ))}
        </>
      )}
    </section>
  );
}
