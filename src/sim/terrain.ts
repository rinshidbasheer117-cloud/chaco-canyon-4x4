// TerrainPhysics: deterministic height field + surface table. No React / rendering.
export type SurfaceId = "asphalt" | "dirt" | "gravel" | "sand" | "mud" | "rock";

export interface Surface {
  id: SurfaceId;
  name: string;
  /** peak friction coefficient multiplier */
  grip: number;
  /** rolling resistance coefficient (fraction of load) */
  rolling: number;
  /** wheel sinkage depth in metres at nominal load */
  sink: number;
  color: [number, number, number];
}

export const SURFACES: Record<SurfaceId, Surface> = {
  asphalt: { id: "asphalt", name: "Asphalt", grip: 1.0, rolling: 0.012, sink: 0, color: [0.22, 0.22, 0.23] },
  dirt: { id: "dirt", name: "Dirt", grip: 0.75, rolling: 0.03, sink: 0.01, color: [0.55, 0.38, 0.24] },
  gravel: { id: "gravel", name: "Gravel", grip: 0.62, rolling: 0.04, sink: 0.015, color: [0.58, 0.55, 0.5] },
  sand: { id: "sand", name: "Sand", grip: 0.55, rolling: 0.12, sink: 0.07, color: [0.86, 0.7, 0.47] },
  mud: { id: "mud", name: "Mud", grip: 0.36, rolling: 0.1, sink: 0.06, color: [0.3, 0.22, 0.15] },
  rock: { id: "rock", name: "Slickrock", grip: 0.9, rolling: 0.02, sink: 0, color: [0.66, 0.36, 0.24] },
};

export interface Terrain {
  height(x: number, z: number): number;
  surface(x: number, z: number): SurfaceId;
}

export function terrainNormal(t: Terrain, x: number, z: number): [number, number, number] {
  const e = 0.25;
  const dx = t.height(x + e, z) - t.height(x - e, z);
  const dz = t.height(x, z + e) - t.height(x, z - e);
  const nx = -dx, ny = 2 * e, nz = -dz;
  const l = Math.hypot(nx, ny, nz);
  return [nx / l, ny / l, nz / l];
}

function hash(x: number, y: number) {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
function noise(x: number, y: number) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x: number, y: number) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * noise(x * f, y * f); f *= 2; a *= 0.5; }
  return s / 0.9375;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const WORLD_SIZE = 900;

/** Flat test pad at origin with 4 surface strips (z 30..90), canyon world around it. */
export const canyonTerrain: Terrain = {
  height(x, z) {
    const r = Math.hypot(x, z);
    const pad = smooth(95, 150, r);
    if (pad === 0) return 0;
    const rolling = (fbm(x / 140, z / 140) - 0.5) * 22;
    const mesa = smooth(0.58, 0.64, fbm(x / 230 + 7, z / 230 - 3)) * 38;
    const bumps = (fbm(x / 18, z / 18) - 0.5) * 2.2;
    const dunes = x > 180 ? smooth(180, 240, x) * (Math.sin(x / 13 + Math.sin(z / 31) * 2) * 2.6 + Math.sin(z / 23) * 1.5) : 0;
    const rim = smooth(380, 440, Math.max(Math.abs(x), Math.abs(z))) * 40;
    return pad * (rolling + mesa + bumps + dunes) + rim;
  },
  surface(x, z) {
    const r = Math.hypot(x, z);
    if (z > 30 && z < 90 && Math.abs(x) < 24) {
      if (x < -12) return "sand";
      if (x < 0) return "mud";
      if (x < 12) return "gravel";
      return "rock";
    }
    if (r < 95) return Math.abs(x) < 6 || r < 22 ? "asphalt" : "dirt";
    if (x > 190) return "sand";
    if (fbm(x / 230 + 7, z / 230 - 3) > 0.57) return "rock";
    const n = fbm(x / 70 + 11, z / 70 - 3);
    if (n < 0.33) return "mud";
    if (n < 0.47) return "gravel";
    return "dirt";
  },
};
