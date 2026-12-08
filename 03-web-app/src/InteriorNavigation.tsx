import { useEffect, useRef, useState } from 'react';
import type { CinemaCheckpoint, CinemaLayout, CinemaSeat } from '@never-lose-it/mall-3d';
import type { Floor } from '@never-lose-it/recovery-logic';

export function InteriorNavigation({
  name,
  floors,
  venueFloorId,
  onExit,
  onFloor,
}: {
  name: string;
  floors: Floor[];
  venueFloorId: string;
  onExit: () => void;
  onFloor: (id: string) => void;
}) {
  const floor = floors.find((value) => value.id === venueFloorId);
  return (
    <nav className="interior-navigation" aria-label={`${name} exit and mall floors`}>
      <button
        className="interior-back"
        onClick={onExit}
        aria-label={`Back to mall · Return to ${floor?.label ?? 'venue floor'}`}
      >
        ← Back to {floor?.label ?? 'mall'}
      </button>
      <span>{name}</span>
      <label>
        <span className="sr-only">Switch directly to another mall floor</span>
        <select value="" onChange={(event) => onFloor(event.target.value)}>
          <option value="" disabled>
            Switch floor
          </option>
          {floors.map((value) => (
            <option key={value.id} value={value.id}>
              {value.label}
            </option>
          ))}
        </select>
      </label>
    </nav>
  );
}
export function CinemaDirectory({
  layout,
  selectedSeatId,
  selectedPointId,
  onSeat,
  onPoint,
}: {
  layout: CinemaLayout;
  selectedSeatId?: string;
  selectedPointId?: string;
  onSeat: (seat: CinemaSeat, point: CinemaCheckpoint) => void;
  onPoint: (point: CinemaCheckpoint) => void;
}) {
  const rows = [...new Set(layout.seats.map((seat) => seat.rowLabel))];
  const [row, setRow] = useState(rows[0] ?? '');
  const directory = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const seat = layout.seats.find((value) => value.id === selectedSeatId);
    if (seat) setRow(seat.rowLabel);
  }, [selectedSeatId, layout]);
  function closeDirectory() {
    if (directory.current) {
      directory.current.open = false;
      directory.current.querySelector<HTMLElement>('summary')?.focus();
    }
  }
  return (
    <details ref={directory} className="cinema-accessible-directory">
      <summary>
        {selectedSeatId
          ? `Seat ${layout.seats.find((value) => value.id === selectedSeatId)?.label ?? 'selected'}`
          : selectedPointId
            ? layout.checkpoints.find((value) => value.id === selectedPointId)?.name
            : 'Choose a seat or search zone'}
      </summary>
      <label>
        Seat row
        <select value={row} onChange={(event) => setRow(event.target.value)}>
          {rows.map((value) => (
            <option key={value} value={value}>
              Row {value}
            </option>
          ))}
        </select>
      </label>
      <div className="cinema-seat-buttons" role="group" aria-label={`Seats in row ${row}`}>
        {layout.seats
          .filter((seat) => seat.rowLabel === row)
          .map((seat) => (
            <button
              key={seat.id}
              aria-pressed={selectedSeatId === seat.id}
              onClick={() => {
                const point = layout.checkpoints.find((value) => value.id === seat.checkpointId);
                if (point) {
                  onSeat(seat, point);
                  closeDirectory();
                }
              }}
            >
              {seat.label}
            </button>
          ))}
      </div>
      <p>Interior search zones</p>
      {layout.checkpoints.map((point) => (
        <button
          className="cinema-zone-button"
          key={point.id}
          aria-pressed={selectedPointId === point.id}
          onClick={() => {
            onPoint(point);
            closeDirectory();
          }}
        >
          {point.name}
        </button>
      ))}
      <small>Search zones identify where to look. Staff collect items at mall recovery checkpoints.</small>
    </details>
  );
}
