import { useEffect, useId, useRef, useState, type ReactNode, type FormEvent } from 'react';
import {
  createLostReport,
  type Mall,
  type LostReport,
  type Category,
  type FoundItem,
  type Checkpoint,
} from '@never-lose-it/recovery-logic';
import { categories, categoryLabels, Icon } from './ui';

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    const dialog = ref.current!;
    dialog.showModal();
    const oldOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      dialog.close();
      document.body.style.overflow = oldOverflow;
      previouslyFocused?.focus();
    };
  }, []);
  useEffect(() => {
    if (ref.current) {
      ref.current.scrollTop = 0;
      ref.current.querySelector<HTMLElement>('h2')?.focus({ preventScroll: true });
    }
  }, [title]);
  return (
    <dialog
      className="modal"
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        onClose();
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) {
          const rect = event.currentTarget.getBoundingClientRect();
          if (
            event.clientX < rect.left ||
            event.clientX > rect.right ||
            event.clientY < rect.top ||
            event.clientY > rect.bottom
          )
            onClose();
        }
      }}
    >
      <div className="modal-header">
        <div>
          <p className="eyebrow">NEVER LOSE IT</p>
          <h2 id={titleId} tabIndex={-1}>
            {title}
          </h2>
        </div>
        <button className="icon-button" aria-label="Close dialog" onClick={onClose}>
          <Icon name="close" />
        </button>
      </div>
      {children}
    </dialog>
  );
}

export function ReportForm({
  mall,
  initialFloorId,
  initialStoreId,
  locationContext,
  existingIds = [],
  onSubmit,
}: {
  mall: Mall;
  initialFloorId: string;
  initialStoreId?: string;
  locationContext?: string;
  existingIds?: string[];
  onSubmit: (report: LostReport) => void;
}) {
  const [floorId, setFloorId] = useState(initialFloorId);
  const [storeId, setStoreId] = useState(initialStoreId ?? '');
  const [category, setCategory] = useState<Category>('bags');
  const [description, setDescription] = useState('');
  const [lastSeenAt, setLastSeenAt] = useState('');
  const [error, setError] = useState('');
  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const timestamp = lastSeenAt ? new Date(lastSeenAt) : undefined;
    if (timestamp && !Number.isFinite(timestamp.getTime())) {
      setError('Choose a valid last seen date and time.');
      return;
    }
    const result = createLostReport(
      {
        description:
          locationContext && storeId === initialStoreId && floorId === initialFloorId
            ? `${description.slice(0, 350)} · ${locationContext}`.slice(0, 500)
            : description,
        category,
        lastSeenFloorId: floorId,
        lastSeenStoreId: storeId || undefined,
        lastSeenAt: timestamp?.toISOString(),
      },
      { mall, now: new Date().toISOString(), existingIds },
    );
    if (!result.ok) {
      setError(result.error.map((failure) => failure.message).join(' '));
      return;
    }
    onSubmit(result.value);
  }
  return (
    <form className="report-form" onSubmit={submit}>
      {locationContext && storeId === initialStoreId && floorId === initialFloorId && (
        <p className="selected-interior-location">{locationContext}</p>
      )}
      <p className="modal-description">
        Tell us the basics. This demo keeps your report in this tab only and does not contact mall staff.
      </p>
      <label>
        What did you lose?
        <select value={category} onChange={(e) => setCategory(e.target.value as Category)}>
          {categories.map((c) => (
            <option value={c} key={c}>
              {categoryLabels[c]}
            </option>
          ))}
        </select>
      </label>
      <label>
        Describe your item <span className="required">*</span>
        <textarea
          required
          minLength={8}
          maxLength={500}
          rows={3}
          placeholder="For example, a small brown shoulder bag"
          value={description}
          onChange={(e) => {
            setDescription(e.target.value);
            setError('');
          }}
          aria-describedby="description-help report-error"
        />
      </label>
      <small id="description-help" className="field-help">
        Share a general description. Keep passwords, ID numbers, contact details, and ownership evidence out
        of this demo.
      </small>
      <div className="form-row">
        <label>
          Last seen floor
          <select
            value={floorId}
            onChange={(e) => {
              setFloorId(e.target.value);
              setStoreId('');
            }}
          >
            {mall.floors.map((f) => (
              <option key={f.id} value={f.id}>
                {f.label}
              </option>
            ))}
          </select>
        </label>
        <label>
          Store (optional)
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)}>
            <option value="">Not sure</option>
            {mall.floors
              .find((f) => f.id === floorId)
              ?.stores.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
          </select>
        </label>
      </div>
      <label>
        When did you last see it? (optional)
        <input type="datetime-local" value={lastSeenAt} onChange={(e) => setLastSeenAt(e.target.value)} />
      </label>
      <p className="form-error" id="report-error" role="alert">
        {error}
      </p>
      <button className="primary-button full-width" type="submit">
        Save demo report <Icon name="arrow" />
      </button>
    </form>
  );
}

export function RecoveryFlow({
  item,
  checkpoint,
  floorLabel,
}: {
  item: FoundItem;
  checkpoint?: Checkpoint;
  floorLabel?: string;
}) {
  const [step, setStep] = useState(0);
  return (
    <div className="recovery-flow">
      <p className="modal-description">
        {item.title} · {checkpoint?.name ?? 'Recovery checkpoint'} · {floorLabel}
      </p>
      <ol className="flow-steps" aria-label="Recovery stages">
        {['Identify', 'Verify', 'Handoff'].map((label, index) => (
          <li key={label} aria-current={step === index ? 'step' : undefined}>
            <span>{step > index ? <Icon name="check" /> : index + 1}</span>
            {label}
          </li>
        ))}
      </ol>
      <div className="flow-content" aria-live="polite">
        {step === 0 ? (
          <>
            <span className="flow-hero">
              <Icon name="shield" />
            </span>
            <h3>Think this belongs to you?</h3>
            <p>
              Visit the checkpoint and speak with a staff member. They’ll ask for a private identifying detail
              or proof of ownership.
            </p>
            <p className="demo-callout">Simulation only. No claim is submitted and no item is reserved.</p>
            <button className="primary-button full-width" onClick={() => setStep(1)}>
              Try verification demo <Icon name="arrow" />
            </button>
          </>
        ) : step === 1 ? (
          <>
            <span className="flow-hero">
              <Icon name="search" />
            </span>
            <h3>Staff verify ownership privately</h3>
            <p>
              In a real recovery, staff compare details that aren’t shown on the public listing. This demo
              collects no evidence and performs no real verification.
            </p>
            <button className="primary-button full-width" onClick={() => setStep(2)}>
              Simulate staff approval <Icon name="arrow" />
            </button>
            <button className="back-button" onClick={() => setStep(0)}>
              Back to item
            </button>
          </>
        ) : (
          <>
            <span className="flow-hero success">
              <Icon name="check" />
            </span>
            <h3>Demo handoff complete</h3>
            <p>
              In the real flow, staff would confirm the handoff at {checkpoint?.name ?? 'the checkpoint'}{' '}
              before marking the item returned.
            </p>
            <p className="demo-callout">This was a simulation. The inventory status has not changed.</p>
            <button className="secondary-button full-width" onClick={() => setStep(0)}>
              Restart simulation
            </button>
          </>
        )}
      </div>
    </div>
  );
}
