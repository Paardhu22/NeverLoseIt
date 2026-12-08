// Procedural props as plain data (no three.js): each item kind becomes a list of simple solids in the item's local
// frame (origin = centre of its footprint on the floor, +Z = front). Merged into a few meshes by merge.ts.
import type { Identity, ItemKind } from './presets';
import type { Item } from './layout';

export type Part = {
  s: 'box' | 'cyl' | 'sphere' | 'cone';
  x: number; y: number; z: number; // centre
  a: number; b: number; c: number; // box: w,h,d | cyl/cone: radius,height,- | sphere: radius
  col: string;
  fx?: 'glow' | 'glass';
  ry?: number;
  segments?: number;
};

export function shade(hex: string, f: number): string {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(f >= 0 ? v + (255 - v) * f : v * (1 + f))));
  return `#${[(n >> 16) & 255, (n >> 8) & 255, n & 255].map(ch).map(v => v.toString(16).padStart(2, '0')).join('')}`;
}

const WOOD = '#d9c4a5';
const DARK = '#2a2f3a';
const STEEL = '#c9ced6';
const WHITE = '#fbfaf7';
const GREEN = ['#7fae8a', '#9cc49a', '#6c9c7d'];

export function partsFor(item: Item, id: Identity): Part[] {
  const { w: W, d: D, h: H } = item;
  const out: Part[] = [];
  const box = (x: number, y0: number, z: number, w: number, h: number, d: number, col: string, fx?: Part['fx']) => out.push({ s: 'box', x, y: y0 + h / 2, z, a: w, b: h, c: d, col, ...(fx ? { fx } : {}) });
  const cyl = (x: number, y0: number, z: number, r: number, h: number, col: string, seg = 14) => out.push({ s: 'cyl', x, y: y0 + h / 2, z, a: r, b: h, c: r, col, segments: seg });
  const ball = (x: number, y: number, z: number, r: number, col: string) => out.push({ s: 'sphere', x, y, z, a: r, b: r, c: r, col });
  const cone = (x: number, y0: number, z: number, r: number, h: number, col: string, seg = 10, ry = 0) => out.push({ s: 'cone', x, y: y0 + h / 2, z, a: r, b: h, c: r, col, segments: seg, ry });
  const g = (i: number) => id.goods[(item.tint + i) % id.goods.length]!;
  const legs = (w: number, d: number, h: number, t: number, col: string, inset = 0.08) => {
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(sx * (w / 2 - inset), 0, sz * (d / 2 - inset), t, h, t, col);
  };
  const shelves = (levels: number[], depth = D * 0.9, product = true, rows = Math.max(2, Math.floor(W / 0.3))) => {
    box(0, 0, -D / 2 + 0.02, W, H, 0.04, shade(id.body, -0.06));
    box(-W / 2 + 0.02, 0, 0, 0.04, H, D, id.body);
    box(W / 2 - 0.02, 0, 0, 0.04, H, D, id.body);
    levels.forEach((y, li) => {
      box(0, y, 0, W, 0.04, depth, id.body);
      if (!product) return;
      for (let i = 0; i < rows; i++) {
        const x = -W / 2 + 0.2 + (i * (W - 0.4)) / Math.max(1, rows - 1);
        const hh = 0.14 + ((i * 7 + li * 3) % 4) * 0.04;
        box(x, y + 0.04, -D * 0.1, Math.min(0.22, W / rows - 0.04), hh, D * 0.55, g(i + li));
      }
    });
  };

  switch (item.kind as ItemKind) {
    case 'display-table': {
      box(0, H - 0.06, 0, W, 0.06, D, WHITE); legs(W, D, H - 0.06, 0.06, STEEL);
      box(0, H - 0.1, 0, W * 0.9, 0.04, D * 0.9, id.accent);
      for (let i = 0; i < 3; i++) { // laptops / tablets
        const x = (i - 1) * (W / 3.1);
        box(x, H, 0.12, 0.34, 0.015, 0.24, STEEL); box(x, H, -0.04, 0.34, 0.22, 0.012, DARK); box(x, H + 0.02, -0.032, 0.3, 0.18, 0.004, g(i), 'glow');
      }
      break;
    }
    case 'device-stand': {
      cyl(0, 0, 0, 0.2, 0.06, STEEL); cyl(0, 0.06, 0, 0.05, H - 0.3, STEEL); box(0, H - 0.26, 0, 0.42, 0.03, 0.3, WHITE);
      box(0, H - 0.23, 0.05, 0.22, 0.012, 0.15, DARK); box(0, H - 0.23, -0.06, 0.26, 0.2, 0.012, DARK); box(0, H - 0.21, -0.052, 0.23, 0.17, 0.004, g(0), 'glow');
      break;
    }
    case 'wall-shelf': shelves([0.3, 0.72, 1.12, 1.52, 1.92].filter(y => y < H)); break;
    case 'tv-wall': {
      box(0, 0, 0, W, 0.32, D + 0.25, id.body); box(0, 0.32, -D / 2 + 0.02, W, H - 0.32, 0.04, DARK);
      const n = Math.max(2, Math.round(W / 1.0));
      for (let i = 0; i < n; i++) box(-W / 2 + (W / n) * (i + 0.5), 0.5, D / 2 - 0.01, W / n - 0.1, H - 0.7, 0.03, g(i), 'glow');
      break;
    }
    case 'speaker-plinth': {
      box(0, 0, 0, W, 0.45, D, WHITE); cyl(0, 0.45, 0, 0.22, 0.6, DARK, 18); ball(0, 1.12, 0, 0.1, id.accent); cyl(0, 0.78, 0.18, 0.07, 0.03, STEEL, 12);
      break;
    }
    case 'listening-chair': {
      box(0, 0.28, 0, W * 0.78, 0.14, D * 0.78, g(0)); box(0, 0.42, -D * 0.34, W * 0.78, 0.5, 0.14, g(0)); legs(W * 0.78, D * 0.78, 0.28, 0.05, DARK, 0.06);
      box(-W * 0.4, 0.42, 0, 0.08, 0.22, D * 0.7, shade(g(0), -0.12)); box(W * 0.4, 0.42, 0, 0.08, 0.22, D * 0.7, shade(g(0), -0.12));
      break;
    }
    case 'shoe-wall': {
      shelves([0.35, 0.8, 1.25, 1.7].filter(y => y < H), D * 0.9, false);
      const per = Math.floor(W / 0.34);
      [0.35, 0.8, 1.25, 1.7].forEach((y, li) => { if (y >= H) return; for (let i = 0; i < per; i++) {
        const x = -W / 2 + 0.25 + (i * (W - 0.5)) / Math.max(1, per - 1);
        box(x, y + 0.04, 0, 0.14, 0.04, 0.27, WHITE); box(x, y + 0.08, 0.02, 0.13, 0.1, 0.2, g(i + li)); box(x, y + 0.08, 0.12, 0.12, 0.07, 0.07, shade(g(i + li), 0.2));
      } });
      break;
    }
    case 'shoe-bench': {
      box(0, H - 0.08, 0, W, 0.08, D, WOOD); box(-W / 2 + 0.1, 0, 0, 0.08, H - 0.08, D * 0.8, id.accent); box(W / 2 - 0.1, 0, 0, 0.08, H - 0.08, D * 0.8, id.accent);
      for (let i = 0; i < 3; i++) { box(-W * 0.3 + i * W * 0.3, H, -0.05, 0.32, 0.12, 0.2, g(i)); }
      box(W * 0.38, H, 0.05, 0.12, 0.08, 0.27, g(3));
      break;
    }
    case 'apparel-rack': {
      cyl(0, 0, 0, 0.04, H, STEEL, 8); box(0, 0, 0, W * 0.6, 0.04, D * 0.6, STEEL); box(0, H - 0.05, 0, W, 0.03, 0.03, STEEL);
      const n = Math.floor(W / 0.16);
      for (let i = 0; i < n; i++) { const x = -W / 2 + 0.1 + (i * (W - 0.2)) / Math.max(1, n - 1); box(x, 0.65, 0, 0.07, 0.85, 0.42, g(i)); }
      break;
    }
    case 'counter': {
      box(0, 0, 0, W, H - 0.05, D, id.body); box(0, H - 0.05, 0, W + 0.06, 0.05, D + 0.06, WHITE); box(0, 0.12, D / 2 + 0.002, W * 0.94, 0.4, 0.012, id.accent);
      box(W * 0.22, H, 0, 0.36, 0.04, 0.3, DARK); box(W * 0.22, H + 0.04, -0.08, 0.3, 0.22, 0.02, DARK); box(W * 0.22, H + 0.06, -0.068, 0.26, 0.17, 0.004, id.accent, 'glow');
      box(-W * 0.25, H, 0, 0.28, 0.12, 0.2, g(0)); box(-W * 0.12, H, 0.05, 0.16, 0.08, 0.14, g(1));
      break;
    }
    case 'sofa': {
      const c = shade(id.accent, 0.35);
      box(0, 0.12, 0, W, 0.28, D, c); box(0, 0.4, -D / 2 + 0.14, W, 0.4, 0.28, shade(c, -0.08)); box(-W / 2 + 0.1, 0.4, 0, 0.2, 0.22, D, shade(c, -0.12)); box(W / 2 - 0.1, 0.4, 0, 0.2, 0.22, D, shade(c, -0.12));
      box(0, 0.4, 0.05, W - 0.4, 0.12, D - 0.35, shade(c, 0.12)); legs(W, D, 0.12, 0.06, DARK, 0.1);
      break;
    }
    case 'armchair': {
      const c = shade(id.accent, 0.5);
      box(0, 0.1, 0, W, 0.28, D, c); box(0, 0.38, -D / 2 + 0.12, W, 0.42, 0.24, shade(c, -0.08)); box(-W / 2 + 0.07, 0.38, 0, 0.14, 0.2, D, shade(c, -0.12)); box(W / 2 - 0.07, 0.38, 0, 0.14, 0.2, D, shade(c, -0.12));
      legs(W, D, 0.1, 0.05, DARK, 0.08);
      break;
    }
    case 'coffee-table': { box(0, H - 0.05, 0, W, 0.05, D, WOOD); legs(W, D, H - 0.05, 0.05, DARK, 0.07); box(0.1, H, 0.05, 0.2, 0.03, 0.14, g(0)); break; }
    case 'stool': { cyl(0, H - 0.05, 0, W / 2, 0.05, WOOD, 14); cyl(0, 0, 0, 0.03, H - 0.05, STEEL, 8); cyl(0, 0, 0, W / 2 - 0.05, 0.03, STEEL, 14); break; }
    case 'cafe-table': {
      cyl(0, H - 0.04, 0, W / 2, 0.04, WHITE, 20); cyl(0, 0, 0, 0.04, H - 0.04, STEEL, 8); cyl(0, 0, 0, W / 3, 0.03, STEEL, 16);
      cyl(0.15, H, 0.05, 0.045, 0.09, g(0), 10); cyl(-0.12, H, -0.08, 0.045, 0.09, g(1), 10);
      for (const [sx, sz] of [[0.62, 0], [-0.62, 0]] as const) { cyl(sx, 0.36, sz, 0.2, 0.05, id.accent, 12); cyl(sx, 0, sz, 0.025, 0.36, STEEL, 6); }
      break;
    }
    case 'plant': {
      cyl(0, 0, 0, 0.2, 0.34, '#d6a98a', 14); cyl(0, 0.34, 0, 0.17, 0.02, '#6b5a48', 12);
      ball(0, 0.78, 0, 0.3, GREEN[0]!); ball(0.14, 1.0, 0.06, 0.22, GREEN[1]!); ball(-0.13, 0.92, -0.08, 0.2, GREEN[2]!); cone(0, 1.0, 0, 0.12, 0.3, GREEN[1]!, 6);
      break;
    }
    case 'bookcase': {
      box(0, 0, -D / 2 + 0.02, W, H, 0.04, shade(id.body, -0.1)); box(-W / 2 + 0.02, 0, 0, 0.04, H, D, id.body); box(W / 2 - 0.02, 0, 0, 0.04, H, D, id.body);
      [0.02, 0.42, 0.82, 1.22, 1.62, H - 0.04].forEach((y, li) => {
        box(0, y, 0, W, 0.04, D * 0.95, id.body);
        if (y > H - 0.1) return;
        let x = -W / 2 + 0.1;
        for (let i = 0; x < W / 2 - 0.12; i++) { const bw = 0.04 + ((i * 5 + li) % 3) * 0.015; const bh = 0.24 + ((i * 3 + li * 2) % 4) * 0.035; box(x + bw / 2, y + 0.04, -0.02, bw, bh, D * 0.6, g(i + li)); x += bw + 0.008; }
      });
      break;
    }
    case 'book-table': {
      box(0, H - 0.06, 0, W, 0.06, D, WOOD); legs(W, D, H - 0.06, 0.06, DARK);
      for (let s = 0; s < 3; s++) for (let i = 0; i < 4; i++) box(-W * 0.3 + s * W * 0.3, H + i * 0.035, ((s + i) % 2) * 0.04, 0.24, 0.032, 0.32, g(s + i));
      break;
    }
    case 'watch-case': {
      box(0, 0, 0, W, 0.62, D, id.body); box(0, 0.62, 0, W, H - 0.62, D, '#d9eaf2', 'glass'); box(0, 0.62, 0, W - 0.06, 0.02, D - 0.06, shade(id.accent, 0.2));
      for (let i = 0; i < 4; i++) { const x = -W * 0.36 + i * (W * 0.24); cyl(x, 0.64, 0, 0.055, 0.025, g(i), 14); box(x, 0.64, 0.0, 0.025, 0.02, 0.2, DARK); }
      break;
    }
    case 'brick-table': {
      box(0, H - 0.07, 0, W, 0.07, D, g(0)); legs(W, D, H - 0.07, 0.07, STEEL, 0.1);
      for (let i = 0; i < 9; i++) { const x = -W * 0.38 + (i % 5) * W * 0.19, z = -D * 0.2 + Math.floor(i / 5) * D * 0.35; const h = 0.1 + (i % 3) * 0.08; box(x, H, z, 0.17, h, 0.17, g(i + 1)); }
      break;
    }
    case 'brick-bin': {
      box(0, 0, 0, W, H * 0.7, D, g(2)); box(0, H * 0.7, 0, W - 0.1, 0.03, D - 0.1, shade(g(2), -0.2));
      for (let i = 0; i < 7; i++) box(-W * 0.3 + (i % 3) * W * 0.3, H * 0.7, -D * 0.2 + Math.floor(i / 3) * D * 0.3, 0.16, 0.1 + (i % 2) * 0.05, 0.16, g(i));
      break;
    }
    case 'luggage-stack': {
      const sizes: [number, number, number][] = [[0.55, 0.78, 0.28], [0.48, 0.65, 0.26], [0.42, 0.52, 0.24]];
      sizes.forEach(([sw, sh, sd], i) => { const x = -W * 0.3 + i * W * 0.32; box(x, 0.06, 0, sw, sh, sd, g(i)); box(x, 0.06 + sh, 0, 0.18, 0.06, 0.03, DARK); cyl(x - sw * 0.3, 0, 0, 0.03, 0.06, DARK, 6); cyl(x + sw * 0.3, 0, 0, 0.03, 0.06, DARK, 6); });
      break;
    }
    case 'luggage-wall': {
      shelves([0.05, 0.98], D * 0.95, false);
      [0.05, 0.98].forEach((y, li) => { for (let i = 0; i < 3; i++) { const sh = 0.7 + ((i + li) % 2) * 0.12; box(-W * 0.3 + i * W * 0.3, y + 0.04, 0, 0.45, sh, 0.26, g(i + li * 2)); box(-W * 0.3 + i * W * 0.3, y + 0.04 + sh, 0, 0.14, 0.05, 0.03, DARK); } });
      break;
    }
    case 'gear-rack': {
      box(0, 0, -D / 2 + 0.02, W, H, 0.04, shade(id.body, -0.08)); box(0, 0, -D / 2 + 0.15, W, 0.06, 0.28, id.body);
      for (let i = 0; i < 4; i++) { const x = -W * 0.36 + i * W * 0.24; box(x, 0.9, -D / 2 + 0.14, 0.3, 0.5, 0.18, g(i)); box(x, 0.98, -D / 2 + 0.25, 0.2, 0.22, 0.05, shade(g(i), -0.15)); box(x, 0.2, -D / 2 + 0.2, 0.28, 0.55, 0.14, g(i + 2)); }
      break;
    }
    case 'tent': {
      box(0, 0, 0, W, 0.03, D, shade(id.body, -0.1)); cone(0, 0.03, 0, W * 0.66, H - 0.03, g(0), 4, Math.PI / 4); box(0, 0.03, D * 0.34, 0.5, 0.7, 0.03, DARK);
      break;
    }
    case 'plush-bin': {
      box(0, 0, 0, W, H * 0.55, D, WHITE); box(0, 0.05, D / 2 + 0.002, W * 0.9, 0.3, 0.01, id.accent);
      for (let i = 0; i < 6; i++) ball(-W * 0.28 + (i % 3) * W * 0.28, H * 0.55 + 0.12, -D * 0.2 + Math.floor(i / 3) * D * 0.4, 0.17, g(i));
      break;
    }
    case 'rug': {
      const base = shade(id.accent, 0.5), inner = shade(id.accent, 0.78);
      box(0, 0, 0, W, 0.05, D, base); box(0, 0.05, 0, W - 0.4, 0.012, D - 0.4, inner);
      for (let i = -2; i <= 2; i++) box(i * (W - 0.9) / 5, 0.062, 0, 0.08, 0.008, D - 0.8, base);
      break;
    }
    case 'recovery-desk': {
      if (item.variant === 'wall') { // slim console against a wall: shelf, screen, brochure slots
        box(0, 0, 0, W, 0.85, D, id.body); box(0, 0.85, 0, W + 0.04, 0.04, D + 0.04, WHITE); box(0, 0.6, D / 2 + 0.002, W * 0.92, 0.18, 0.01, id.accent);
        box(0, 0.89, -D * 0.1, 0.5, 0.32, 0.03, DARK); box(0, 0.91, -D * 0.1 + 0.017, 0.45, 0.27, 0.004, id.accent, 'glow');
        for (let i = 0; i < 4; i++) box(-W * 0.34 + i * 0.2, 0.89, D * 0.05, 0.09, 0.2, 0.05, g(i));
        break;
      }
      const hub = item.variant === 'hub', accent = hub ? '#6d63e0' : item.variant === 'security' ? '#2f8fbf' : '#d98a3d';
      const WOODC = '#e9dcc6', BRASS = '#d8b45a';
      box(0, 0, 0, W + 0.04, 0.08, D + 0.04, DARK);                                   // plinth
      box(0, 0.08, 0, W, 0.9, D, WOODC);                                              // cabinet
      box(0, 0.2, D / 2 + 0.006, W * 0.93, 0.62, 0.014, accent);                      // front inlay panel
      box(0, 0.86, D / 2 + 0.008, W * 0.93, 0.025, 0.018, BRASS);                     // brass rail
      box(0, 0.98, 0, W + 0.1, 0.06, D + 0.1, '#faf8f3');                             // marble top
      box(0, 1.04, D / 2 - 0.1, W, 0.05, 0.24, '#f0e6d4');                            // raised ledge
      box(-W / 2 + 0.05, 0.08, 0, 0.1, 0.9, D, shade(accent, -0.15));                 // end caps
      box(W / 2 - 0.05, 0.08, 0, 0.1, 0.9, D, shade(accent, -0.15));
      box(0, 1.04, -D * 0.1, W * 0.2, 0.05, 0.2, DARK);                               // keyboard tray
      box(W * 0.3, 1.04, D * 0.05, 0.16, 0.12, 0.06, '#f6f3ec'); box(W * 0.3, 1.04, D * 0.05 + 0.031, 0.12, 0.1, 0.004, accent, 'glow'); // "ask here" tent card
      cyl(-W * 0.34, 1.04, D * 0.05, 0.05, 0.025, BRASS, 14); ball(-W * 0.34, 1.095, D * 0.05, 0.03, BRASS); // service bell
      // brochure rack
      box(W * 0.4, 1.04, -D * 0.2, 0.26, 0.04, 0.12, '#f6f3ec');
      for (let i = 0; i < 3; i++) box(W * 0.4, 1.08 + i * 0.07, -D * 0.2 + 0.01 * i, 0.22, 0.012, 0.1, g(i));
      // back wall: pillars, sign board and glow strip
      box(-W * 0.34, 0, -D / 2 + 0.05, 0.1, 2.35, 0.1, '#f6f3ec'); box(W * 0.34, 0, -D / 2 + 0.05, 0.1, 2.35, 0.1, '#f6f3ec');
      box(0, 1.75, -D / 2 + 0.05, W * 0.74, 0.62, 0.07, accent);                      // sign board (text plane added separately)
      box(0, 1.69, -D / 2 + 0.1, W * 0.74, 0.03, 0.02, '#ffffff', 'glow');            // under-sign glow
      box(0, 2.32, -D / 2 + 0.05, W * 0.74, 0.05, 0.1, '#f6f3ec');
      break;
    }
    case 'totem': {
      box(0, 0, 0, W + 0.3, 0.06, D + 0.3, STEEL); box(0, 0.06, 0, W, H - 0.06, D, '#f6f3ec'); box(0, 1.1, D / 2 + 0.002, W * 0.78, 0.6, 0.01, DARK); box(0, 1.12, D / 2 + 0.008, W * 0.7, 0.52, 0.004, '#6d63e0', 'glow');
      box(0, H, 0, W + 0.04, 0.05, D + 0.04, '#6d63e0');
      break;
    }
  }
  return out;
}

/** Shared-library GLB add-ons placed on/around an item (catalog ids). Purely decorative; missing assets are skipped. */
export type Accessory = { asset: string; x: number; y: number; z: number; ry?: number; fit: 'h' | 'w'; size: number; tint?: string };

export function accessoriesFor(item: Item, id: Identity): Accessory[] {
  const { w: W, d: D } = item;
  if (item.kind === 'recovery-desk' && item.variant !== 'wall') {
    return [
      { asset: 'computerScreen', x: W * 0.02, y: 1.04, z: -D * 0.18, fit: 'h', size: 0.4 },
      { asset: 'laptop', x: -W * 0.22, y: 1.04, z: -D * 0.05, ry: 0.2, fit: 'w', size: 0.34 },
      { asset: 'lampFloor', x: -W * 0.43, y: 1.04, z: -D * 0.25, fit: 'h', size: 0.55 },
      { asset: 'stoolBar', x: W * 0.22, y: 0, z: -D / 2 - 0.42, fit: 'h', size: 0.66, tint: id.accent },
    ];
  }
  if (item.kind === 'recovery-desk') return [{ asset: 'computerScreen', x: 0, y: 0.89, z: -item.d * 0.1, fit: 'h', size: 0.3 }];
  return [];
}
