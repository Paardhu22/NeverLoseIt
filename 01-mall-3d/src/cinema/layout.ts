import type {
  CinemaCheckpoint,
  CinemaLayout,
  CinemaLayoutConfig,
  CinemaPoint3D,
  CinemaRoute,
  CinemaSeat,
  CinemaZone,
  CinemaZoneId,
} from './types';

function rowIndexToLabel(index: number): string {
  // A..Z, then AA..AZ for unusually large auditoriums
  if (index < 26) return String.fromCharCode(65 + index);
  const first = String.fromCharCode(65 + Math.floor(index / 26) - 1);
  const second = String.fromCharCode(65 + (index % 26));
  return `${first}${second}`;
}

function dist3D(a: CinemaPoint3D, b: CinemaPoint3D): number {
  return Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
}

export function computeCinemaPathLength(points: CinemaPoint3D[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i += 1) {
    total += dist3D(points[i - 1], points[i]);
  }
  return total;
}

export function sampleCinemaPolyline(
  points: CinemaPoint3D[],
  t: number,
): { point: CinemaPoint3D; yaw: number } {
  if (points.length === 0) {
    return { point: { x: 0, y: 0, z: 0 }, yaw: 0 };
  }
  if (points.length === 1) {
    return { point: { ...points[0] }, yaw: 0 };
  }
  const clamped = Math.min(Math.max(t, 0), 1);
  const total = computeCinemaPathLength(points);
  if (total <= 1e-6) {
    return { point: { ...points[0] }, yaw: 0 };
  }

  const target = clamped * total;
  let acc = 0;
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1];
    const b = points[i];
    const len = dist3D(a, b);
    if (acc + len >= target || i === points.length - 1) {
      const local = len > 1e-6 ? Math.min(Math.max((target - acc) / len, 0), 1) : 0;
      return {
        point: {
          x: a.x + (b.x - a.x) * local,
          y: a.y + (b.y - a.y) * local,
          z: a.z + (b.z - a.z) * local,
        },
        yaw: Math.atan2(b.x - a.x, b.z - a.z),
      };
    }
    acc += len;
  }

  const last = points[points.length - 1];
  const prev = points[points.length - 2];
  return {
    point: { ...last },
    yaw: Math.atan2(last.x - prev.x, last.z - prev.z),
  };
}

/**
 * Generates a configurable 3D cinema auditorium layout for Lexus IMAX Multiplex (f4-imax).
 * Defaults: 12 rows x 16 seats/row, stadium raking, 4 colour-coded recovery zones,
 * and 4 corner Lost & Found checkpoints placed clear of walkable aisles and exits.
 */
export function createDefaultCinemaLayout(
  config: CinemaLayoutConfig = {},
): CinemaLayout {
  const venueId = config.venueId ?? 'f4-imax';
  const venueName = config.venueName ?? 'Lexus IMAX Multiplex';
  const floorId = config.floorId ?? 'f4';
  const rows = Math.max(4, Math.min(26, Math.round(config.rows ?? 12)));
  const seatsPerRow = Math.max(4, Math.min(28, Math.round(config.seatsPerRow ?? 16)));
  const seatPitch = config.seatPitch ?? 1.04;
  const rowPitch = config.rowPitch ?? 1.62;
  const rowRise = config.rowRise ?? 0.42;
  const centerAisleWidth = config.centerAisleWidth ?? 2.1;
  const sideAisleWidth = config.sideAisleWidth ?? 2.2;
  const seatIdPrefix = config.seatIdPrefix ?? venueId;
  const checkpointIdPrefix = config.checkpointIdPrefix ?? `${venueId}-cp`;

  const leftBlockCount = Math.floor(seatsPerRow / 2);
  const rightBlockCount = seatsPerRow - leftBlockCount;
  const frontRowSplit = Math.floor(rows / 2);

  const halfSeatingSpan =
    centerAisleWidth / 2 + Math.max(leftBlockCount, rightBlockCount) * seatPitch;
  const leftAisleX = -(halfSeatingSpan + sideAisleWidth * 0.55);
  const rightAisleX = halfSeatingSpan + sideAisleWidth * 0.55;
  const centerAisleX = 0;

  const screenZ = 1.4;
  const frontCrossAisleZ = 5.4;
  const firstRowZ = 7.5;
  const lastRowZ = firstRowZ + (rows - 1) * rowPitch;
  const rearCrossAisleZ = lastRowZ + 2.3;
  const rearDeckY = rows * rowRise;

  const hallWidth = Math.max((halfSeatingSpan + sideAisleWidth + 2.6) * 2, 24);
  const hallDepth = rearCrossAisleZ + 3.4;
  const screenWidth = Math.min(hallWidth - 5.2, 22.5);
  const screenHeight = Math.min(screenWidth * 0.44, 9.6);

  const zones: CinemaZone[] = [
    {
      id: 'front-left',
      name: 'Front-Left Recovery Zone',
      shortLabel: 'Front-Left',
      color: '#22d3ee',
      glowColor: '#67e8f9',
      checkpointId: `${checkpointIdPrefix}-fl`,
      rowStart: 0,
      rowEnd: frontRowSplit - 1,
      colStart: 0,
      colEnd: leftBlockCount - 1,
    },
    {
      id: 'front-right',
      name: 'Front-Right Recovery Zone',
      shortLabel: 'Front-Right',
      color: '#a78bfa',
      glowColor: '#c4b5fd',
      checkpointId: `${checkpointIdPrefix}-fr`,
      rowStart: 0,
      rowEnd: frontRowSplit - 1,
      colStart: leftBlockCount,
      colEnd: seatsPerRow - 1,
    },
    {
      id: 'rear-left',
      name: 'Rear-Left Recovery Zone',
      shortLabel: 'Rear-Left',
      color: '#f59e0b',
      glowColor: '#fcd34d',
      checkpointId: `${checkpointIdPrefix}-rl`,
      rowStart: frontRowSplit,
      rowEnd: rows - 1,
      colStart: 0,
      colEnd: leftBlockCount - 1,
    },
    {
      id: 'rear-right',
      name: 'Rear-Right Recovery Zone',
      shortLabel: 'Rear-Right',
      color: '#10b981',
      glowColor: '#6ee7b7',
      checkpointId: `${checkpointIdPrefix}-rr`,
      rowStart: frontRowSplit,
      rowEnd: rows - 1,
      colStart: leftBlockCount,
      colEnd: seatsPerRow - 1,
    },
  ];

  // Corner Lost & Found checkpoints placed in dedicated corner bays,
  // clear of side aisles (leftAisleX / rightAisleX), cross-aisles, and side exit doors.
  const cornerX = Math.abs(leftAisleX) + 1.55;
  const frontCornerZ = frontCrossAisleZ - 2.05;
  const rearCornerZ = rearCrossAisleZ + 1.7;

  const checkpoints: CinemaCheckpoint[] = [
    {
      id: `${checkpointIdPrefix}-fl`,
      name: 'Front-Left Lost & Found',
      shortName: 'CP Front-Left',
      zoneId: 'front-left',
      corner: 'front-left',
      position: { x: -cornerX, y: 0, z: frontCornerZ },
      color: '#22d3ee',
    },
    {
      id: `${checkpointIdPrefix}-fr`,
      name: 'Front-Right Lost & Found',
      shortName: 'CP Front-Right',
      zoneId: 'front-right',
      corner: 'front-right',
      position: { x: cornerX, y: 0, z: frontCornerZ },
      color: '#a78bfa',
    },
    {
      id: `${checkpointIdPrefix}-rl`,
      name: 'Rear-Left Lost & Found',
      shortName: 'CP Rear-Left',
      zoneId: 'rear-left',
      corner: 'rear-left',
      position: { x: -cornerX, y: rearDeckY, z: rearCornerZ },
      color: '#f59e0b',
    },
    {
      id: `${checkpointIdPrefix}-rr`,
      name: 'Rear-Right Lost & Found',
      shortName: 'CP Rear-Right',
      zoneId: 'rear-right',
      corner: 'rear-right',
      position: { x: cornerX, y: rearDeckY, z: rearCornerZ },
      color: '#10b981',
    },
  ];

  const zoneById = new Map<CinemaZoneId, CinemaZone>(
    zones.map((z) => [z.id, z]),
  );

  const seats: CinemaSeat[] = [];
  for (let row = 0; row < rows; row += 1) {
    const rowLabel = rowIndexToLabel(row);
    const z = firstRowZ + row * rowPitch;
    const y = row * rowRise;
    const isFront = row < frontRowSplit;

    for (let col = 0; col < seatsPerRow; col += 1) {
      const isLeft = col < leftBlockCount;
      const x = isLeft
        ? -(centerAisleWidth / 2 + (leftBlockCount - col - 0.5) * seatPitch)
        : centerAisleWidth / 2 + (col - leftBlockCount + 0.5) * seatPitch;

      const zoneId: CinemaZoneId = isFront
        ? isLeft
          ? 'front-left'
          : 'front-right'
        : isLeft
          ? 'rear-left'
          : 'rear-right';
      const zone = zoneById.get(zoneId)!;
      const seatNumber = col + 1;
      const padded = String(seatNumber).padStart(2, '0');

      seats.push({
        id: `${seatIdPrefix}-${rowLabel}${padded}`,
        label: `${rowLabel}${seatNumber}`,
        row,
        rowLabel,
        col,
        seatNumber,
        zoneId,
        checkpointId: zone.checkpointId,
        position: { x, y, z },
        block: isLeft ? 'left' : 'right',
      });
    }
  }

  return {
    venueId,
    venueName,
    floorId,
    rows,
    seatsPerRow,
    seatPitch,
    rowPitch,
    rowRise,
    centerAisleWidth,
    sideAisleWidth,
    hallWidth,
    hallDepth,
    screenZ,
    screenWidth,
    screenHeight,
    firstRowZ,
    frontCrossAisleZ,
    rearCrossAisleZ,
    leftAisleX,
    centerAisleX,
    rightAisleX,
    rearDeckY,
    zones,
    checkpoints,
    seats,
  };
}

/**
 * Computes a 100% walkable aisle route from a selected seat to a target corner checkpoint.
 * Exits laterally along the seat's own row legroom lane to an adjacent vertical aisle
 * (side aisle or center aisle — never crossing through other seat blocks), follows the
 * stepped aisle to the front or rear cross-aisle, and arrives at the checkpoint.
 */
export function computeCinemaAisleRoute(
  layout: CinemaLayout,
  seatId: string,
  overrideCheckpointId?: string,
): CinemaRoute | null {
  const seat = layout.seats.find((s) => s.id === seatId);
  if (!seat) return null;

  const checkpointId = overrideCheckpointId ?? seat.checkpointId;
  const checkpoint = layout.checkpoints.find((c) => c.id === checkpointId);
  if (!checkpoint) return null;

  const isTargetFront =
    checkpoint.corner === 'front-left' || checkpoint.corner === 'front-right';
  const crossZ = isTargetFront ? layout.frontCrossAisleZ : layout.rearCrossAisleZ;
  const crossY = isTargetFront ? 0 : layout.rearDeckY;

  // Row walkway lane directly in front of the seat knees
  const rowLaneZ = seat.position.z - layout.rowPitch * 0.38;
  const seatY = seat.position.y;

  // Only allow exiting to vertical aisles directly bordering this seat's block
  const candidateAisles: Array<{ x: number; name: string }> =
    seat.block === 'left'
      ? [
          { x: layout.leftAisleX, name: 'Left Aisle' },
          { x: layout.centerAisleX, name: 'Center Aisle' },
        ]
      : [
          { x: layout.rightAisleX, name: 'Right Aisle' },
          { x: layout.centerAisleX, name: 'Center Aisle' },
        ];

  let bestPoints: CinemaPoint3D[] = [];
  let bestDist = Infinity;
  let bestAisleName = 'Side Aisle';

  for (const aisle of candidateAisles) {
    const pts: CinemaPoint3D[] = [
      { x: seat.position.x, y: seatY, z: rowLaneZ },
      { x: aisle.x, y: seatY, z: rowLaneZ },
    ];

    // Step smoothly along the stadium-raked vertical aisle
    const targetRow = isTargetFront ? 0 : layout.rows - 1;
    const stepDir = targetRow >= seat.row ? 1 : -1;
    for (let r = seat.row; r !== targetRow + stepDir; r += stepDir) {
      const z = layout.firstRowZ + r * layout.rowPitch - layout.rowPitch * 0.38;
      const y = r * layout.rowRise;
      const prev = pts[pts.length - 1];
      if (Math.abs(z - prev.z) > 0.05 || Math.abs(y - prev.y) > 0.05) {
        pts.push({ x: aisle.x, y, z });
      }
    }

    // Step onto front or rear cross-aisle
    pts.push({ x: aisle.x, y: crossY, z: crossZ });

    // Walk along cross-aisle to corner checkpoint entrance, then to checkpoint
    const entryX =
      checkpoint.corner === 'front-left' || checkpoint.corner === 'rear-left'
        ? layout.leftAisleX
        : layout.rightAisleX;
    if (Math.abs(entryX - aisle.x) > 0.2) {
      pts.push({ x: entryX, y: crossY, z: crossZ });
    }
    pts.push({ x: checkpoint.position.x, y: crossY, z: crossZ });
    pts.push({ ...checkpoint.position });

    const len = computeCinemaPathLength(pts);
    if (len < bestDist) {
      bestDist = len;
      bestPoints = pts;
      bestAisleName = aisle.name;
    }
  }

  const direction = isTargetFront ? 'down' : 'up';
  const crossName = isTargetFront ? 'Front Promenade' : 'Rear Concourse';

  return {
    seatId: seat.id,
    checkpointId: checkpoint.id,
    zoneId: seat.zoneId,
    points: bestPoints,
    distanceMetres: Math.round(bestDist * 10) / 10,
    instruction: `Exit Row ${seat.rowLabel} to the ${bestAisleName}, walk ${direction} to the ${crossName}, and proceed to ${checkpoint.name}.`,
  };
}

export const IMAX_CINEMA_LAYOUT: CinemaLayout = createDefaultCinemaLayout();
