import type {
  CinemaCheckpoint,
  CinemaLayout,
  CinemaRoute,
  CinemaSeat,
  CinemaZoneId,
} from './types';

export type FallbackCinemaSvgProps = {
  layout: CinemaLayout;
  selectedSeatId?: string;
  selectedCheckpointId?: string;
  activeZoneId?: CinemaZoneId | null;
  route: CinemaRoute | null;
  onSeatSelect: (seat: CinemaSeat) => void;
  onCheckpointSelect: (checkpoint: CinemaCheckpoint) => void;
};

export function FallbackCinemaSvg({
  layout,
  selectedSeatId,
  selectedCheckpointId,
  activeZoneId,
  route,
  onSeatSelect,
  onCheckpointSelect,
}: FallbackCinemaSvgProps) {
  const halfW = layout.hallWidth / 2;
  const pad = 2;
  const zoneById = new Map(layout.zones.map((z) => [z.id, z]));

  return (
    <svg
      role="group"
      aria-label={`${layout.venueName} interactive seating map`}
      viewBox={`${-halfW - pad} ${-pad} ${layout.hallWidth + pad * 2} ${layout.hallDepth + pad * 2}`}
      style={{
        width: '100%',
        height: '100%',
        display: 'block',
        background: '#0b0e16',
      }}
    >
      {/* Hall floor */}
      <rect
        x={-halfW}
        y={0}
        width={layout.hallWidth}
        height={layout.hallDepth}
        rx={1}
        fill="#141824"
        stroke="#334155"
        strokeWidth={0.25}
      />

      {/* Curved IMAX screen indicator */}
      <path
        d={`M ${-layout.screenWidth / 2} ${layout.screenZ + 0.8} Q 0 ${layout.screenZ - 0.5} ${layout.screenWidth / 2} ${layout.screenZ + 0.8}`}
        fill="none"
        stroke="#7dd3fc"
        strokeWidth={0.5}
        strokeLinecap="round"
      />
      <text
        x={0}
        y={layout.screenZ + 2.2}
        fill="#94a3b8"
        fontSize={1.1}
        fontWeight={700}
        textAnchor="middle"
      >
        IMAX SCREEN
      </text>

      {/* Seats */}
      {layout.seats.map((seat) => {
        const zone = zoneById.get(seat.zoneId);
        const isSelected = seat.id === selectedSeatId;
        const inZone = activeZoneId === seat.zoneId;
        const opacity = activeZoneId && !inZone && !isSelected ? 0.35 : 0.95;
        return (
          <rect
            key={seat.id}
            role="button"
            tabIndex={0}
            aria-pressed={isSelected}
            aria-label={`Seat ${seat.label}`}
            x={seat.position.x - 0.38}
            y={seat.position.z - 0.38}
            width={0.76}
            height={0.76}
            rx={0.16}
            fill={isSelected ? '#ffffff' : zone?.color ?? '#6366f1'}
            fillOpacity={opacity}
            stroke={isSelected ? zone?.glowColor ?? '#ffffff' : '#0f172a'}
            strokeWidth={isSelected ? 0.2 : 0.08}
            style={{ cursor: 'pointer' }}
            onClick={() => onSeatSelect(seat)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onSeatSelect(seat);
              }
            }}
          />
        );
      })}

      {/* Animated aisle route */}
      {route && route.points.length >= 2 && (
        <polyline
          points={route.points.map((p) => `${p.x},${p.z}`).join(' ')}
          fill="none"
          stroke={zoneById.get(route.zoneId)?.glowColor ?? '#38bdf8'}
          strokeWidth={0.42}
          strokeDasharray="0.9 0.55"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      )}

      {/* Corner checkpoints */}
      {layout.checkpoints.map((cp) => {
        const isActive =
          cp.id === selectedCheckpointId || cp.id === route?.checkpointId;
        return (
          <g
            key={cp.id}
            role="button"
            tabIndex={0}
            aria-pressed={isActive}
            aria-label={cp.name}
            style={{ cursor: 'pointer' }}
            onClick={() => onCheckpointSelect(cp)}
            onKeyDown={event => {
              if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                onCheckpointSelect(cp);
              }
            }}
          >
            <circle
              cx={cp.position.x}
              cy={cp.position.z}
              r={isActive ? 1.25 : 0.95}
              fill={cp.color}
              fillOpacity={0.28}
              stroke={cp.color}
              strokeWidth={0.25}
            />
            <circle cx={cp.position.x} cy={cp.position.z} r={0.45} fill={cp.color} />
          </g>
        );
      })}
    </svg>
  );
}
