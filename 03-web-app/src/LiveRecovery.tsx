import { useEffect, useRef, useState, type FormEvent } from 'react';
import type {
  AgentEvent,
  AiMode,
  CoordinatorResult,
  FoundItem,
  Mall,
  MallRoute,
  PublicClaimView,
} from '@never-lose-it/recovery-logic';
import { api, eventAiMode, post, type ClaimSession, type Health } from './api';
import { categories, categoryLabels } from './ui';
import { ItemArt } from './ItemArt';

export function AiBadge({
  mode,
  health,
  connected,
  busy,
  events = [],
  demo = true,
}: {
  mode?: AiMode;
  health?: Health;
  connected: boolean;
  busy?: boolean;
  events?: AgentEvent[];
  demo?: boolean;
}) {
  const actual = busy || events.length ? eventAiMode(events) : mode;
  const label = !connected
    ? demo
      ? 'Offline demo'
      : 'Service unavailable'
    : !busy && events.at(-1)?.type === 'failed'
      ? 'Investigation interrupted'
      : busy && actual === 'none'
        ? 'Agents running'
        : actual === 'live'
          ? 'Live Gemini'
          : actual === 'mixed'
            ? 'Mixed AI · fallback'
            : actual === 'mock' || (!actual && health?.ai.mode === 'mock')
              ? 'Demo AI (mock)'
              : actual === 'none'
                ? 'Rules only'
                : 'Gemini configured';
  const compact = !connected
    ? 'Offline'
    : busy
      ? 'Running'
      : label === 'Investigation interrupted'
        ? 'Interrupted'
        : actual === 'live'
          ? 'Live'
          : actual === 'mixed'
            ? 'Mixed'
            : actual === 'mock' || health?.ai.mode === 'mock'
              ? 'Demo'
              : actual === 'none'
                ? 'Rules'
                : 'AI ready';
  return (
    <span
      className={`ai-badge ai-${!connected ? 'offline' : (actual ?? 'ready')}`}
      title={`${label}${health?.ai.model ? ` · ${health.ai.model}` : ''}`}
    >
      <span className="ai-label-full">{label}</span>
      <span className="ai-label-compact" aria-hidden="true">
        {compact}
      </span>
    </span>
  );
}
const agentNames: Record<string, string> = {
  coordinator: 'Recovery',
  visual: 'Photo analysis',
  matching: 'Item matching',
  verification: 'Ownership check',
};
const stageNames: Record<string, string> = {
  visual: 'Reading your photo',
  matching: 'Searching every desk',
  verification: 'Preparing private questions',
};
/** One plain sentence for a customer; the raw agent message stays in "Technical details". */
export function friendlyMessage(event: AgentEvent): string {
  const text = event.message ?? '';
  if (event.type === 'failed') return 'Something went wrong. Please try again.';
  if (event.agent === 'visual') {
    if (event.type === 'started') return 'Looking at your photo…';
    if (event.type === 'fallback') return 'The photo was hard to read, so we’ll go by your description.';
    const seen = /^Identified (.+?) \(/.exec(text)?.[1];
    if (seen) return `We can see a ${seen}.`;
    return event.type === 'completed' ? 'Photo checked.' : 'No photo, so we’ll go by your description.';
  }
  if (event.agent === 'matching')
    return event.type === 'completed'
      ? 'Found the closest items.'
      : 'Comparing items handed in at every desk…';
  if (event.agent === 'verification')
    return event.type === 'completed'
      ? 'Private questions are ready.'
      : 'Preparing questions only the owner could answer…';
  if (event.type === 'started') return 'Got it. Starting the search…';
  if (event.type === 'completed') return 'Search complete.';
  if (/^Strong match/.test(text)) return 'Strong match found.';
  if (/^Possible match/.test(text)) return 'A possible match was found.';
  if (/^No convincing match/.test(text)) return 'No match yet. Staff have been asked to keep looking.';
  if (/^Recommended/.test(text)) return 'Choosing the nearest collection desk…';
  return 'Working on your report…';
}
export function AgentActivity({
  events,
  busy,
  error,
}: {
  events: AgentEvent[];
  busy: boolean;
  error?: string;
}) {
  const log = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  useEffect(() => {
    if (log.current && follow.current) log.current.scrollTop = log.current.scrollHeight;
  }, [events.length]);
  const latest = events.at(-1);
  const agents = ['visual', 'matching', 'verification'].flatMap((agent) => {
    const entries = events.filter((event) => event.agent === agent);
    const last = entries.at(-1);
    return last
      ? [
          {
            agent,
            last,
            complete: last.type === 'completed',
            fallback: entries.some((event) => event.type === 'fallback'),
          },
        ]
      : [];
  });
  return (
    <section className="agent-activity" aria-label="Search progress" aria-busy={busy}>
      <p className="investigation-status" role="status">
        {busy
          ? latest
            ? friendlyMessage(latest)
            : 'Starting the search…'
          : error || latest?.type === 'failed'
            ? 'The search needs attention'
            : latest?.agent === 'coordinator' && latest.type === 'completed'
              ? 'Search complete'
              : events.length
                ? 'Search progress'
                : 'Progress appears here after you submit a report.'}
      </p>
      {agents.length > 0 && (
        <ol className="agent-stages" aria-label="Search progress">
          {agents.map(({ agent, last, complete, fallback }) => (
            <li key={agent} data-state={last.type}>
              <span>{stageNames[agent]}</span>
              <small>
                {last.type === 'failed'
                  ? 'Needs attention'
                  : complete
                    ? fallback
                      ? 'Done · backup used'
                      : 'Done'
                    : 'Working…'}
              </small>
            </li>
          ))}
        </ol>
      )}
      <details className="agent-trace">
        <summary>Technical details{events.length ? ` · ${events.length} events` : ''}</summary>
        <div
          ref={log}
          className="agent-log"
          role="log"
          aria-live="polite"
          aria-relevant="additions"
          onScroll={(event) => {
            const element = event.currentTarget;
            follow.current = element.scrollHeight - element.scrollTop - element.clientHeight < 48;
          }}
        >
          {events.map((event) => (
            <div className={`agent-event event-${event.type}`} key={`${event.runId}-${event.seq}`}>
              <div>
                <strong>{agentNames[event.agent] ?? event.agent}</strong>
                <span>
                  {event.source === 'gemini'
                    ? 'Live Gemini'
                    : event.source === 'mock'
                      ? 'Demo AI (mock)'
                      : 'Rules'}
                </span>
                <small>{event.type}</small>
              </div>
              <p>{event.message}</p>
            </div>
          ))}
        </div>
      </details>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
    </section>
  );
}

export function LiveReportForm({
  demo = true,
  allowFound = true,
  mall,
  initialFloorId,
  initialStoreId,
  initialCheckpointId,
  locationContext,
  claimantRef,
  busy,
  onSubmit,
}: {
  demo?: boolean;
  allowFound?: boolean;
  mall: Mall;
  initialFloorId: string;
  initialStoreId?: string;
  initialCheckpointId?: string;
  locationContext?: string;
  claimantRef: string;
  busy: boolean;
  onSubmit: (kind: 'lost' | 'found', form: FormData) => Promise<void>;
}) {
  const [kind, setKind] = useState<'lost' | 'found'>('lost');
  const [floorId, setFloorId] = useState(initialFloorId);
  const [storeId, setStoreId] = useState(initialStoreId ?? '');
  const imageInput = useRef<HTMLInputElement>(null);
  const [category, setCategory] = useState('bags');
  const categoryChosen = useRef(false);
  const selectedFloor = mall.floors.find((floor) => floor.id === floorId);
  const selectedStore = selectedFloor?.stores.find((store) => store.id === storeId);
  const selectedLocation =
    locationContext && floorId === initialFloorId && storeId === initialStoreId ? locationContext : undefined;
  const [file, setFile] = useState<File>();
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!file) {
      setPreview('');
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const form = new FormData(event.currentTarget);
    if (selectedLocation) {
      const suffix = ` · ${selectedLocation}`;
      form.set(
        'description',
        `${String(form.get('description') ?? '').slice(0, 500 - suffix.length)}${suffix}`,
      );
    }
    if (form.get('category') === 'auto' && !file) {
      setError('Attach an image for automatic category detection, or choose a category.');
      return;
    }
    if (
      file &&
      (file.size > 6 * 1024 * 1024 ||
        !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type))
    ) {
      setError('Choose a JPEG, PNG, WebP or GIF up to 6 MiB.');
      return;
    }
    const time = String(form.get(kind === 'lost' ? 'lastSeenAt' : 'foundAt') ?? '');
    if (time) {
      const date = new Date(time);
      if (!Number.isFinite(date.getTime()) || date.getTime() > Date.now() + 60_000) {
        setError('Choose a valid time in the past.');
        return;
      }
      form.set(kind === 'lost' ? 'lastSeenAt' : 'foundAt', date.toISOString());
    }
    if (file) form.set('image', file);
    else form.delete('image');
    if (kind === 'lost') {
      form.set('claimantRef', claimantRef);
      form.set('lastSeenFloorId', floorId);
    } else {
      const details = [1, 2].map((index) => ({
        prompt: String(form.get(`privatePrompt${index}`) ?? '').trim(),
        answer: String(form.get(`privateAnswer${index}`) ?? '').trim(),
      }));
      if (details.some((detail) => Boolean(detail.prompt) !== Boolean(detail.answer))) {
        setError('Complete both the question and answer for each private clue, or leave both blank.');
        return;
      }
      const complete = details.filter((detail) => detail.prompt && detail.answer);
      if (complete.length) form.set('privateDetails', JSON.stringify(complete));
    }
    for (const name of [...form.keys()])
      if (
        name.startsWith('privatePrompt') ||
        name.startsWith('privateAnswer') ||
        String(form.get(name)) === ''
      )
        form.delete(name);
    try {
      await onSubmit(kind, form);
    } catch (error) {
      setError((error as Error).message);
    }
  }
  return (
    <form className="report-form live-intake" onSubmit={submit}>
      <div className="browse-tabs">
        <button type="button" disabled={busy} aria-pressed={kind === 'lost'} onClick={() => setKind('lost')}>
          I lost something
        </button>
        {allowFound && (
          <button
            type="button"
            disabled={busy}
            aria-pressed={kind === 'found'}
            onClick={() => setKind('found')}
          >
            I found something
          </button>
        )}
      </div>
      <p className="modal-description">
        {kind === 'lost'
          ? 'Add a photo and a few words. We’ll search every lost-property desk in the mall.'
          : 'Log the item so its owner can find it.'}{' '}
        Photos are not published.
      </p>
      {selectedLocation && <p className="selected-interior-location">{selectedLocation}</p>}
      <fieldset disabled={busy} hidden={busy} className="intake-fields">
        <label>
          Item photo (optional)
          <input
            ref={imageInput}
            type="file"
            name="image"
            accept="image/jpeg,image/png,image/webp,image/gif"
            onChange={(event) => {
              const image = event.target.files?.[0];
              setFile(image);
              if (!categoryChosen.current) setCategory(image ? 'auto' : 'bags');
              setError('');
            }}
          />
        </label>
        {preview && (
          <div className="upload-preview">
            <img src={preview} alt="Selected item photo" />
            <button
              type="button"
              className="text-link"
              onClick={() => {
                setFile(undefined);
                if (imageInput.current) imageInput.current.value = '';
                if (category === 'auto') setCategory('bags');
              }}
            >
              Remove photo
            </button>
          </div>
        )}
        <label>
          Category
          <select
            name="category"
            value={category}
            onChange={(event) => {
              setCategory(event.target.value);
              categoryChosen.current = true;
            }}
          >
            <option value="auto" disabled={!file}>
              Detect from photo
            </option>
            {categories.map((category) => (
              <option key={category} value={category}>
                {categoryLabels[category]}
              </option>
            ))}
          </select>
        </label>
        {kind === 'found' && (
          <label>
            Item name (optional)
            <input name="title" maxLength={80} placeholder="For example, navy backpack" />
          </label>
        )}
        <label>
          {kind === 'lost' ? 'Describe your item' : 'Public description'}
          <textarea
            name="description"
            required={kind === 'lost'}
            minLength={kind === 'lost' ? 8 : undefined}
            maxLength={500}
            rows={3}
            placeholder="General colour, material and item type. Keep identifying clues private."
          />
        </label>
        <details className="report-location" open={!selectedStore}>
          <summary>
            {selectedStore ? `${selectedStore.name} · ${selectedFloor?.label}` : 'Where was the item?'}
            <span>Change location</span>
          </summary>
          <div className="form-row">
            <label>
              {kind === 'lost' ? 'Last seen floor' : 'Found on floor'}
              <select
                value={floorId}
                onChange={(event) => {
                  setFloorId(event.target.value);
                  setStoreId('');
                }}
              >
                {mall.floors.map((floor) => (
                  <option value={floor.id} key={floor.id}>
                    {floor.label}
                  </option>
                ))}
              </select>
            </label>
            <label>
              Store (optional)
              <select value={storeId} onChange={(event) => setStoreId(event.target.value)}>
                <option value="">Not sure</option>
                {selectedFloor?.stores.map((store) => (
                  <option value={store.id} key={store.id}>
                    {store.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
        </details>
        <input type="hidden" name={kind === 'lost' ? 'lastSeenStoreId' : 'foundStoreId'} value={storeId} />

        {kind === 'found' && (
          <>
            <label>
              Recovery checkpoint
              <select
                key={floorId}
                name="checkpointId"
                defaultValue={floorId === initialFloorId ? (initialCheckpointId ?? '') : ''}
              >
                <option value="">Nearest to selected store</option>
                {mall.floors.flatMap((floor) =>
                  floor.checkpoints.map((point) => (
                    <option value={point.id} key={point.id}>
                      {floor.label} · {point.name}
                    </option>
                  )),
                )}
              </select>
            </label>
            <details className="private-clues">
              <summary>Private ownership clues (optional)</summary>
              <p>
                Use invented details only. These answers are sent privately to the server and are never
                included in public listings.
              </p>
              {[1, 2].map((index) => (
                <div className="private-clue" key={index}>
                  <label>
                    Ownership question {index}
                    <input name={`privatePrompt${index}`} maxLength={120} autoComplete="off" />
                  </label>
                  <label>
                    Confidential answer {index}
                    <input
                      name={`privateAnswer${index}`}
                      type="password"
                      maxLength={200}
                      autoComplete="new-password"
                    />
                  </label>
                </div>
              ))}
            </details>
          </>
        )}
        <details className="report-time">
          <summary>Add a time (optional)</summary>
          <label>
            {kind === 'lost' ? 'Last seen time' : 'Found time'}
            <input type="datetime-local" name={kind === 'lost' ? 'lastSeenAt' : 'foundAt'} />
          </label>
        </details>
      </fieldset>
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <button className="primary-button full-width" disabled={busy} type="submit">
        {busy ? 'Searching…' : kind === 'lost' ? 'Find my item' : 'Submit found item'}
      </button>
      <p className="quiet-note">
        {demo && 'Use invented item details and photos. '}Keep IDs, passwords and identifying clues private.
      </p>
    </form>
  );
}

export function LiveClaim({
  demo = true,
  item,
  initial,
  claimantRef,
  reportId,
  checkpointName,
  onChanged,
}: {
  demo?: boolean;
  item: FoundItem;
  initial?: ClaimSession;
  claimantRef: string;
  reportId?: string;
  checkpointName?: string;
  onChanged: () => void;
}) {
  const [session, setSession] = useState<ClaimSession | undefined>(initial);
  const [checking, setChecking] = useState(Boolean(initial));
  const acting = useRef(false);
  useEffect(() => {
    if (!initial) return;
    const controller = new AbortController();
    setChecking(true);
    api<ClaimSession>(`/claims/${encodeURIComponent(initial.claim.id)}`, { signal: controller.signal })
      .then((next) => {
        if (!controller.signal.aborted) setSession(next);
      })
      .catch((error) => {
        if (!controller.signal.aborted) {
          setSession({ claim: initial.claim });
          setError((error as Error).message);
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setChecking(false);
      });
    return () => controller.abort();
  }, [initial?.claim.id]);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!session || !['under-review', 'approved'].includes(session.claim.status) || busy || checking) return;
    const controller = new AbortController();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'hidden') return;
      api<ClaimSession>(`/claims/${encodeURIComponent(session.claim.id)}`, { signal: controller.signal })
        .then((next) => {
          if (!controller.signal.aborted) setSession(next);
        })
        .catch(() => {
          /* Manual refresh remains available after a transient failure. */
        });
    }, 8000);
    return () => {
      window.clearInterval(timer);
      controller.abort();
    };
  }, [session?.claim.id, session?.claim.status, busy, checking]);
  const statusLabels: Record<string, string> = {
    challenge: 'Confirm it is yours',
    'under-review': 'Staff are reviewing your claim',
    approved: 'Ready for collection',
    'handed-over': 'Reunited with your item',
    rejected: 'Claim not approved',
    locked: 'Please speak with staff',
    expired: 'Claim expired',
    cancelled: 'Claim cancelled',
  };
  async function act(operation: () => Promise<ClaimSession>) {
    if (acting.current) return;
    acting.current = true;
    setBusy(true);
    setError('');
    try {
      const next = await operation();
      setSession(next);
      setAnswers({});
      onChanged();
    } catch (error) {
      setError((error as Error).message);
    } finally {
      acting.current = false;
      setBusy(false);
    }
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!session) return;
    const submitted = { ...answers };
    setAnswers({});
    await act(async () => {
      const next = await post<ClaimSession & { outcome: string }>(
        `/claims/${encodeURIComponent(session.claim.id)}/answers`,
        { answers: submitted },
      );
      return { ...next, prompts: next.claim.status === 'challenge' ? session.prompts : undefined };
    });
  }
  const refresh = () => act(() => api<ClaimSession>(`/claims/${encodeURIComponent(session!.claim.id)}`));
  return (
    <div className="live-claim">
      <div className="recovery-item-preview">
        <ItemArt item={item} />
        <span>{item.title}</span>
      </div>
      {item.description && <p className="claim-item-description">{item.description}</p>}
      <p className="modal-description">
        Answers are checked on the server. Expected answers and private item records are never downloaded.
        {demo && ' Use synthetic demo answers only.'}
      </p>
      {!session ? (
        <button
          className="primary-button full-width"
          disabled={busy}
          onClick={() => act(() => post<ClaimSession>('/claims', { itemId: item.id, claimantRef, reportId }))}
        >
          {busy ? 'Starting…' : 'Start confidential verification'}
        </button>
      ) : (
        <>
          <div className="claim-state">
            <strong>{statusLabels[session.claim.status] ?? session.claim.status.replaceAll('-', ' ')}</strong>
            <p>{session.claim.message}</p>
            <small>
              {session.claim.status === 'challenge'
                ? `${session.claim.attemptsRemaining} attempts remaining`
                : `Claim ${session.claim.id}`}
            </small>
          </div>
          {checking && (
            <p className="claim-follow" role="status">
              Checking the latest claim status…
            </p>
          )}
          {!checking && session.claim.status === 'challenge' && session.prompts?.length ? (
            <form className="report-form" onSubmit={submit}>
              {session.prompts.map((prompt) => (
                <label key={prompt.id}>
                  {prompt.prompt}
                  <input
                    type="password"
                    autoComplete="new-password"
                    required
                    maxLength={200}
                    value={answers[prompt.id] ?? ''}
                    disabled={busy}
                    onChange={(event) =>
                      setAnswers((previous) => ({ ...previous, [prompt.id]: event.target.value }))
                    }
                  />
                </label>
              ))}
              <button className="primary-button full-width" disabled={busy}>
                {busy ? 'Checking…' : 'Submit confidential answers'}
              </button>
            </form>
          ) : null}
          {checkpointName && ['under-review', 'approved', 'handed-over'].includes(session.claim.status) && (
            <p className="claim-location">
              {session.claim.status === 'handed-over' ? 'Collected at' : 'Collection point'}: {checkpointName}
            </p>
          )}
          {session.claim.status === 'approved' && (
            <p className="claim-follow">Bring a photo ID. Staff will hand it over at the desk.</p>
          )}
          {session.claim.status === 'handed-over' && (
            <p className="claim-reunited" role="status">
              Reunited. Thanks for using Never Lose It.
            </p>
          )}
          {['under-review', 'approved'].includes(session.claim.status) && (
            <p className="claim-follow">Status updates automatically while this window is open.</p>
          )}
          {session.claim.status !== 'handed-over' && (
            <button className="secondary-button full-width" disabled={busy || checking} onClick={refresh}>
              Refresh claim status
            </button>
          )}
        </>
      )}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function RunResults({
  runs,
  mall,
  onSelect,
  onVerify,
}: {
  mall?: Mall;
  runs: CoordinatorResult[];
  onSelect: (item: FoundItem, route?: MallRoute, storeId?: string) => void;
  onVerify: (item: FoundItem, session?: ClaimSession, reportId?: string) => void;
}) {
  const checkpointName = (id: string, fallback = id) =>
    mall?.floors.flatMap((floor) => floor.checkpoints).find((point) => point.id === id)?.name ?? fallback;
  const floorName = (id: string) => mall?.floors.find((floor) => floor.id === id)?.label ?? id;
  if (!runs.length)
    return (
      <p className="modal-description">Submitted reports and agent results from this tab appear here.</p>
    );
  return (
    <div className="run-results">
      {runs.map((run) => (
        <section className="run-result" key={run.runId}>
          <div className="run-heading">
            <h3>{run.report?.description ?? run.item?.title ?? 'Recovery report'}</h3>
            <AiBadge connected mode={run.aiMode} />
          </div>
          {run.visual && (
            <p className="modal-description">
              Photo analysis: {run.visual.publicDescription}{' '}
              <span className="source-label">
                {run.visual.source === 'gemini' ? 'Live Gemini' : 'Demo AI (mock)'}
              </span>
            </p>
          )}
          {run.warnings.map((warning, index) => (
            <p className="form-error" key={index}>
              {warning}
            </p>
          ))}
          {run.plan && (
            <>
              <p className="match-disclaimer">{run.plan.disclaimer}</p>
              {!run.plan.candidates.length && (
                <p className="modal-description">
                  No suitable item found yet.{' '}
                  {run.tasks.length ? 'A staff task has been created.' : 'Try a more detailed report.'}
                </p>
              )}
              {run.plan.candidates.map((candidate, index) => {
                const explanation = run.explanations.find((value) => value.itemId === candidate.item.id);
                const strength =
                  candidate.match.score >= 0.75
                    ? 'Strong match'
                    : candidate.match.score >= 0.5
                      ? 'Possible match'
                      : 'Weak match';
                return (
                  <article className="match-result" data-top={index === 0} key={candidate.item.id}>
                    {index === 0 && <p className="eyebrow match-lead">MOST LIKELY YOURS</p>}
                    <div className="match-title">
                      <h4>
                        <span className="match-rank">{index + 1}</span>
                        {candidate.item.title}
                      </h4>
                      <span title={`${Math.round(candidate.match.score * 100)}% ranking score`}>
                        {strength} · {Math.round(candidate.match.score * 100)}%
                      </span>
                    </div>
                    <p>
                      Waiting at{' '}
                      <strong>{checkpointName(candidate.checkpoint.id, candidate.checkpoint.name)}</strong> ·{' '}
                      {floorName(candidate.checkpoint.floorId)}
                    </p>
                    <details className="match-evidence" open={index === 0}>
                      <summary>Why we think so</summary>
                      <ul>
                        {candidate.match.reasons.map((reason, index) => (
                          <li key={index}>{reason}</li>
                        ))}
                      </ul>
                      {explanation && (
                        <div className="evidence-explanation">
                          <span className="source-label">
                            {explanation.source === 'gemini'
                              ? 'Live Gemini explanation'
                              : 'Demo AI (mock) explanation'}
                          </span>
                          <p>{explanation.summary}</p>
                          {explanation.strongestEvidence.map((evidence, index) => (
                            <p key={index}>{evidence}</p>
                          ))}
                          {explanation.concerns.map((concern, index) => (
                            <p className="evidence-caution" key={index}>
                              {concern}
                            </p>
                          ))}
                        </div>
                      )}
                      {candidate.match.cautions.map((caution, index) => (
                        <p className="evidence-caution" key={index}>
                          {caution}
                        </p>
                      ))}
                    </details>
                    <div className="action-row">
                      <button
                        className="secondary-button"
                        onClick={() => onSelect(candidate.item, candidate.route, run.report?.lastSeenStoreId)}
                      >
                        Show me the way
                      </button>
                      <button
                        className="primary-button"
                        onClick={() =>
                          onVerify(
                            candidate.item,
                            run.verification?.claim.itemId === candidate.item.id
                              ? run.verification
                              : undefined,
                            run.report?.id,
                          )
                        }
                      >
                        Verify ownership
                      </button>
                    </div>
                  </article>
                );
              })}
            </>
          )}
          {run.item && (
            <>
              <p className="modal-description">
                Found item submitted at {checkpointName(run.item.checkpointId)}. {run.potentialOwners.length}{' '}
                possible reporter matches.
              </p>
              <button className="secondary-button" onClick={() => onSelect(run.item!)}>
                Open checkpoint
              </button>
            </>
          )}
          {run.recommendedCheckpoints.length > 0 && (
            <p className="quiet-note">
              Suggested recovery points:{' '}
              {run.recommendedCheckpoints.map((point) => checkpointName(point.checkpointId)).join(', ')}
            </p>
          )}
          {run.tasks.length > 0 && (
            <p className="quiet-note">Staff tasks: {run.tasks.map((task) => task.title).join(' · ')}</p>
          )}
        </section>
      ))}
    </div>
  );
}
