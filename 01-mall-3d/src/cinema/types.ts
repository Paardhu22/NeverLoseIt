export type CinemaPoint3D = {
  x: number;
  y: number;
  z: number;
};

export type CinemaZoneId =
  | 'front-left'
  | 'front-right'
  | 'rear-left'
  | 'rear-right';

export type CinemaViewMode = 'perspective' | 'overhead' | 'seat';

export type CinemaZone = {
  id: CinemaZoneId;
  name: string;
  shortLabel: string;
  color: string;
  glowColor: string;
  checkpointId: string;
  rowStart: number;
  rowEnd: number;
  colStart: number;
  colEnd: number;
};

export type CinemaSeat = {
  id: string;
  label: string;
  row: number;
  rowLabel: string;
  col: number;
  seatNumber: number;
  zoneId: CinemaZoneId;
  checkpointId: string;
  position: CinemaPoint3D;
  block: 'left' | 'right';
};

export type CinemaCheckpoint = {
  id: string;
  name: string;
  shortName: string;
  zoneId: CinemaZoneId;
  corner: 'front-left' | 'front-right' | 'rear-left' | 'rear-right';
  position: CinemaPoint3D;
  color: string;
};

export type CinemaRoute = {
  seatId: string;
  checkpointId: string;
  zoneId: CinemaZoneId;
  points: CinemaPoint3D[];
  distanceMetres: number;
  instruction: string;
};

export type CinemaLayoutConfig = {
  venueId?: string;
  venueName?: string;
  floorId?: string;
  rows?: number;
  seatsPerRow?: number;
  seatPitch?: number;
  rowPitch?: number;
  rowRise?: number;
  centerAisleWidth?: number;
  sideAisleWidth?: number;
  seatIdPrefix?: string;
  checkpointIdPrefix?: string;
};

export type CinemaLayout = {
  venueId: string;
  venueName: string;
  floorId: string;
  rows: number;
  seatsPerRow: number;
  seatPitch: number;
  rowPitch: number;
  rowRise: number;
  centerAisleWidth: number;
  sideAisleWidth: number;
  hallWidth: number;
  hallDepth: number;
  screenZ: number;
  screenWidth: number;
  screenHeight: number;
  firstRowZ: number;
  frontCrossAisleZ: number;
  rearCrossAisleZ: number;
  leftAisleX: number;
  centerAisleX: number;
  rightAisleX: number;
  rearDeckY: number;
  zones: CinemaZone[];
  checkpoints: CinemaCheckpoint[];
  seats: CinemaSeat[];
};
