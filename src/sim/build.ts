// VehicleCustomization: Build (parts + tune) -> VehicleSpec. The ONLY place physical values are derived.
import { ALL_SLOTS, PARTS, partById, type Anchor, type CompatCtx, type Part, type Slot, type Tread } from "./parts";
import { engineById, stockPeaks, type EngineDef, type EngineSpec, type ForcedSpec } from "./engine";
import { vehicleById, type DiffType, type RimMaterial, type TransType, type VehicleDef } from "./vehicles";
import type { SurfaceId } from "./terrain";

export const IN = 0.0254;

export interface Tune {
  lift: number; // m
  springF: number; springR: number; // multipliers
  compF: number; compR: number; rebF: number; rebR: number;
  preloadF: number; preloadR: number; // m
  tyreDiameterIn: number; tyreWidthMm: number; rimIn: number; rimWidthIn: number; offsetMm: number;
  psiF: number; psiR: number;
  boost: number; timing: number; fuelMap: number; revLimit: number;
  finalDrive: number; gearScale: number[];
  brakeBias: number;
}

export interface Build {
  vehicleId: string;
  parts: Partial<Record<Slot, string>>;
  tune: Tune;
}

export function stockTune(v: VehicleDef): Tune {
  const e = engineById(v.engineId);
  return {
    lift: 0, springF: 1, springR: 1, compF: 1, compR: 1, rebF: 1, rebR: 1, preloadF: 0, preloadR: 0,
    tyreDiameterIn: v.tyre.diameterIn, tyreWidthMm: v.tyre.widthMm, rimIn: v.tyre.rimIn, rimWidthIn: 8, offsetMm: 0,
    psiF: v.tyre.psi, psiR: v.tyre.psi,
    boost: e.stockForced.maxBoost, timing: 0, fuelMap: 0, revLimit: e.redlineRpm,
    finalDrive: v.finalDrive, gearScale: v.gears.map(() => 1), brakeBias: 0.6,
  };
}

export function stockBuild(vehicleId: string): Build {
  const v = vehicleById(vehicleId);
  return { vehicleId: v.id, parts: {}, tune: stockTune(v) };
}

export function getPart<S extends Slot>(b: Build, s: S): Part<S> {
  return partById(s, b.parts[s]);
}
export function engineOf(b: Build): EngineDef {
  const id = getPart(b, "engine").p.engineId;
  return engineById(id === "stock" ? vehicleById(b.vehicleId).engineId : id);
}
export function compatCtx(b: Build): CompatCtx {
  return { v: vehicleById(b.vehicleId), engine: engineOf(b), part: (s) => getPart(b, s) };
}
/** reason a part cannot be fitted to this build, or null */
export function checkPart(b: Build, part: Part): string | null {
  const cand: Build = { ...b, parts: { ...b.parts, [part.slot]: part.id } };
  return part.check ? part.check(compatCtx(cand)) : null;
}
/** returns build with incompatible parts reverted to stock, plus the list of removed parts */
export function validateBuild(b: Build): { build: Build; removed: Part[] } {
  let cur = b;
  const removed: Part[] = [];
  for (let pass = 0; pass < 3; pass++) {
    for (const s of ALL_SLOTS) {
      const p = getPart(cur, s);
      if (p.check && p.check(compatCtx(cur))) {
        removed.push(p);
        const parts = { ...cur.parts };
        delete parts[s];
        cur = { ...cur, parts };
      }
    }
  }
  return { build: { ...cur, tune: clampTune(cur) }, removed };
}

/* ---------- tuning limits (hardware decides what a slider may do) ---------- */
export interface TuneLimits {
  lift: [number, number] | null;
  spring: boolean; damping: boolean; preload: boolean;
  boost: [number, number] | null; timing: [number, number] | null; fuelMap: [number, number] | null; revLimit: [number, number] | null;
  gears: boolean;
}
export function tuneLimits(b: Build): TuneLimits {
  const s = getPart(b, "suspension").p;
  const ecu = getPart(b, "ecu").p;
  const e = engineOf(b);
  const forced = resolveForced(b, e);
  const hwRev = e.valvetrainRpm + getPart(b, "camshaft").p.rev + getPart(b, "cylinderHead").p.rev + getPart(b, "crankshaft").p.rev;
  return {
    lift: s.maxLift > 0 ? [0, s.maxLift] : null,
    spring: s.adjustable || s.air,
    damping: s.adjustable,
    preload: s.preload,
    boost: ecu.tunable && forced.kind !== "none" ? [0.2, ecuBoostCap(b, e)] : null,
    timing: ecu.tunable ? [ecu.timingMin, ecu.timingMax] : null,
    fuelMap: ecu.tunable ? [-10, 15] : null,
    revLimit: ecu.tunable ? [e.idleRpm + 1500, Math.min(hwRev, e.redlineRpm + ecu.revAdd)] : null,
    gears: getPart(b, "gearset").p.kind === "custom",
  };
}
function ecuBoostCap(b: Build, e: EngineDef) {
  const ecu = getPart(b, "ecu").p;
  if (!ecu.tunable) return e.stockForced.maxBoost;
  // piggyback adds to stock; flash/standalone have absolute caps
  return ecu.boostCap < 1 ? e.stockForced.maxBoost + ecu.boostCap : ecu.boostCap;
}
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export function clampTune(b: Build): Tune {
  const v = vehicleById(b.vehicleId);
  const L = tuneLimits(b);
  const st = stockTune(v);
  const t = { ...st, ...b.tune };
  t.lift = L.lift ? clamp(t.lift, L.lift[0], L.lift[1]) : 0;
  if (!L.spring) { t.springF = 1; t.springR = 1; }
  t.springF = clamp(t.springF, 0.6, 1.6); t.springR = clamp(t.springR, 0.6, 1.6);
  if (!L.damping) { t.compF = t.compR = t.rebF = t.rebR = 1; }
  for (const k of ["compF", "compR", "rebF", "rebR"] as const) t[k] = clamp(t[k], 0.4, 2);
  if (!L.preload) { t.preloadF = 0; t.preloadR = 0; }
  t.preloadF = clamp(t.preloadF, 0, 0.05); t.preloadR = clamp(t.preloadR, 0, 0.05);
  t.rimIn = clamp(Math.round(t.rimIn), 15, 22);
  t.tyreDiameterIn = clamp(t.tyreDiameterIn, Math.max(26, t.rimIn + 6), 44);
  t.tyreWidthMm = clamp(t.tyreWidthMm, 195, 405);
  t.rimWidthIn = clamp(t.rimWidthIn, 6, 12);
  t.offsetMm = clamp(t.offsetMm, -60, 50);
  t.psiF = clamp(t.psiF, 4, 55); t.psiR = clamp(t.psiR, 4, 55);
  const e = engineOf(b);
  t.boost = L.boost ? clamp(t.boost, L.boost[0], L.boost[1]) : resolveForced(b, e).kind === "none" ? 0 : e.stockForced.maxBoost;
  t.timing = L.timing ? clamp(t.timing, L.timing[0], L.timing[1]) : 0;
  t.fuelMap = L.fuelMap ? clamp(t.fuelMap, L.fuelMap[0], L.fuelMap[1]) : 0;
  t.revLimit = L.revLimit ? clamp(t.revLimit, L.revLimit[0], L.revLimit[1]) : e.redlineRpm;
  t.finalDrive = clamp(t.finalDrive, 2.73, 6.5);
  t.gearScale = v.gears.map((_, i) => (L.gears ? clamp(t.gearScale?.[i] ?? 1, 0.7, 1.4) : 1));
  t.brakeBias = clamp(t.brakeBias, 0.45, 0.8);
  return t;
}

function resolveForced(b: Build, e: EngineDef): ForcedSpec {
  const tp = getPart(b, "turbo").p;
  const sp = getPart(b, "supercharger").p;
  if (!tp.stock) return { kind: "turbo", maxBoost: tp.maxBoost!, spool: tp.spool!, tau: tp.tau!, choke: tp.choke!, loss: 0 };
  if (!sp.stock) return { kind: "super", maxBoost: sp.maxBoost!, spool: 0, tau: 0.05, choke: 0, loss: sp.loss! };
  return e.stockForced;
}

/* ---------- tyres ---------- */
export const TREAD_GRIP: Record<Tread, Record<SurfaceId, number>> = {
  road: { asphalt: 1.06, dirt: 0.86, gravel: 0.86, sand: 0.8, mud: 0.6, rock: 0.9, snow: 0.8 },
  at: { asphalt: 1.0, dirt: 1.0, gravel: 1.0, sand: 1.0, mud: 0.85, rock: 1.0, snow: 1.0 },
  mt: { asphalt: 0.92, dirt: 1.05, gravel: 1.0, sand: 0.95, mud: 1.35, rock: 1.05, snow: 1.05 },
  sand: { asphalt: 0.86, dirt: 0.95, gravel: 0.9, sand: 1.35, mud: 0.9, rock: 0.85, snow: 0.95 },
  rock: { asphalt: 1.0, dirt: 1.0, gravel: 0.95, sand: 0.95, mud: 0.95, rock: 1.25, snow: 0.9 },
};
const RIM_KG_PER_IN: Record<RimMaterial, number> = { steel: 1.0, alloy: 0.65, forged: 0.45, beadlock: 1.05 };
export function tyreMass(diamIn: number, widthMm: number) {
  return 0.023 * diamIn * diamIn * (widthMm / 265);
}

export interface TyreSpec {
  radius: number; width: number; sidewall: number; rimRadius: number;
  psiF: number; psiR: number; tread: Tread; compound: number; beadlock: boolean;
  tyreMass: number; rimMass: number; material: RimMaterial;
}

/* ---------- full spec ---------- */
export interface VehicleSpec {
  def: VehicleDef;
  build: Build;
  engine: EngineSpec;
  mass: number;
  inertia: [number, number, number];
  cog: [number, number, number]; // chassis frame (mount plane centre)
  mounts: [number, number, number][]; // body frame (origin = CoG)
  frontShare: number;
  restLength: number; // includes lift
  travel: number;
  lift: number;
  kF: number; kR: number; cCompF: number; cCompR: number; cRebF: number; cRebR: number;
  progressive: number; preloadF: number; preloadR: number; arbF: number; arbR: number;
  suspDurability: number; airRide: boolean;
  tyre: TyreSpec;
  wheelInertia: number;
  wheelMass: number;
  track: number;
  rub: { excess: number; steerMul: number; travelLoss: number };
  maxSteer: number;
  trans: { type: TransType; gears: number[]; reverse: number; finalDrive: number; lowRange: number; fullTime: boolean; shiftTime: number; efficiency: number; converter: boolean; cap: number };
  diffs: { front: DiffType; rear: DiffType };
  shaftCap: number; axleCap: number;
  brakes: { perWheelFront: number; perWheelRear: number; mu: number; fadeTemp: number; tau: number; abs: "on" | "offroad" | "off"; handbrake: number; cooling: number };
  ext: { winchForce: number; intakeY: number; protect: Set<string>; light: number; mudRate: number; spare: boolean; boards: boolean; clearanceBonus: number; bumperExtF: number; bumperExtR: number; bumperBottomF: number; bumperBottomR: number };
  cdA: number;
  stockTyreRadius: number;
  /** hull contact points, body frame */
  hull: [number, number, number][];
  /** chassis-frame anchor positions (for rendering) */
  anchors: Record<Anchor, [number, number, number]>;
  totalPrice: number;
}

export function deriveSpec(input: Build): VehicleSpec {
  const { build } = validateBuild(input);
  const v = vehicleById(build.vehicleId);
  const t = build.tune;
  const P = <S extends Slot>(s: S) => getPart(build, s);
  const wb = v.wheelbase;

  /* --- engine --- */
  const edef = engineOf(build);
  const forced = resolveForced(build, edef);
  const ecu = P("ecu").p;
  const flowParts = [P("intake").p, P("intakeManifold").p, P("throttleBody").p, P("exhaustManifold").p, P("exhaust").p, P("camshaft").p, P("cylinderHead").p];
  const icPart = P("intercooler").p.eff;
  const icEff = icPart >= 0 ? icPart : edef.stockForced.kind !== "none" ? 0.55 : forced.kind === "none" ? 0 : 0.0;
  const stock = stockPeaks(edef);
  const boostCap = Math.min(forced.maxBoost, ecuBoostCap(build, edef));
  const boostTarget = forced.kind === "none" ? 0 : Math.min(t.boost, boostCap);
  const engine: EngineSpec = {
    def: edef, forced, boostTarget,
    boostLimitedBy: forced.kind === "none" ? "no forced induction" : t.boost > forced.maxBoost ? "turbo/supercharger hardware" : t.boost > ecuBoostCap(build, edef) ? "ECU" : "tune",
    icEff, iatOffset: P("intake").p.iat, timing: t.timing, knockControl: ecu.knockControl, knockBonus: P("pistons").p.knock,
    revLimit: t.revLimit,
    flowLow: flowParts.reduce((a, p) => a * p.low, 1), flowHigh: flowParts.reduce((a, p) => a * p.high, 1),
    lowEndLoss: P("exhaust").p.lowEnd, spoolMul: P("exhaustManifold").p.spool,
    fuelCapW: stock.peakW * 1.22 * Math.min(P("injectors").p.flow, P("fuelPump").p.flow),
    fuelMap: t.fuelMap,
    torqueCap: stock.peakNm * 1.35 * Math.min(P("pistons").p.cap, P("crankshaft").p.cap),
    ignitionSupport: Math.min(P("sparkPlugs").p.support, P("ignitionCoils").p.support),
    throttleTau: ecu.throttleTau * P("throttleBody").p.tau,
  };

  /* --- tyres & wheels --- */
  const wheelP = P("wheel").p.material;
  const material: RimMaterial = wheelP === "stock" ? v.tyre.rim : wheelP;
  const radius = (t.tyreDiameterIn * IN) / 2;
  const rimRadius = (t.rimIn * IN) / 2;
  const tm = tyreMass(t.tyreDiameterIn, t.tyreWidthMm);
  const rm = RIM_KG_PER_IN[material] * t.rimIn * (t.rimWidthIn / 8);
  const tyre: TyreSpec = {
    radius, width: t.tyreWidthMm / 1000, sidewall: radius - rimRadius, rimRadius,
    psiF: t.psiF, psiR: t.psiR, tread: P("tyre").p.tread, compound: P("tyre").p.compound,
    beadlock: material === "beadlock", tyreMass: tm, rimMass: rm, material,
  };
  const axleKg = P("axles").p.cap > 3 ? 20 : 0;
  const wheelMass = tm + rm + axleKg;
  const wheelInertia = (tm * 0.8 + rm * 0.45) * radius * radius + 0.6;
  const stockTyreR = (v.tyre.diameterIn * IN) / 2;
  const stockWheelMass = tyreMass(v.tyre.diameterIn, v.tyre.widthMm) + RIM_KG_PER_IN[v.tyre.rim] * v.tyre.rimIn;
  // offset: lower/negative offset pushes the wheel outward
  const track = v.track - (2 * t.offsetMm) / 1000 + (t.rimWidthIn - 8) * IN * 0.0;

  /* --- suspension --- */
  const sp = P("suspension").p;
  const lift = t.lift;
  const travel = v.suspension.restLength + sp.travelAdd;
  const restLength = travel + lift;
  const ext = {
    winchForce: 0, intakeY: v.intakeHeight, protect: new Set<string>(), light: 0, mudRate: 1, spare: false, boards: false, clearanceBonus: 0,
    bumperExtF: 0, bumperExtR: 0, bumperBottomF: 0, bumperBottomR: 0,
  };
  let cdA = v.cdA;
  const extSlots: Slot[] = ["frontBumper", "rearBumper", "bullbar", "winch", "snorkel", "roofRack", "roofTent", "sliders", "flares", "skidPlates", "auxLights", "lightBar", "spareCarrier", "recovery", "mudFlaps"];
  for (const s of extSlots) {
    const p = P(s as "frontBumper").p;
    if (p.protect) ext.protect.add(p.protect);
    if (p.winchForce) ext.winchForce = p.winchForce;
    if (p.intakeY) ext.intakeY = Math.max(ext.intakeY, v.body.height * 0.95);
    if (p.light) ext.light += p.light;
    if (p.mud) ext.mudRate *= p.mud;
    if (p.spare) ext.spare = true;
    if (p.boards) ext.boards = true;
    if (p.clearance) ext.clearanceBonus += p.clearance;
    if (p.cdA) cdA += p.cdA;
    if (s === "frontBumper" || s === "bullbar") { ext.bumperExtF = Math.max(ext.bumperExtF, p.extend ?? 0) + (s === "frontBumper" && (p.extend ?? 0) < 0 ? p.extend! : 0); ext.bumperBottomF = Math.max(ext.bumperBottomF, p.bottomAdd ?? 0); }
    if (s === "rearBumper") { ext.bumperExtR = p.extend ?? 0; ext.bumperBottomR = p.bottomAdd ?? 0; }
  }
  // rubbing: tyre growth vs space in the wheel well
  const growth = radius - stockTyreR;
  const room = v.fenderClearance + lift * 0.9 + ext.clearanceBonus;
  const excess = Math.max(0, growth - room);
  const rub = { excess, steerMul: Math.max(0.35, 1 - excess / 0.06), travelLoss: Math.min(travel * 0.7, excess * 2.5) };

  /* --- mass & CoG (chassis frame: y=0 mount plane, z=0 between axles, +z forward) --- */
  const zF = wb / 2, zR = -wb / 2;
  const bodyTop = 0.1 + v.body.height;
  const anchors: Record<Anchor, [number, number, number]> = {
    engine: [0, 0.35, zF - v.engineBehindAxle], front: [0, 0.3, zF + v.body.overhangF], rear: [0, 0.35, zR - v.body.overhangR],
    roof: [0, bodyTop + 0.08, -0.1], sides: [0, 0.02, 0], under: [0, -0.05, 0.2], axles: [0, -restLength * 0.6, 0], center: [0, 0.05, 0.2],
    wheels: [0, -restLength * 0.6, 0],
  };
  const baseCog: [number, number, number] = [0, v.cgAboveMount, zR + v.frontWeight * wb];
  const pts: { m: number; p: [number, number, number] }[] = [{ m: v.mass, p: baseCog }];
  const stockEngine = engineById(v.engineId);
  if (edef.id !== stockEngine.id) pts.push({ m: edef.mass - stockEngine.mass, p: anchors.engine });
  let totalPrice = 0;
  for (const s of ALL_SLOTS) {
    const p = P(s);
    totalPrice += p.price;
    if (p.mass) pts.push({ m: p.mass, p: anchors[p.at] });
  }
  const dWheel = wheelMass - stockWheelMass;
  if (dWheel) for (const z of [zF, zR]) pts.push({ m: dWheel * 2, p: [0, -restLength * 0.6, z] });
  const mass = pts.reduce((a, q) => a + q.m, 0);
  const cog: [number, number, number] = [0, 0, 0];
  for (const q of pts) {
    cog[0] += (q.m * q.p[0]) / mass;
    cog[1] += (q.m * q.p[1]) / mass;
    cog[2] += (q.m * q.p[2]) / mass;
  }
  const frontShare = (cog[2] - zR) / wb;
  // inertia: base box + parallel axis for every mass point
  const { length: L, width: W, height: H } = v.body;
  let ix = (v.mass / 12) * (H * H + L * L), iy = (v.mass / 12) * (W * W + L * L), iz = (v.mass / 12) * (W * W + H * H);
  for (const q of pts) {
    const dx = q.p[0] - cog[0], dy = q.p[1] - cog[1], dz = q.p[2] - cog[2];
    ix += q.m * (dy * dy + dz * dz); iy += q.m * (dx * dx + dz * dz); iz += q.m * (dx * dx + dy * dy);
  }
  const ht = track / 2;
  const rawMounts: [number, number, number][] = [[ht, 0, zF], [-ht, 0, zF], [ht, 0, zR], [-ht, 0, zR]];
  const mounts: [number, number, number][] = rawMounts.map(
    (m) => [m[0] - cog[0], m[1] - cog[1], m[2] - cog[2]],
  );

  // springs scaled with corner load so added mass doesn't simply bottom out stock springs
  const kF = v.suspension.kFront * sp.kMul * t.springF;
  const kR = v.suspension.kRear * sp.kMul * t.springR;
  const c0 = v.suspension.damping * sp.cMul;

  /* --- drivetrain --- */
  const tr = P("transmission").p;
  const ttype: TransType = tr.type === "stock" ? v.transmission : tr.type;
  const stockShift = { manual: 0.4, auto: 0.5, sequential: 0.1 }[ttype];
  const stockEff = { manual: 0.9, auto: 0.85, sequential: 0.92 }[ttype];
  const gk = P("gearset").p.kind;
  const top = v.gears[v.gears.length - 1] ?? 1;
  let gears = v.gears.map((g) => g);
  if (gk === "close") gears = gears.map((g) => top * (g / top) ** 0.78);
  if (gk === "crawler") gears = gears.map((g, i) => g * (i === 0 ? 1.5 : i === 1 ? 1.2 : 1));
  if (gk === "overdrive") gears = gears.map((g, i) => (i === gears.length - 1 ? g * 0.85 : g));
  if (gk === "custom") gears = gears.map((g, i) => g * (t.gearScale[i] ?? 1));
  const tc = P("transferCase").p;
  const fd = P("frontDiff").p.type, rd = P("rearDiff").p.type;

  /* --- brakes --- */
  const bd = P("brakeDiscs").p, cal = P("calipers").p, pads = P("pads").p, mc = P("masterCylinder").p;
  const K = v.brakeTorque / (4 * 0.38 * v.discRadius); // calibrates stock to the vehicle's factory torque
  const perWheel = K * mc.gain * cal.area * pads.mu * (v.discRadius + bd.radiusAdd);
  const bias = t.brakeBias;

  /* --- hull contact points (body frame) --- */
  const fz = zF + v.body.overhangF + ext.bumperExtF, rz = zR - v.body.overhangR - ext.bumperExtR;
  const hw = W / 2;
  const fy = 0.25 + ext.bumperBottomF, ry = 0.25 + ext.bumperBottomR;
  const hullC: [number, number, number][] = [
    [hw, fy, fz], [-hw, fy, fz], [hw, ry, rz], [-hw, ry, rz],
    [hw * 0.8, -0.05, 0], [-hw * 0.8, -0.05, 0], [0, -0.08, zF * 0.4], [0, -0.08, zR * 0.4],
    [hw, bodyTop, zF * 0.6], [-hw, bodyTop, zF * 0.6], [hw, bodyTop, zR * 0.8], [-hw, bodyTop, zR * 0.8],
  ];
  const hull = hullC.map((p) => [p[0] - cog[0], p[1] - cog[1], p[2] - cog[2]] as [number, number, number]);

  return {
    def: v, build, engine, mass, inertia: [ix, iy, iz], cog, mounts, frontShare,
    restLength, travel, lift,
    kF, kR, cCompF: c0 * 0.75 * t.compF, cCompR: c0 * 0.75 * t.compR, cRebF: c0 * 1.5 * t.rebF, cRebR: c0 * 1.5 * t.rebR, // ~1:2 comp/rebound like off-road valving
    progressive: sp.progressive, preloadF: t.preloadF, preloadR: t.preloadR,
    arbF: sp.arb * (v.suspension.solidFront ? 0.6 : 1), arbR: sp.arb * (v.suspension.solidRear ? 0.6 : 1),
    suspDurability: sp.durability, airRide: sp.air,
    tyre, wheelInertia, wheelMass, track, rub,
    maxSteer: v.maxSteer * rub.steerMul,
    trans: {
      type: ttype, gears, reverse: v.reverseRatio, finalDrive: t.finalDrive,
      lowRange: tc.low || v.lowRange, fullTime: tc.fullTime ?? v.fullTime,
      shiftTime: tr.shiftTime || stockShift, efficiency: tr.eff || stockEff, converter: ttype === "auto",
      cap: stock.peakNm * 1.5 * tr.capMul * (v.gears[0] ?? 1),
    },
    diffs: { front: fd === "stock" ? v.diffs.front : fd, rear: rd === "stock" ? v.diffs.rear : rd },
    shaftCap: v.shaftCap * P("driveshaft").p.cap, axleCap: v.axleCap * P("axles").p.cap,
    brakes: {
      perWheelFront: perWheel * 2 * bias, perWheelRear: perWheel * 2 * (1 - bias), mu: pads.mu, fadeTemp: pads.fade,
      tau: P("brakeLines").p.tau, abs: P("abs").p.mode, handbrake: P("handbrake").p.torque, cooling: bd.cooling,
    },
    ext, cdA, stockTyreRadius: stockTyreR, hull, anchors, totalPrice,
  };
}

/** price of all parts in the build that differ from another build */
export function installCost(from: Build, to: Build) {
  let c = 0;
  for (const s of ALL_SLOTS) if (getPart(from, s).id !== getPart(to, s).id) c += getPart(to, s).price;
  return c;
}
export { PARTS };
