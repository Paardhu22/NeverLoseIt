// Public API for @never-lose-it/mall-3d
// Preserves MallMap and MallMapProps shared contract; exports polygon-aware Lexus Mall
// floorplans, shared CC0 3D asset library, Floor 1 / Floor 2 / Floor 3 interiors,
// isolated 3D cinema, and Codex's Food Court module.

export { MallMap } from './MallMap';
export type { MallMapProps } from './MallMap';

export { MallLayoutBuilder } from './builder/MallLayoutBuilder';
export type { MallLayoutBuilderProps } from './builder/MallLayoutBuilder';

export {
  lexusMall,
  createLexusMall,
  LEXUS_FLOOR_BOUNDARY,
  LEXUS_CORRIDOR_ZONES,
  LEXUS_FLOOR_META,
  LEXUS_STORE_CATEGORIES,
  LEXUS_DEMO_ROUTE,
} from './lexusMall';
export type {
  FloorZoneRect,
  FloorVisualMeta,
  StoreCategoryVisual,
} from './lexusMall';

export {
  validateMallLayout,
  parseMallLayout,
  serializeMallLayout,
} from './validation';
export type {
  ValidationSeverity,
  MallValidationIssue,
  MallValidationResult,
  ParseMallResult,
} from './validation';

export {
  getStoreBounds,
  getPolygonBounds,
  getStorePolygon,
  getFloorBoundary,
  getPolygonArea,
  getPolygonVisualCenter,
  isPointInPolygon,
  isPointInsideBounds,
  isPointInsideStore,
  doBoundsOverlap,
  doPolygonsOverlapInterior,
  syncStoreRectFromPolygon,
  distance2D,
  distanceToSegment2D,
  distanceToPolygonBoundary,
  getStoreFacing,
  getStoreEntrancePoint,
  computePolylineLength,
  samplePolyline,
  cloneMall,
} from './geometry';
export type {
  PolygonStore,
  PolygonFloor,
  PolygonMall,
  Bounds2D,
  StoreFacing,
  PolylineSample,
} from './geometry';

// Shared CC0 3D Asset Library (Kenney Furniture Kit, Mini Market & Nature Kit)
export { ASSET_CATALOG, ASSET_LICENSES, ModelAsset, preloadMallAssets } from './assets';
export type { AssetId, AssetMeta, AssetPack, ModelAssetProps } from './assets';

// Shared Interior Helpers + Floor 1, Floor 2 & Floor 3 Architectural Interiors
export {
  CommonAreaProps,
  buildStoreLocalFrame,
  storeLocalToWorld,
  filterInsideStorePolygon,
  isClearConcoursePoint,
} from './interiors/shared';
export type {
  CommonAreaPropsConfig,
  StoreLocalFrame,
  DetailLevel,
  InteriorPropPlacement,
  FloorInteriorProps,
  StoreInteriorProps,
} from './interiors/shared';

export { Floor1Interiors, buildCategoryInteriorProps } from './interiors/floor-1';
export {
  Floor2Interiors,
  buildFloor2Layout,
  validateFloor2Layout,
  FLOOR2_STORE_PRESETS,
} from './interiors/floor-2';
export type {
  Floor2Detail,
  Floor2InteriorsProps,
  Floor2Layout,
  StoreInterior as Floor2StoreInterior,
} from './interiors/floor-2';
export { Floor3Interiors, buildFloor3BoutiqueProps } from './interiors/floor-3';

// Isolated 3D Cinema module (interior of f4-imax — Lexus IMAX Multiplex)
export {
  CinemaMap,
  IMAX_CINEMA_LAYOUT,
  createDefaultCinemaLayout,
  computeCinemaAisleRoute,
  computeCinemaPathLength,
  sampleCinemaPolyline,
} from './cinema';
export type {
  CinemaMapProps,
  CinemaPoint3D,
  CinemaZoneId,
  CinemaViewMode,
  CinemaZone,
  CinemaSeat,
  CinemaCheckpoint,
  CinemaRoute,
  CinemaLayoutConfig,
  CinemaLayout,
} from './cinema';

// Interactive 3D Food Court module (interior of f4-dining — owned by Codex)
export {
  FoodCourtMap,
  createFoodCourtLayout,
  foodCourtNavigation,
  getFoodCourtRoute,
} from './interiors/food-court';
export type {
  FoodCourtMapProps,
  FoodCourtAsset,
  FoodCourtAssets,
  FoodCourtLayout,
  FoodCourtRestaurant,
  FoodCourtSelection,
  FoodCourtTable,
  FoodCourtZone,
} from './interiors/food-court';
