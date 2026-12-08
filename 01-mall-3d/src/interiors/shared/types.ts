import type { Point } from '@never-lose-it/recovery-logic';
import type { AssetId } from '../../assets';
import type { PolygonFloor, PolygonStore } from '../../geometry';

export type DetailLevel = 'overview' | 'zoomed' | 'selected';

export type InteriorPropPlacement = {
  id: string;
  asset: AssetId;
  x: number;
  z: number;
  y?: number;
  rotationY?: number;
  scale?: number;
  tint?: string;
};

export type FloorInteriorProps = {
  floor: PolygonFloor;
  selectedStoreId?: string;
  detailLevel: DetailLevel;
  activeRoutePoints: Point[];
};

export type StoreInteriorProps = {
  store: PolygonStore;
  floor: PolygonFloor;
  detailLevel: DetailLevel;
  isSelected: boolean;
};
