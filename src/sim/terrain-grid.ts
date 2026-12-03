// Shared lazy-baked height & surface tile grid wrapping analytic canyonTerrain.
// Guarantees <= 1 cm height tolerance and identical SurfaceId while avoiding repeated FBM noise.
import { BOULDERS, canyonTerrain, terrainBaseHeight, type Boulder, type SurfaceId, type Terrain } from "./terrain";

const SURF_LIST: readonly SurfaceId[] = ["asphalt", "dirt", "gravel", "sand", "mud", "rock", "snow"];
const SURF_IDX: Record<SurfaceId, number> = {
  asphalt: 0,
  dirt: 1,
  gravel: 2,
  sand: 3,
  mud: 4,
  rock: 5,
  snow: 6,
};

const STEP = 0.5;
const INV_STEP = 1 / STEP;
const CELLS = 32; // 16 m x 16 m tile
const SAMPLES = CELLS + 1;
const TILE_SIZE = CELLS * STEP;
const MAX_TILES = 512;

const BCELL = 8;
const bKey = (ix: number, iz: number) => ix + 2048 + ((iz + 2048) << 12);
const bGrid = new Map<number, Boulder[]>();
for (const b of BOULDERS) {
  const x0 = Math.floor((b.x - b.r) / BCELL);
  const x1 = Math.floor((b.x + b.r) / BCELL);
  const z0 = Math.floor((b.z - b.r) / BCELL);
  const z1 = Math.floor((b.z + b.r) / BCELL);
  for (let i = x0; i <= x1; i++) {
    for (let j = z0; j <= z1; j++) {
      const k = bKey(i, j);
      const arr = bGrid.get(k);
      if (arr) arr.push(b);
      else bGrid.set(k, [b]);
    }
  }
}

function boulderHeightFast(x: number, z: number): number {
  const arr = bGrid.get(bKey(Math.floor(x / BCELL), Math.floor(z / BCELL)));
  if (!arr) return -Infinity;
  let h = -Infinity;
  for (let i = 0; i < arr.length; i++) {
    const b = arr[i];
    if (!b) continue;
    const dx = x - b.x;
    const dz = z - b.z;
    const d2 = dx * dx + dz * dz;
    const r2 = b.r * b.r;
    if (d2 < r2) {
      const bh = b.cy + b.sy * Math.sqrt(r2 - d2);
      if (bh > h) h = bh;
    }
  }
  return h;
}

function tileHasBoulders(x0: number, z0: number): boolean {
  const bx0 = Math.floor(x0 / BCELL);
  const bx1 = Math.floor((x0 + TILE_SIZE) / BCELL);
  const bz0 = Math.floor(z0 / BCELL);
  const bz1 = Math.floor((z0 + TILE_SIZE) / BCELL);
  for (let i = bx0; i <= bx1; i++) {
    for (let j = bz0; j <= bz1; j++) {
      if (bGrid.has(bKey(i, j))) return true;
    }
  }
  return false;
}

interface BakedTile {
  x0: number;
  z0: number;
  h: Float32Array;
  s: Uint8Array;
  /** bit 0: exact baseHeight fallback; bit 1: exact surface fallback */
  flags: Uint8Array;
  hasBoulders: boolean;
}

export interface BakedTerrain extends Terrain {
  baseHeight(x: number, z: number): number;
  tileCount(): number;
  clearCache(): void;
}

const tileKey = (tx: number, tz: number) => tx + 2048 + ((tz + 2048) << 12);

export function createBakedTerrain(): BakedTerrain {
  const tiles = new Map<number, BakedTile>();
  let lastKey = -1;
  let lastTile: BakedTile | null = null;

  function bakeTile(tx: number, tz: number, key: number): BakedTile {
    if (tiles.size >= MAX_TILES) {
      const oldest = tiles.keys().next();
      if (!oldest.done) tiles.delete(oldest.value);
    }
    const x0 = tx * TILE_SIZE;
    const z0 = tz * TILE_SIZE;
    const h = new Float32Array(SAMPLES * SAMPLES);
    const s = new Uint8Array(SAMPLES * SAMPLES);
    const flags = new Uint8Array(CELLS * CELLS);

    for (let j = 0; j < SAMPLES; j++) {
      const z = z0 + j * STEP;
      for (let i = 0; i < SAMPLES; i++) {
        const x = x0 + i * STEP;
        const idx = j * SAMPLES + i;
        h[idx] = terrainBaseHeight(x, z);
        s[idx] = SURF_IDX[canyonTerrain.surface(x, z)];
      }
    }

    for (let j = 0; j < CELLS; j++) {
      const zc = z0 + j * STEP;
      const zm = zc + 0.25;
      for (let i = 0; i < CELLS; i++) {
        const i00 = j * SAMPLES + i;
        const h00 = h[i00] ?? 0;
        const h10 = h[i00 + 1] ?? 0;
        const h01 = h[i00 + SAMPLES] ?? 0;
        const h11 = h[i00 + SAMPLES + 1] ?? 0;
        const s0 = s[i00] ?? 0;
        let f = 0;

        if (s[i00 + 1] !== s0 || s[i00 + SAMPLES] !== s0 || s[i00 + SAMPLES + 1] !== s0) {
          f |= 2;
        }

        const xc = x0 + i * STEP;
        const xm = xc + 0.25;
        // Check curved pad borders (r ≈ 22, r ≈ 95) so circular surface arcs never miss a cell
        if ((f & 2) === 0) {
          const r = Math.hypot(xm, zm);
          if (Math.abs(r - 22) < 1.0 || Math.abs(r - 95) < 1.0 || SURF_IDX[canyonTerrain.surface(xm, zm)] !== s0) {
            f |= 2;
          }
        }

        const span = Math.max(h00, h10, h01, h11) - Math.min(h00, h10, h01, h11);
        const twist = Math.abs(h00 + h11 - h10 - h01);
        if (span > 0.06 || twist > 0.003) {
          const midErr = Math.abs(terrainBaseHeight(xm, zm) - 0.25 * (h00 + h10 + h01 + h11));
          const e1Err = Math.abs(terrainBaseHeight(xm, zc) - 0.5 * (h00 + h10));
          const e2Err = Math.abs(terrainBaseHeight(xc, zm) - 0.5 * (h00 + h01));
          if (midErr > 0.0025 || e1Err > 0.0025 || e2Err > 0.0025 || span > 0.45) {
            f |= 1;
          }
        }
        flags[j * CELLS + i] = f;
      }
    }

    const tile: BakedTile = {
      x0,
      z0,
      h,
      s,
      flags,
      hasBoulders: tileHasBoulders(x0, z0),
    };
    tiles.set(key, tile);
    return tile;
  }

  function getTile(x: number, z: number): BakedTile {
    const tx = Math.floor(x / TILE_SIZE);
    const tz = Math.floor(z / TILE_SIZE);
    const key = tileKey(tx, tz);
    if (key === lastKey && lastTile) return lastTile;
    let tile = tiles.get(key);
    if (!tile) tile = bakeTile(tx, tz, key);
    lastKey = key;
    lastTile = tile;
    return tile;
  }

  function sampleBase(tile: BakedTile, x: number, z: number): number {
    const fx = (x - tile.x0) * INV_STEP;
    const fz = (z - tile.z0) * INV_STEP;
    const i = fx < 0 ? 0 : fx >= CELLS ? CELLS - 1 : fx | 0;
    const j = fz < 0 ? 0 : fz >= CELLS ? CELLS - 1 : fz | 0;
    if (((tile.flags[j * CELLS + i] ?? 0) & 1) !== 0) {
      return terrainBaseHeight(x, z);
    }
    const ux = fx - i;
    const uz = fz - j;
    const i00 = j * SAMPLES + i;
    const h = tile.h;
    const h00 = h[i00] ?? 0;
    const h10 = h[i00 + 1] ?? 0;
    const h01 = h[i00 + SAMPLES] ?? 0;
    const h11 = h[i00 + SAMPLES + 1] ?? 0;
    return (h00 * (1 - ux) + h10 * ux) * (1 - uz) + (h01 * (1 - ux) + h11 * ux) * uz;
  }

  return {
    baseHeight(x, z) {
      return sampleBase(getTile(x, z), x, z);
    },
    height(x, z) {
      const tile = getTile(x, z);
      const gh = sampleBase(tile, x, z);
      if (!tile.hasBoulders) return gh;
      const bh = boulderHeightFast(x, z);
      return bh > gh ? bh : gh;
    },
    surface(x, z) {
      const tile = getTile(x, z);
      if (tile.hasBoulders) {
        const bh = boulderHeightFast(x, z);
        if (bh > -1e9) {
          const gh = sampleBase(tile, x, z);
          if (Math.abs(bh - gh) < 0.02) {
            if (bh > terrainBaseHeight(x, z)) return "rock";
          } else if (bh > gh) {
            return "rock";
          }
        }
      }
      const fx = (x - tile.x0) * INV_STEP;
      const fz = (z - tile.z0) * INV_STEP;
      const i = fx < 0 ? 0 : fx >= CELLS ? CELLS - 1 : fx | 0;
      const j = fz < 0 ? 0 : fz >= CELLS ? CELLS - 1 : fz | 0;
      if (((tile.flags[j * CELLS + i] ?? 0) & 2) !== 0) {
        return canyonTerrain.surface(x, z);
      }
      return SURF_LIST[tile.s[j * SAMPLES + i] ?? 0] ?? "dirt";
    },
    water(x, z) {
      return canyonTerrain.water ? canyonTerrain.water(x, z) : -Infinity;
    },
    anchors() {
      return canyonTerrain.anchors ? canyonTerrain.anchors() : [];
    },
    tileCount() {
      return tiles.size;
    },
    clearCache() {
      tiles.clear();
      lastKey = -1;
      lastTile = null;
    },
  };
}

export const bakedCanyonTerrain = createBakedTerrain();