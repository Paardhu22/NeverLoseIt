// Shared CC0 3D Asset Catalog for @never-lose-it/mall-3d
// Calibrated from measured GLB bounding boxes to true Lexus Mall metre scale.

import benchUrl from './models/furniture/bench.glb?url';
import benchCushionUrl from './models/furniture/benchCushion.glb?url';
import benchCushionLowUrl from './models/furniture/benchCushionLow.glb?url';
import bookcaseOpenUrl from './models/furniture/bookcaseOpen.glb?url';
import bookcaseOpenLowUrl from './models/furniture/bookcaseOpenLow.glb?url';
import chairModernUrl from './models/furniture/chairModernCushion.glb?url';
import chairRoundedUrl from './models/furniture/chairRounded.glb?url';
import coatRackUrl from './models/furniture/coatRackStanding.glb?url';
import computerScreenUrl from './models/furniture/computerScreen.glb?url';
import deskUrl from './models/furniture/desk.glb?url';
import deskCornerUrl from './models/furniture/deskCorner.glb?url';
import kitchenCabinetUrl from './models/furniture/kitchenCabinet.glb?url';
import lampFloorUrl from './models/furniture/lampRoundFloor.glb?url';
import laptopUrl from './models/furniture/laptop.glb?url';
import loungeChairUrl from './models/furniture/loungeChair.glb?url';
import loungeDesignChairUrl from './models/furniture/loungeDesignChair.glb?url';
import loungeDesignSofaUrl from './models/furniture/loungeDesignSofa.glb?url';
import loungeSofaUrl from './models/furniture/loungeSofa.glb?url';
import plantSmall1Url from './models/furniture/plantSmall1.glb?url';
import plantSmall2Url from './models/furniture/plantSmall2.glb?url';
import pottedPlantUrl from './models/furniture/pottedPlant.glb?url';
import rugRectangleUrl from './models/furniture/rugRectangle.glb?url';
import rugRoundUrl from './models/furniture/rugRound.glb?url';
import sideTableUrl from './models/furniture/sideTable.glb?url';
import speakerUrl from './models/furniture/speaker.glb?url';
import stoolBarUrl from './models/furniture/stoolBar.glb?url';
import tableUrl from './models/furniture/table.glb?url';
import tableCoffeeGlassUrl from './models/furniture/tableCoffeeGlass.glb?url';
import tableCoffeeSquareUrl from './models/furniture/tableCoffeeSquare.glb?url';
import tableRoundUrl from './models/furniture/tableRound.glb?url';
import televisionModernUrl from './models/furniture/televisionModern.glb?url';
import trashcanUrl from './models/furniture/trashcan.glb?url';

import cashRegisterUrl from './models/market/cash-register.glb?url';
import cashRegisterSelfUrl from './models/market/cash-register-self.glb?url';
import clothingRackUrl from './models/market/clothing-rack.glb?url';
import clothingTableUrl from './models/market/clothing-table.glb?url';
import displayBreadUrl from './models/market/display-bread.glb?url';
import displayCansUrl from './models/market/display-cans.glb?url';
import displayFlowersUrl from './models/market/display-flowers.glb?url';
import displaySmallUrl from './models/market/display-small.glb?url';
import mannequinUrl from './models/market/mannequin.glb?url';
import shelfBagsUrl from './models/market/shelf-bags.glb?url';
import shelfBoxesUrl from './models/market/shelf-boxes.glb?url';
import shelfEndUrl from './models/market/shelf-end.glb?url';
import shoppingBasketUrl from './models/market/shopping-basket.glb?url';

import bushUrl from './models/nature/plant_bush.glb?url';
import bushDetailedUrl from './models/nature/plant_bushDetailed.glb?url';
import bushSmallUrl from './models/nature/plant_bushSmall.glb?url';
import potLargeUrl from './models/nature/pot_large.glb?url';
import potSmallUrl from './models/nature/pot_small.glb?url';
import treeOakUrl from './models/nature/tree_oak.glb?url';
import treeSimpleUrl from './models/nature/tree_simple.glb?url';
import treeSmallUrl from './models/nature/tree_small.glb?url';

export type AssetPack = 'kenney-furniture' | 'kenney-mini-market' | 'kenney-nature';

export type AssetMeta = {
  url: string;
  pack: AssetPack;
  /** Calibrated uniform scale converting raw GLB units to real mall metres. */
  defaultScale: number;
  /** Approximate horizontal footprint radius (metres) for clearance checks. */
  footprintRadius: number;
  fallbackColor: string;
};

export const ASSET_CATALOG = {
  // Furniture Kit (raw models ~0.2m-1.1m -> scaled to realistic mall & Food Court dimensions)
  bench: { url: benchUrl, pack: 'kenney-furniture', defaultScale: 3.1, footprintRadius: 0.85, fallbackColor: '#c9a57d' },
  benchCushion: { url: benchCushionUrl, pack: 'kenney-furniture', defaultScale: 3.1, footprintRadius: 0.85, fallbackColor: '#d7c3ae' },
  benchCushionLow: { url: benchCushionLowUrl, pack: 'kenney-furniture', defaultScale: 3.6, footprintRadius: 0.9, fallbackColor: '#d7c3ae' },
  loungeSofa: { url: loungeSofaUrl, pack: 'kenney-furniture', defaultScale: 2.2, footprintRadius: 1.15, fallbackColor: '#d8c5f5' },
  loungeDesignSofa: { url: loungeDesignSofaUrl, pack: 'kenney-furniture', defaultScale: 2.15, footprintRadius: 1.2, fallbackColor: '#e2d6c8' },
  loungeChair: { url: loungeChairUrl, pack: 'kenney-furniture', defaultScale: 2.3, footprintRadius: 0.7, fallbackColor: '#f4bfd0' },
  loungeDesignChair: { url: loungeDesignChairUrl, pack: 'kenney-furniture', defaultScale: 2.1, footprintRadius: 0.75, fallbackColor: '#badaf7' },
  chairModern: { url: chairModernUrl, pack: 'kenney-furniture', defaultScale: 4.8, footprintRadius: 0.55, fallbackColor: '#d8d2c6' },
  chairRounded: { url: chairRoundedUrl, pack: 'kenney-furniture', defaultScale: 4.5, footprintRadius: 0.55, fallbackColor: '#f7cbb2' },
  stoolBar: { url: stoolBarUrl, pack: 'kenney-furniture', defaultScale: 2.4, footprintRadius: 0.45, fallbackColor: '#c9a57d' },

  table: { url: tableUrl, pack: 'kenney-furniture', defaultScale: 2.4, footprintRadius: 1.05, fallbackColor: '#d9c5ab' },
  tableRound: { url: tableRoundUrl, pack: 'kenney-furniture', defaultScale: 3.65, footprintRadius: 1.15, fallbackColor: '#e4d5c3' },
  tableCoffeeGlass: { url: tableCoffeeGlassUrl, pack: 'kenney-furniture', defaultScale: 2.3, footprintRadius: 0.8, fallbackColor: '#c9dfed' },
  tableCoffeeSquare: { url: tableCoffeeSquareUrl, pack: 'kenney-furniture', defaultScale: 2.5, footprintRadius: 0.75, fallbackColor: '#d8c5ae' },
  sideTable: { url: sideTableUrl, pack: 'kenney-furniture', defaultScale: 2.3, footprintRadius: 0.55, fallbackColor: '#dfd3c3' },
  desk: { url: deskUrl, pack: 'kenney-furniture', defaultScale: 2.4, footprintRadius: 0.95, fallbackColor: '#e6ded2' },
  deskCorner: { url: deskCornerUrl, pack: 'kenney-furniture', defaultScale: 2.2, footprintRadius: 1.1, fallbackColor: '#e6ded2' },
  kitchenCabinet: { url: kitchenCabinetUrl, pack: 'kenney-furniture', defaultScale: 2.45, footprintRadius: 0.9, fallbackColor: '#f2ece2' },
  bookcaseOpen: { url: bookcaseOpenUrl, pack: 'kenney-furniture', defaultScale: 1.75, footprintRadius: 0.7, fallbackColor: '#d5c1a8' },
  bookcaseOpenLow: { url: bookcaseOpenLowUrl, pack: 'kenney-furniture', defaultScale: 2.5, footprintRadius: 0.7, fallbackColor: '#d5c1a8' },
  coatRack: { url: coatRackUrl, pack: 'kenney-furniture', defaultScale: 1.85, footprintRadius: 0.45, fallbackColor: '#8c7a67' },
  lampFloor: { url: lampFloorUrl, pack: 'kenney-furniture', defaultScale: 1.65, footprintRadius: 0.4, fallbackColor: '#f7e1b8' },
  rugRound: { url: rugRoundUrl, pack: 'kenney-furniture', defaultScale: 2.6, footprintRadius: 1.25, fallbackColor: '#ede4d8' },
  rugRectangle: { url: rugRectangleUrl, pack: 'kenney-furniture', defaultScale: 2.1, footprintRadius: 1.4, fallbackColor: '#ede4d8' },
  trashcan: { url: trashcanUrl, pack: 'kenney-furniture', defaultScale: 2.1, footprintRadius: 0.35, fallbackColor: '#94a3b8' },

  computerScreen: { url: computerScreenUrl, pack: 'kenney-furniture', defaultScale: 1.25, footprintRadius: 0.35, fallbackColor: '#64748b' },
  laptop: { url: laptopUrl, pack: 'kenney-furniture', defaultScale: 1.05, footprintRadius: 0.35, fallbackColor: '#94a3b8' },
  televisionModern: { url: televisionModernUrl, pack: 'kenney-furniture', defaultScale: 1.9, footprintRadius: 0.65, fallbackColor: '#334155' },
  speaker: { url: speakerUrl, pack: 'kenney-furniture', defaultScale: 2.0, footprintRadius: 0.4, fallbackColor: '#475569' },
  pottedPlant: { url: pottedPlantUrl, pack: 'kenney-furniture', defaultScale: 2.35, footprintRadius: 0.55, fallbackColor: '#7eb18e' },
  plantSmall1: { url: plantSmall1Url, pack: 'kenney-furniture', defaultScale: 3.4, footprintRadius: 0.35, fallbackColor: '#87b896' },
  plantSmall2: { url: plantSmall2Url, pack: 'kenney-furniture', defaultScale: 3.4, footprintRadius: 0.35, fallbackColor: '#7aa98a' },

  // Mini Market (raw models ~0.6m-1.0m -> scaled cleanly to ~1.2m-1.6m cutaway height)
  clothingRack: { url: clothingRackUrl, pack: 'kenney-mini-market', defaultScale: 1.75, footprintRadius: 0.85, fallbackColor: '#f4bfd0' },
  clothingTable: { url: clothingTableUrl, pack: 'kenney-mini-market', defaultScale: 1.9, footprintRadius: 0.9, fallbackColor: '#eadac6' },
  mannequin: { url: mannequinUrl, pack: 'kenney-mini-market', defaultScale: 1.95, footprintRadius: 0.5, fallbackColor: '#f5efe6' },
  cashRegister: { url: cashRegisterUrl, pack: 'kenney-mini-market', defaultScale: 1.65, footprintRadius: 0.85, fallbackColor: '#cbd5e1' },
  cashRegisterSelf: { url: cashRegisterSelfUrl, pack: 'kenney-mini-market', defaultScale: 1.65, footprintRadius: 0.75, fallbackColor: '#cbd5e1' },
  shelfBags: { url: shelfBagsUrl, pack: 'kenney-mini-market', defaultScale: 1.65, footprintRadius: 0.85, fallbackColor: '#d8c5f5' },
  shelfBoxes: { url: shelfBoxesUrl, pack: 'kenney-mini-market', defaultScale: 1.45, footprintRadius: 0.85, fallbackColor: '#badaf7' },
  shelfEnd: { url: shelfEndUrl, pack: 'kenney-mini-market', defaultScale: 1.4, footprintRadius: 0.7, fallbackColor: '#bce5d0' },
  displaySmall: { url: displaySmallUrl, pack: 'kenney-mini-market', defaultScale: 1.7, footprintRadius: 0.65, fallbackColor: '#f7e1b8' },
  displayFlowers: { url: displayFlowersUrl, pack: 'kenney-mini-market', defaultScale: 2.6, footprintRadius: 0.8, fallbackColor: '#f4bfd0' },
  displayBread: { url: displayBreadUrl, pack: 'kenney-mini-market', defaultScale: 3.2, footprintRadius: 0.8, fallbackColor: '#f7cbb2' },
  displayCans: { url: displayCansUrl, pack: 'kenney-mini-market', defaultScale: 1.9, footprintRadius: 0.8, fallbackColor: '#b4e5ea' },
  shoppingBasket: { url: shoppingBasketUrl, pack: 'kenney-mini-market', defaultScale: 1.8, footprintRadius: 0.4, fallbackColor: '#c75c7c' },

  // Nature Kit (raw trees ~1.1m-1.5m -> scaled cleanly to ~2.1m-2.5m indoor atrium trees)
  treeOak: { url: treeOakUrl, pack: 'kenney-nature', defaultScale: 1.95, footprintRadius: 0.95, fallbackColor: '#7eb18e' },
  treeSimple: { url: treeSimpleUrl, pack: 'kenney-nature', defaultScale: 1.65, footprintRadius: 0.85, fallbackColor: '#88ba97' },
  treeSmall: { url: treeSmallUrl, pack: 'kenney-nature', defaultScale: 1.95, footprintRadius: 0.8, fallbackColor: '#7cb08d' },
  bush: { url: bushUrl, pack: 'kenney-nature', defaultScale: 2.3, footprintRadius: 0.65, fallbackColor: '#84b493' },
  bushDetailed: { url: bushDetailedUrl, pack: 'kenney-nature', defaultScale: 1.9, footprintRadius: 0.7, fallbackColor: '#78ab88' },
  bushSmall: { url: bushSmallUrl, pack: 'kenney-nature', defaultScale: 2.3, footprintRadius: 0.5, fallbackColor: '#8ec09e' },
  potLarge: { url: potLargeUrl, pack: 'kenney-nature', defaultScale: 2.2, footprintRadius: 0.75, fallbackColor: '#d9cfc2' },
  potSmall: { url: potSmallUrl, pack: 'kenney-nature', defaultScale: 2.1, footprintRadius: 0.45, fallbackColor: '#d9cfc2' },
} as const satisfies Record<string, AssetMeta>;

export type AssetId = keyof typeof ASSET_CATALOG;

export const ASSET_LICENSES = [
  {
    pack: 'Kenney Furniture Kit',
    url: 'https://kenney.nl/assets/furniture-kit',
    license: 'CC0 1.0 Universal',
    file: '01-mall-3d/src/assets/licenses/KENNEY_FURNITURE_KIT_CC0.txt',
  },
  {
    pack: 'Kenney Mini Market',
    url: 'https://kenney.nl/assets/mini-market',
    license: 'CC0 1.0 Universal',
    file: '01-mall-3d/src/assets/licenses/KENNEY_MINI_MARKET_CC0.txt',
  },
  {
    pack: 'Kenney Nature Kit (stylised vegetation alternative)',
    url: 'https://kenney.nl/assets/nature-kit',
    license: 'CC0 1.0 Universal',
    file: '01-mall-3d/src/assets/licenses/KENNEY_NATURE_KIT_CC0.txt',
  },
] as const;
