import * as THREE from 'three';

const signTextureCache = new Map<string, THREE.CanvasTexture>();
const MAX_SIGN_CACHE = 280;

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.trim().split(/\s+/);
  const lines: string[] = [];
  let current = '';

  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (ctx.measureText(candidate).width <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
      if (lines.length >= maxLines - 1) break;
    }
  }

  if (current && lines.length < maxLines) {
    lines.push(current);
  }

  const consumedWords = lines.join(' ').split(/\s+/).length;
  if (consumedWords < words.length && lines.length > 0) {
    let last = lines[lines.length - 1];
    while (last.length > 1 && ctx.measureText(`${last}…`).width > maxWidth) {
      last = last.slice(0, -1);
    }
    lines[lines.length - 1] = `${last}…`;
  }

  return lines;
}

/**
 * Generates a crisp, restrained, horizontally readable architectural store label plaque
 * with a soft translucent pill backing so names stay effortlessly legible at any zoom
 * without dominating the pastel architecture.
 */
export function getStoreLabelTexture(
  name: string,
  accentColor: string,
  state: 'idle' | 'hovered' | 'selected',
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const cacheKey = `lbl2|${name}|${accentColor}|${state}`;
  const existing = signTextureCache.get(cacheKey);
  if (existing) return existing;

  if (signTextureCache.size >= MAX_SIGN_CACHE) {
    const firstKey = signTextureCache.keys().next().value;
    if (firstKey) {
      signTextureCache.get(firstKey)?.dispose();
      signTextureCache.delete(firstKey);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 224;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const w = canvas.width;
  const h = canvas.height;
  ctx.clearRect(0, 0, w, h);

  let fontSize = 40;
  if (name.length > 13) fontSize = 34;
  if (name.length > 19) fontSize = 29;

  ctx.font = `650 ${fontSize}px -apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';

  const lines = wrapText(ctx, name, w - 76, 2);
  const lineHeight = fontSize * 1.18;
  const maxMeasured = Math.max(...lines.map((l) => ctx.measureText(l).width), 80);

  // Subtle frosted architectural badge backing
  const pillW = Math.min(maxMeasured + 64, w - 16);
  const pillH = Math.min(lines.length * lineHeight + 34, h - 14);
  const pillX = (w - pillW) / 2;
  const pillY = (h - pillH) / 2;

  ctx.fillStyle =
    state === 'selected'
      ? 'rgba(255, 255, 255, 0.94)'
      : state === 'hovered'
        ? 'rgba(255, 255, 255, 0.88)'
        : 'rgba(255, 255, 255, 0.62)';
  ctx.beginPath();
  ctx.roundRect(pillX, pillY, pillW, pillH, 22);
  ctx.fill();

  ctx.strokeStyle =
    state === 'selected'
      ? '#4f46e5'
      : state === 'hovered'
        ? accentColor
        : 'rgba(148, 163, 184, 0.28)';
  ctx.lineWidth = state === 'selected' ? 4 : 2;
  ctx.stroke();

  // Category colour dot on left of first line when single-line, or slim top bar
  const barW = 38;
  ctx.fillStyle = state === 'selected' ? '#4f46e5' : accentColor;
  ctx.beginPath();
  ctx.roundRect((w - barW) / 2, pillY + 6, barW, 4.5, 3);
  ctx.fill();

  const startY = h / 2 - ((lines.length - 1) * lineHeight) / 2 + 3;
  ctx.fillStyle = state === 'selected' ? '#1e1b4b' : '#1e293b';
  lines.forEach((line, idx) => {
    ctx.fillText(line, w / 2, startY + idx * lineHeight);
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  texture.needsUpdate = true;

  signTextureCache.set(cacheKey, texture);
  return texture;
}

const totemTextureCache = new Map<string, THREE.CanvasTexture>();
const MAX_TOTEM_CACHE = 32;

function setBoundedTexture(
  cache: Map<string, THREE.CanvasTexture>,
  maxEntries: number,
  key: string,
  texture: THREE.CanvasTexture,
): void {
  if (cache.size >= maxEntries && !cache.has(key)) {
    const oldestKey = cache.keys().next().value;
    if (oldestKey !== undefined) {
      cache.get(oldestKey)?.dispose();
      cache.delete(oldestKey);
    }
  }
  cache.set(key, texture);
}

export function getWayfindingTotemTexture(
  title: string,
  line1: string,
  line2: string,
  accentColor: string,
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;
  const key = `${title}|${line1}|${line2}|${accentColor}`;
  const cached = totemTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#1e2433';
  ctx.fillRect(0, 0, 256, 384);

  ctx.fillStyle = accentColor;
  ctx.fillRect(0, 0, 256, 54);

  ctx.fillStyle = '#ffffff';
  ctx.font = '700 24px -apple-system, system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(title, 128, 28);

  ctx.fillStyle = '#e2e8f0';
  ctx.font = '600 21px -apple-system, system-ui, sans-serif';
  ctx.fillText(line1, 128, 130);
  ctx.fillText(line2, 128, 200);

  ctx.fillStyle = '#94a3b8';
  ctx.font = '600 17px -apple-system, system-ui, sans-serif';
  ctx.fillText('LOST & FOUND ↑', 128, 300);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  setBoundedTexture(totemTextureCache, MAX_TOTEM_CACHE, key, tex);
  return tex;
}

const floorTextureCache = new Map<string, THREE.CanvasTexture>();
const MAX_FLOOR_CACHE = 24;

export type FloorPatternStyle = 'travertine' | 'gallery' | 'herringbone' | 'terrace';

/**
 * Distinct architectural flooring pattern per floor personality:
 * - f1 ('travertine'): warm honed travertine slabs with brass inlay joints
 * - f2 ('gallery'): crisp cool alabaster stone with architectural slate grid
 * - f3 ('herringbone'): warm linen-blush boutique parquet/stone chevron weave
 * - f4 ('terrace'): warm sandstone plaza tiles with cinema amber accent lines
 */
export function getFloorGridTexture(
  width: number,
  depth: number,
  deckTint = '#f7f4ed',
  pattern: FloorPatternStyle = 'travertine',
): THREE.CanvasTexture | null {
  if (typeof document === 'undefined') return null;

  const key = `stone2|${pattern}|${Math.round(width)}x${Math.round(depth)}|${deckTint}`;
  const cached = floorTextureCache.get(key);
  if (cached) return cached;

  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = deckTint;
  ctx.fillRect(0, 0, 512, 512);

  if (pattern === 'herringbone') {
    // Subtle boutique herringbone stone weave for Floor 3 Fashion
    const step = 32;
    ctx.strokeStyle = 'rgba(168, 142, 136, 0.14)';
    ctx.lineWidth = 1.2;
    for (let y = 0; y < 512; y += step) {
      for (let x = 0; x < 512; x += step) {
        const even = ((x + y) / step) % 2 === 0;
        ctx.fillStyle = even ? 'rgba(186, 158, 150, 0.035)' : 'rgba(255, 255, 255, 0.03)';
        ctx.fillRect(x, y, step, step);
        ctx.beginPath();
        if (even) {
          ctx.moveTo(x, y);
          ctx.lineTo(x + step, y + step);
        } else {
          ctx.moveTo(x + step, y);
          ctx.lineTo(x, y + step);
        }
        ctx.stroke();
      }
    }
  } else if (pattern === 'gallery') {
    // Crisp cool architectural gallery stone grid for Floor 2 Tech & Lifestyle
    const tile = 64;
    for (let gx = 0; gx < 8; gx += 1) {
      for (let gy = 0; gy < 8; gy += 1) {
        const shade = ((gx * 5 + gy * 11) % 4) * 0.008;
        ctx.fillStyle = `rgba(148, 163, 184, ${0.02 + shade})`;
        ctx.fillRect(gx * tile + 1, gy * tile + 1, tile - 2, tile - 2);
      }
    }
    ctx.strokeStyle = 'rgba(100, 116, 139, 0.16)';
    ctx.lineWidth = 1.2;
    for (let i = 0; i <= 512; i += tile) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  } else if (pattern === 'terrace') {
    // Large-format entertainment plaza pavers for Floor 4 Cinema & Food Hall
    const tile = 128;
    ctx.strokeStyle = 'rgba(180, 146, 112, 0.19)';
    ctx.lineWidth = 2;
    for (let i = 0; i <= 512; i += tile) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(180, 146, 112, 0.09)';
    ctx.lineWidth = 1;
    for (let i = 64; i < 512; i += tile) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  } else {
    // Classic warm travertine slabs with subtle brass expansion joints for Floor 1
    const tile = 64;
    for (let gx = 0; gx < 8; gx += 1) {
      for (let gy = 0; gy < 8; gy += 1) {
        const shade = ((gx * 7 + gy * 13) % 5) * 0.008;
        ctx.fillStyle = `rgba(176, 164, 146, ${0.02 + shade})`;
        ctx.fillRect(gx * tile + 1, gy * tile + 1, tile - 2, tile - 2);
      }
    }
    ctx.strokeStyle = 'rgba(156, 146, 132, 0.15)';
    ctx.lineWidth = 1;
    for (let i = 0; i <= 512; i += tile) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
    ctx.strokeStyle = 'rgba(196, 164, 116, 0.25)';
    ctx.lineWidth = 1.6;
    for (let i = 0; i <= 512; i += 256) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(Math.max(width / 12, 2), Math.max(depth / 12, 2));
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  texture.needsUpdate = true;

  setBoundedTexture(floorTextureCache, MAX_FLOOR_CACHE, key, texture);
  return texture;
}

/** Explicitly disposes all cached procedural CanvasTextures to free GPU memory on teardown. */
export function disposeSceneTextureCaches(): void {
  for (const cache of [signTextureCache, totemTextureCache, floorTextureCache]) {
    for (const tex of cache.values()) {
      tex.dispose();
    }
    cache.clear();
  }
}

export function getSceneTextureCacheStats(): {
  signs: number;
  totems: number;
  floors: number;
} {
  return {
    signs: signTextureCache.size,
    totems: totemTextureCache.size,
    floors: floorTextureCache.size,
  };
}
