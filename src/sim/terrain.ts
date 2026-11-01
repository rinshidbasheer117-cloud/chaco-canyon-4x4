// TerrainPhysics: deterministic height field, boulders, water and surface table. No React / rendering.
export type SurfaceId = "asphalt" | "dirt" | "gravel" | "sand" | "mud" | "rock" | "snow";

export interface Surface {
  id: SurfaceId;
  name: string;
  /** peak friction coefficient */
  grip: number;
  /** rolling resistance coefficient (fraction of load) */
  rolling: number;
  /** wheel sinkage depth in metres at nominal load / pressure */
  sink: number;
  /** loose surfaces reward low tyre pressure */
  loose: boolean;
  /** dust emitted when dry */
  dust: number;
  /** grip multiplier when fully wet */
  wetGrip: number;
  color: [number, number, number];
}

export const SURFACES: Record<SurfaceId, Surface> = {
  asphalt: { id: "asphalt", name: "Asphalt", grip: 1.0, rolling: 0.012, sink: 0, loose: false, dust: 0, wetGrip: 0.75, color: [0.2, 0.2, 0.21] },
  dirt: { id: "dirt", name: "Dirt", grip: 0.75, rolling: 0.03, sink: 0.012, loose: true, dust: 1, wetGrip: 0.7, color: [0.56, 0.37, 0.23] },
  gravel: { id: "gravel", name: "Gravel", grip: 0.62, rolling: 0.04, sink: 0.018, loose: true, dust: 0.6, wetGrip: 0.9, color: [0.6, 0.56, 0.5] },
  sand: { id: "sand", name: "Sand", grip: 0.55, rolling: 0.11, sink: 0.08, loose: true, dust: 1.4, wetGrip: 1.05, color: [0.86, 0.69, 0.46] },
  mud: { id: "mud", name: "Mud", grip: 0.36, rolling: 0.1, sink: 0.07, loose: true, dust: 0, wetGrip: 0.8, color: [0.29, 0.21, 0.14] },
  rock: { id: "rock", name: "Slickrock", grip: 0.9, rolling: 0.02, sink: 0, loose: false, dust: 0.1, wetGrip: 0.62, color: [0.64, 0.34, 0.22] },
  snow: { id: "snow", name: "Snow", grip: 0.3, rolling: 0.07, sink: 0.09, loose: true, dust: 0, wetGrip: 1, color: [0.92, 0.93, 0.96] },
};

export interface Terrain {
  height(x: number, z: number): number;
  surface(x: number, z: number): SurfaceId;
  /** water surface height at x,z, or -Infinity */
  water?(x: number, z: number): number;
  /** winch anchor points */
  anchors?(): [number, number, number][];
}

export function terrainNormal(t: Terrain, x: number, z: number): [number, number, number] {
  const e = 0.2;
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
export function fbm(x: number, y: number) {
  let s = 0, a = 0.5, f = 1;
  for (let i = 0; i < 4; i++) { s += a * noise(x * f, y * f); f *= 2; a *= 0.5; }
  return s / 0.9375;
}
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export const WORLD_SIZE = 900;

/* ---------- landmarks ---------- */
// narrow slot canyon: a winding 7 m wide passage
const slotZ = (x: number) => 230 + 22 * Math.sin(x / 35);
const inSlotX = (x: number) => x > -300 && x < -90;
// hill climb ramp north of the pad
const HILL = { x0: -18, x1: 18, z0: 150, z1: 215 };

export interface Pond { x: number; z: number; r: number; depth: number }
export const PONDS: Pond[] = [
  { x: -170, z: -150, r: 26, depth: 1.6 },
  { x: 120, z: -230, r: 34, depth: 2.2 },
];
// river crossing across the pad's south side
const RIVER = { z0: -78, z1: -52, depth: 1.25, level: -0.2 };

function baseHeight(x: number, z: number) {
  const r = Math.hypot(x, z);
  const pad = smooth(95, 150, r);
  let h = 0;
  if (pad > 0) {
    const rolling = (fbm(x / 140, z / 140) - 0.5) * 22;
    const mesa = smooth(0.58, 0.64, fbm(x / 230 + 7, z / 230 - 3)) * 38;
    const bumps = (fbm(x / 18, z / 18) - 0.5) * 2.2;
    const dunes = x > 180 ? smooth(180, 240, x) * (Math.sin(x / 13 + Math.sin(z / 31) * 2) * 2.6 + Math.sin(z / 23) * 1.5) : 0;
    h = pad * (rolling + mesa + bumps + dunes);
  }
  // hill climb: ~24 degree ramp to a plateau
  if (x > HILL.x0 - 15 && x < HILL.x1 + 15 && z > HILL.z0 - 5) {
    const side = smooth(HILL.x1 + 12, HILL.x1, Math.abs(x));
    const climb = Math.min(z, HILL.z1) - HILL.z0;
    if (climb > 0) h = Math.max(h, climb * 0.45 * side + (side < 1 ? h * (1 - side) : 0));
  }
  // slot canyon walls
  if (inSlotX(x)) {
    const d = Math.abs(z - slotZ(x));
    const edge = smooth(-300, -280, x) * smooth(-90, -110, x);
    h += edge * 14 * smooth(3.5, 6.5, d) * (1 - smooth(18, 40, d));
  }
  // ponds
  for (const p of PONDS) {
    const d = Math.hypot(x - p.x, z - p.z);
    if (d < p.r) h -= p.depth * (1 - (d / p.r) ** 2) ** 1.5 + 0.0;
  }
  // river crossing (shallow banks, deep centre channel)
  if (z > RIVER.z0 && z < RIVER.z1) {
    const t = (z - RIVER.z0) / (RIVER.z1 - RIVER.z0);
    h -= RIVER.depth * Math.sin(Math.PI * t) ** 1.4;
  }
  // world rim
  h += smooth(380, 440, Math.max(Math.abs(x), Math.abs(z))) * 40;
  return h;
}

/* ---------- boulders: ellipsoid caps merged into the height field ---------- */
export interface Boulder { x: number; z: number; r: number; sy: number; cy: number }
const CELL = 8;
const grid = new Map<string, Boulder[]>();
export const BOULDERS: Boulder[] = [];
function addBoulder(x: number, z: number, r: number, sy: number) {
  const cy = baseHeight(x, z) - r * sy * 0.35;
  const b = { x, z, r, sy, cy };
  BOULDERS.push(b);
  const x0 = Math.floor((x - r) / CELL), x1 = Math.floor((x + r) / CELL);
  const z0 = Math.floor((z - r) / CELL), z1 = Math.floor((z + r) / CELL);
  for (let i = x0; i <= x1; i++) for (let j = z0; j <= z1; j++) {
    const k = i + "," + j;
    const a = grid.get(k);
    if (a) a.push(b); else grid.set(k, [b]);
  }
}
(function placeBoulders() {
  // rock garden on the pad (crawler test)
  for (let i = 0; i < 70; i++) {
    const x = 38 + hash(i, 1) * 40, z = -32 + hash(i, 2) * 44;
    addBoulder(x, z, 0.45 + hash(i, 3) * 0.9, 0.55 + hash(i, 4) * 0.3);
  }
  // boulder field in the canyon
  for (let i = 0; i < 160; i++) {
    const x = -230 + hash(i, 11) * 110, z = 60 + hash(i, 12) * 110;
    addBoulder(x, z, 0.6 + hash(i, 13) * 2.2, 0.5 + hash(i, 14) * 0.35);
  }
  // scattered
  for (let i = 0; i < 220; i++) {
    const x = (hash(i, 21) - 0.5) * 760, z = (hash(i, 22) - 0.5) * 760;
    if (Math.hypot(x, z) < 130) continue;
    addBoulder(x, z, 0.8 + hash(i, 23) * 3.2, 0.45 + hash(i, 24) * 0.4);
  }
})();

function boulderHeight(x: number, z: number) {
  const a = grid.get(Math.floor(x / CELL) + "," + Math.floor(z / CELL));
  if (!a) return -Infinity;
  let h = -Infinity;
  for (const b of a) {
    const d2 = (x - b.x) ** 2 + (z - b.z) ** 2;
    if (d2 < b.r * b.r) h = Math.max(h, b.cy + b.sy * Math.sqrt(b.r * b.r - d2));
  }
  return h;
}

export interface POI { id: string; name: string; x: number; z: number; reward: number }
export const POIS: POI[] = [
  { id: "summit", name: "Hill Climb Summit", x: 0, z: 212, reward: 4000 },
  { id: "slot", name: "The Slot", x: -200, z: slotZ(-200), reward: 6000 },
  { id: "boulders", name: "Boulder Field", x: -175, z: 115, reward: 5000 },
  { id: "dunes", name: "Dune Sea", x: 300, z: 40, reward: 5000 },
  { id: "kiva", name: "Hidden Kiva Ruins", x: 255, z: -300, reward: 9000 },
  { id: "lake", name: "Crater Lake", x: 120, z: -230, reward: 4000 },
  { id: "garden", name: "Rock Garden", x: 58, z: -10, reward: 2500 },
];

export const canyonTerrain: Terrain = {
  height(x, z) {
    return Math.max(baseHeight(x, z), boulderHeight(x, z));
  },
  surface(x, z) {
    if (boulderHeight(x, z) > baseHeight(x, z)) return "rock";
    const r = Math.hypot(x, z);
    if (z > 30 && z < 90 && Math.abs(x) < 24) {
      if (x < -12) return "sand";
      if (x < 0) return "mud";
      if (x < 12) return "gravel";
      return "rock";
    }
    if (z > RIVER.z0 - 4 && z < RIVER.z1 + 4 && r < 130) return "gravel";
    if (x > HILL.x0 - 4 && x < HILL.x1 + 4 && z > HILL.z0 && z < HILL.z1 + 20) return "dirt";
    if (inSlotX(x) && Math.abs(z - slotZ(x)) < 22) return Math.abs(z - slotZ(x)) < 4 ? "sand" : "rock";
    if (r < 95) return Math.abs(x) < 6 || r < 22 ? "asphalt" : "dirt";
    if (x > 190) return "sand";
    const h = baseHeight(x, z);
    if (h > 28) return fbm(x / 9, z / 9) > 0.62 ? "snow" : "rock";
    if (fbm(x / 230 + 7, z / 230 - 3) > 0.57) return "rock";
    const n = fbm(x / 70 + 11, z / 70 - 3);
    if (n < 0.33) return "mud";
    if (n < 0.47) return "gravel";
    return "dirt";
  },
  water(x, z) {
    if (z > RIVER.z0 && z < RIVER.z1 && Math.hypot(x, z) < 140) return RIVER.level;
    for (const p of PONDS) {
      if (Math.hypot(x - p.x, z - p.z) < p.r) return baseHeight(p.x, p.z) + p.depth * 0.6;
    }
    return -Infinity;
  },
  anchors() {
    return BOULDERS.filter((b) => b.r > 1.0).map((b) => [b.x, b.cy + b.sy * b.r, b.z] as [number, number, number]);
  },
};

export const terrainBaseHeight = baseHeight;
export const RIVER_ZONE = RIVER;
