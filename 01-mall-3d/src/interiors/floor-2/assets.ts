// How Floor 2 uses the shared Kenney CC0 library (01-mall-3d/src/assets, owned by Antigravity). The catalog's default
// scales are tuned for the oversized food court, so here every model is fitted to a REAL target size instead.
// Mini Market models are untextured white and get tinted with the store's colours.
import { ASSET_CATALOG } from '../../assets';
import type { AssetId } from '../../assets';
import type { ItemKind } from './presets';

export type FitSpec = { url: string; fit: 'h' | 'w' | 'd' | 'contain'; size?: number; tint?: boolean };

const u = (id: AssetId): string => ASSET_CATALOG[id].url;

/** Items replaced wholesale by a shared model. Anything missing falls back to the procedural prop. */
export const FLOOR2_MODEL_SPECS: Partial<Record<ItemKind, FitSpec[]>> = {
  sofa: [{ url: u('loungeDesignSofa'), fit: 'w', size: 1.9, tint: true }],
  armchair: [{ url: u('loungeChair'), fit: 'w', size: 0.9, tint: true }],
  'coffee-table': [{ url: u('tableCoffeeGlass'), fit: 'w', size: 0.95 }],
  stool: [{ url: u('stoolBar'), fit: 'h', size: 0.65 }],
  'listening-chair': [{ url: u('loungeChair'), fit: 'w', size: 0.85, tint: true }],
  'shoe-bench': [{ url: u('benchCushionLow'), fit: 'w', size: 1.5, tint: true }],
  plant: [{ url: u('pottedPlant'), fit: 'h', size: 1.25 }, { url: u('plantSmall1'), fit: 'h', size: 0.95 }],
};

const ACCESSORY_URLS: Record<string, FitSpec> = {
  computerScreen: { url: u('computerScreen'), fit: 'h' }, laptop: { url: u('laptop'), fit: 'w' },
  lampFloor: { url: u('lampFloor'), fit: 'h' }, stoolBar: { url: u('stoolBar'), fit: 'h' },
  pottedPlant: { url: u('pottedPlant'), fit: 'h' }, cashRegisterSelf: { url: u('cashRegisterSelf'), fit: 'contain', tint: true },
};
export const accessorySpec = (asset: string): FitSpec | undefined => ACCESSORY_URLS[asset];
