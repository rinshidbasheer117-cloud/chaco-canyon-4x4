// Component registry. Every part exposes physical properties (p), mass, mount location and
// compatibility rules. deriveSpec() is the only consumer that turns these into physics values.
import type { DiffType, RimMaterial, TransType, VehicleDef } from "./vehicles";
import { ENGINES, type EngineDef, type ForcedSpec } from "./engine";

export type Tread = "road" | "at" | "mt" | "sand" | "rock";
export type Anchor = "engine" | "front" | "rear" | "roof" | "sides" | "under" | "axles" | "center" | "wheels";

export interface ExtProps {
  protect?: "front" | "rear" | "under" | "sides";
  extend?: number; // m added to body length at that end
  bottomAdd?: number; // m raise of bumper bottom (approach/departure angle)
  winchForce?: number; // N
  intakeY?: number; // m above mount plane
  cdA?: number;
  clearance?: number; // m extra tyre clearance
  light?: number; // lumens-ish
  spare?: boolean;
  boards?: boolean;
  mud?: number; // mud accumulation multiplier
}

export interface SlotProps {
  suspension: { type: string; kMul: number; cMul: number; travelAdd: number; progressive: number; adjustable: boolean; preload: boolean; air: boolean; maxLift: number; arb: number; durability: number };
  tyre: { tread: Tread; compound: number };
  wheel: { material: RimMaterial | "stock" };
  engine: { engineId: string };
  ecu: { tunable: boolean; boostCap: number; timingMin: number; timingMax: number; revAdd: number; knockControl: boolean; throttleTau: number };
  turbo: { stock: boolean } & Partial<ForcedSpec>;
  supercharger: { stock: boolean; maxBoost?: number; loss?: number };
  intercooler: { eff: number }; // -1 = engine stock
  injectors: { flow: number };
  fuelPump: { flow: number };
  intake: { low: number; high: number; iat: number };
  intakeManifold: { low: number; high: number };
  throttleBody: { low: number; high: number; tau: number };
  exhaustManifold: { low: number; high: number; spool: number };
  exhaust: { low: number; high: number; lowEnd: number };
  camshaft: { low: number; high: number; rev: number };
  cylinderHead: { low: number; high: number; rev: number };
  pistons: { cap: number; knock: number };
  crankshaft: { cap: number; rev: number };
  sparkPlugs: { support: number };
  ignitionCoils: { support: number };
  transmission: { type: TransType | "stock"; shiftTime: number; eff: number; capMul: number };
  gearset: { kind: "stock" | "close" | "crawler" | "overdrive" | "custom" };
  transferCase: { low: number; fullTime: boolean | null }; // low 0 = stock
  frontDiff: { type: DiffType | "stock" };
  rearDiff: { type: DiffType | "stock" };
  driveshaft: { cap: number };
  axles: { cap: number };
  brakeDiscs: { radiusAdd: number; cooling: number };
  calipers: { area: number };
  pads: { mu: number; fade: number };
  brakeLines: { tau: number };
  masterCylinder: { gain: number };
  abs: { mode: "on" | "offroad" | "off" };
  handbrake: { torque: number };
  frontBumper: ExtProps; rearBumper: ExtProps; bullbar: ExtProps; winch: ExtProps; snorkel: ExtProps;
  roofRack: ExtProps; roofTent: ExtProps; sliders: ExtProps; flares: ExtProps; skidPlates: ExtProps;
  auxLights: ExtProps; lightBar: ExtProps; spareCarrier: ExtProps; recovery: ExtProps; mudFlaps: ExtProps;
}
export type Slot = keyof SlotProps;

export interface CompatCtx {
  v: VehicleDef;
  engine: EngineDef;
  part: <S extends Slot>(s: S) => Part<S>;
}

export interface Part<S extends Slot = Slot> {
  id: string;
  slot: S;
  name: string;
  price: number;
  mass: number; // kg relative to stock
  at: Anchor;
  desc: string;
  p: SlotProps[S];
  check?: (c: CompatCtx) => string | null;
}

export const SLOT_LABEL: Record<Slot, string> = {
  suspension: "Suspension system", tyre: "Tyres", wheel: "Wheels", engine: "Engine",
  ecu: "ECU", turbo: "Turbocharger", supercharger: "Supercharger", intercooler: "Intercooler",
  injectors: "Fuel injectors", fuelPump: "Fuel pump", intake: "Cold air intake", intakeManifold: "Intake manifold",
  throttleBody: "Throttle body", exhaustManifold: "Exhaust manifold", exhaust: "Exhaust", camshaft: "Camshaft",
  cylinderHead: "Cylinder head", pistons: "Pistons", crankshaft: "Crankshaft", sparkPlugs: "Spark plugs",
  ignitionCoils: "Ignition coils", transmission: "Transmission", gearset: "Gear set", transferCase: "Transfer case",
  frontDiff: "Front differential", rearDiff: "Rear differential", driveshaft: "Driveshafts", axles: "Axles & CV joints",
  brakeDiscs: "Brake discs", calipers: "Calipers", pads: "Brake pads", brakeLines: "Brake lines",
  masterCylinder: "Master cylinder", abs: "ABS", handbrake: "Handbrake",
  frontBumper: "Front bumper", rearBumper: "Rear bumper", bullbar: "Bull bar", winch: "Winch", snorkel: "Snorkel",
  roofRack: "Roof rack", roofTent: "Roof tent", sliders: "Rock sliders", flares: "Fender flares", skidPlates: "Skid plates",
  auxLights: "Auxiliary lights", lightBar: "LED light bar", spareCarrier: "Spare tyre carrier", recovery: "Recovery gear", mudFlaps: "Mud flaps",
};

export const CATEGORIES: { id: string; label: string; slots: Slot[] }[] = [
  { id: "suspension", label: "Suspension", slots: ["suspension"] },
  { id: "wheels", label: "Wheels & Tyres", slots: ["tyre", "wheel"] },
  { id: "engine", label: "Engine", slots: ["engine", "turbo", "supercharger", "intercooler", "injectors", "fuelPump", "intake", "intakeManifold", "throttleBody", "exhaustManifold", "exhaust", "camshaft", "cylinderHead", "pistons", "crankshaft", "sparkPlugs", "ignitionCoils"] },
  { id: "tuning", label: "ECU & Tuning", slots: ["ecu"] },
  { id: "drivetrain", label: "Drivetrain", slots: ["transmission", "gearset", "transferCase", "frontDiff", "rearDiff", "driveshaft", "axles"] },
  { id: "brakes", label: "Brakes", slots: ["brakeDiscs", "calipers", "pads", "brakeLines", "masterCylinder", "abs", "handbrake"] },
  { id: "exterior", label: "Exterior", slots: ["frontBumper", "rearBumper", "bullbar", "winch", "snorkel", "roofRack", "roofTent", "sliders", "flares", "skidPlates", "auxLights", "lightBar", "spareCarrier", "recovery", "mudFlaps"] },
];

/* ---------- compatibility helpers ---------- */
const forcedOf = (c: CompatCtx): "none" | "turbo" | "super" => {
  if (!c.part("turbo").p.stock) return "turbo";
  if (!c.part("supercharger").p.stock) return "super";
  return c.engine.stockForced.kind;
};
const petrolOnly = (c: CompatCtx) => (c.engine.diesel ? "Not used on diesel engines (compression ignition)" : null);
const needsTunableEcuOnNA = (c: CompatCtx) =>
  c.engine.stockForced.kind === "none" && !c.part("ecu").p.tunable ? "Boosting an NA engine needs a tunable ECU to fuel it" : null;

type Def<S extends Slot> = Omit<Part<S>, "slot" | "id"> & { key: string };
function list<S extends Slot>(slot: S, at: Anchor, items: Def<S>[]): Part<S>[] {
  return items.map(({ key, ...rest }) => ({ ...rest, at: rest.at ?? at, slot, id: `${slot}:${key}` }) as Part<S>);
}
type ExtSlot = "frontBumper" | "rearBumper" | "bullbar" | "winch" | "snorkel" | "roofRack" | "roofTent" | "sliders" | "flares" | "skidPlates" | "auxLights" | "lightBar" | "spareCarrier" | "recovery" | "mudFlaps";
function ext<S extends ExtSlot>(slot: S, at: Anchor, items: { key: string; name: string; price: number; mass: number; desc: string; p: ExtProps; check?: (c: CompatCtx) => string | null }[]): Part<S>[] {
  return list(slot, at, [{ key: "stock", name: "None / stock", price: 0, mass: 0, at, desc: "Factory configuration.", p: {} }, ...items.map((i) => ({ ...i, at }))]);
}

export const PARTS: { [S in Slot]: Part<S>[] } = {
  suspension: list("suspension", "axles", [
    { key: "stock", name: "Stock suspension", price: 0, mass: 0, at: "axles", desc: "Factory springs and twin-tube shocks.", p: { type: "stock", kMul: 1, cMul: 1, travelAdd: 0, progressive: 0, adjustable: false, preload: false, air: false, maxLift: 0, arb: 1, durability: 1 } },
    { key: "hd", name: "Heavy-duty", price: 1800, mass: 18, at: "axles", desc: "Stiffer springs for payload, supports a 2\" lift.", p: { type: "hd", kMul: 1.35, cMul: 1.2, travelAdd: 0, progressive: 0, adjustable: false, preload: false, air: false, maxLift: 0.0508, arb: 1.2, durability: 1.6 } },
    { key: "offroad", name: "Off-road kit", price: 2600, mass: 12, at: "axles", desc: "Softer bars, more droop, up to 3\" lift.", p: { type: "offroad", kMul: 1.05, cMul: 1.1, travelAdd: 0.05, progressive: 0, adjustable: false, preload: false, air: false, maxLift: 0.0762, arb: 0.8, durability: 1.4 } },
    { key: "longtravel", name: "Long-travel", price: 9500, mass: 30, at: "axles", desc: "Extended arms, +16 cm travel, adjustable bypass shocks, up to 6\".", p: { type: "longtravel", kMul: 0.85, cMul: 1.15, travelAdd: 0.16, progressive: 0.3, adjustable: true, preload: true, air: false, maxLift: 0.1524, arb: 0.5, durability: 1.8 } },
    { key: "coilover", name: "Coilovers", price: 4800, mass: 8, at: "axles", desc: "Adjustable preload, compression and rebound. Up to 4\".", p: { type: "coilover", kMul: 1.1, cMul: 1.2, travelAdd: 0.08, progressive: 0, adjustable: true, preload: true, air: false, maxLift: 0.1016, arb: 0.9, durability: 1.5 } },
    { key: "leaf", name: "HD leaf springs", price: 2200, mass: 34, at: "axles", desc: "Progressive multi-leaf packs. Strong, stiff in roll. Up to 4\".", p: { type: "leaf", kMul: 1.5, cMul: 1.0, travelAdd: 0.02, progressive: 0.5, adjustable: false, preload: false, air: false, maxLift: 0.1016, arb: 1.4, durability: 1.7 } },
    { key: "air", name: "Air suspension", price: 7200, mass: 22, at: "axles", desc: "Ride height adjustable while driving ([ / ]). Up to 6\".", p: { type: "air", kMul: 1.0, cMul: 1.1, travelAdd: 0.06, progressive: 0.4, adjustable: false, preload: false, air: true, maxLift: 0.1524, arb: 1.0, durability: 1.0 } },
    { key: "adjshocks", name: "Adjustable shocks", price: 1600, mass: 4, at: "axles", desc: "Stock springs, 24-click compression & rebound. Up to 2\".", p: { type: "adjshocks", kMul: 1, cMul: 1, travelAdd: 0, progressive: 0, adjustable: true, preload: false, air: false, maxLift: 0.0508, arb: 1, durability: 1.2 } },
    { key: "progressive", name: "Progressive springs", price: 1400, mass: 2, at: "axles", desc: "Soft initial rate that firms deep in the stroke. Up to 3\".", p: { type: "progressive", kMul: 0.9, cMul: 1.05, travelAdd: 0.04, progressive: 0.8, adjustable: false, preload: false, air: false, maxLift: 0.0762, arb: 0.9, durability: 1.3 } },
  ]),
  tyre: list("tyre", "wheels", [
    { key: "stock", name: "Factory all-season", price: 0, mass: 0, at: "wheels", desc: "Road biased.", p: { tread: "road", compound: 1 } },
    { key: "at", name: "All-terrain", price: 1200, mass: 0, at: "wheels", desc: "Balanced on- and off-road.", p: { tread: "at", compound: 1 } },
    { key: "mt", name: "Mud-terrain", price: 1600, mass: 0, at: "wheels", desc: "Big voids, best in mud, noisier on road.", p: { tread: "mt", compound: 1 } },
    { key: "sand", name: "Sand paddle", price: 1400, mass: 0, at: "wheels", desc: "Flotation tread for dunes.", p: { tread: "sand", compound: 1 } },
    { key: "rock", name: "Sticky rock compound", price: 2400, mass: 0, at: "wheels", desc: "Soft compound for slickrock.", p: { tread: "rock", compound: 1.07 } },
    { key: "mt-hard", name: "Mud-terrain (hard compound)", price: 1300, mass: 0, at: "wheels", desc: "Long-wearing, slightly less grip.", p: { tread: "mt", compound: 0.95 } },
  ]),
  wheel: list("wheel", "wheels", [
    { key: "stock", name: "Factory wheels", price: 0, mass: 0, at: "wheels", desc: "Vehicle's original rims.", p: { material: "stock" } },
    { key: "steel", name: "Steel wheels", price: 600, mass: 0, at: "wheels", desc: "Heavy and tough.", p: { material: "steel" } },
    { key: "alloy", name: "Cast alloy", price: 1400, mass: 0, at: "wheels", desc: "Lighter than steel.", p: { material: "alloy" } },
    { key: "forged", name: "Forged alloy", price: 3800, mass: 0, at: "wheels", desc: "Lightest: less rotating inertia.", p: { material: "forged" } },
    { key: "beadlock", name: "Beadlock", price: 3200, mass: 0, at: "wheels", desc: "Clamps the bead: run very low pressure without debeading.", p: { material: "beadlock" } },
  ]),
  engine: [
    { id: "engine:stock", slot: "engine", name: "Factory engine", price: 0, mass: 0, at: "engine", desc: "Original engine.", p: { engineId: "stock" } },
    ...ENGINES.map((e) => ({
      id: `engine:${e.id}`, slot: "engine" as const, name: e.name, price: e.price, mass: 0, at: "engine" as Anchor,
      desc: `${e.type}, ${e.mass} kg, ${e.redlineRpm} rpm redline.`, p: { engineId: e.id },
      check: (c: CompatCtx) => (e.size > c.v.bay ? `Too large for this engine bay (size ${e.size} > ${c.v.bay})` : null),
    })),
  ],
  ecu: list("ecu", "engine", [
    { key: "stock", name: "Factory ECU", price: 0, mass: 0, at: "engine", desc: "Locked maps, stock boost, knock protection.", p: { tunable: false, boostCap: 0, timingMin: 0, timingMax: 0, revAdd: 0, knockControl: true, throttleTau: 0.15 } },
    { key: "piggyback", name: "Piggyback module", price: 900, mass: 1, at: "engine", desc: "+0.4 bar, ±4° timing, +300 rpm.", p: { tunable: true, boostCap: 0.4, timingMin: -4, timingMax: 4, revAdd: 300, knockControl: true, throttleTau: 0.12 } },
    { key: "flash", name: "Flash tune", price: 1800, mass: 0, at: "engine", desc: "Up to 2.0 bar, -6/+8° timing, +700 rpm.", p: { tunable: true, boostCap: 2.0, timingMin: -6, timingMax: 8, revAdd: 700, knockControl: true, throttleTau: 0.08 } },
    { key: "standalone", name: "Standalone race ECU", price: 4200, mass: 1, at: "engine", desc: "3.0 bar, ±12°, +1500 rpm. No knock protection.", p: { tunable: true, boostCap: 3.0, timingMin: -10, timingMax: 12, revAdd: 1500, knockControl: false, throttleTau: 0.05 } },
  ]),
  turbo: list("turbo", "engine", [
    { key: "stock", name: "Engine stock", price: 0, mass: 0, at: "engine", desc: "Whatever the engine shipped with (or none).", p: { stock: true } },
    { key: "small", name: "Small ball-bearing turbo", price: 2400, mass: 9, at: "engine", desc: "1.2 bar, fast spool, chokes high up.", p: { stock: false, kind: "turbo", maxBoost: 1.2, spool: 0.3, tau: 0.25, choke: 0.25 },
      check: (c) => (c.part("supercharger").p.stock && c.engine.stockForced.kind !== "super" ? needsTunableEcuOnNA(c) : "Engine already supercharged") },
    { key: "mid", name: "Twin-scroll turbo", price: 3600, mass: 12, at: "engine", desc: "1.8 bar, moderate lag.", p: { stock: false, kind: "turbo", maxBoost: 1.8, spool: 0.42, tau: 0.45, choke: 0.1 },
      check: (c) => (c.part("supercharger").p.stock && c.engine.stockForced.kind !== "super" ? needsTunableEcuOnNA(c) : "Engine already supercharged") },
    { key: "big", name: "Large-frame turbo", price: 5200, mass: 16, at: "engine", desc: "2.6 bar potential, big lag, needs fuel.", p: { stock: false, kind: "turbo", maxBoost: 2.6, spool: 0.55, tau: 0.8, choke: 0 },
      check: (c) => (c.part("supercharger").p.stock && c.engine.stockForced.kind !== "super" ? needsTunableEcuOnNA(c) : "Engine already supercharged") },
  ]),
  supercharger: list("supercharger", "engine", [
    { key: "stock", name: "Engine stock", price: 0, mass: 0, at: "engine", desc: "Whatever the engine shipped with (or none).", p: { stock: true } },
    { key: "roots", name: "Roots blower", price: 4200, mass: 22, at: "engine", desc: "0.6 bar instantly, 8% parasitic loss.", p: { stock: false, maxBoost: 0.6, loss: 0.08 },
      check: (c) => petrolOnly(c) ?? (c.engine.stockForced.kind === "turbo" || !c.part("turbo").p.stock ? "Remove the turbo first" : needsTunableEcuOnNA(c)) },
    { key: "screw", name: "Twin-screw", price: 5600, mass: 20, at: "engine", desc: "0.9 bar, 6% loss.", p: { stock: false, maxBoost: 0.9, loss: 0.06 },
      check: (c) => petrolOnly(c) ?? (c.engine.stockForced.kind === "turbo" || !c.part("turbo").p.stock ? "Remove the turbo first" : needsTunableEcuOnNA(c)) },
  ]),
  intercooler: list("intercooler", "front", [
    { key: "stock", name: "Engine stock", price: 0, mass: 0, at: "front", desc: "Factory core (if forced induction).", p: { eff: -1 } },
    { key: "fmic", name: "Front-mount intercooler", price: 1100, mass: 9, at: "front", desc: "75% efficiency.", p: { eff: 0.75 }, check: (c) => (forcedOf(c) === "none" ? "No forced induction to cool" : null) },
    { key: "race", name: "Race bar-and-plate core", price: 1900, mass: 13, at: "front", desc: "86% efficiency.", p: { eff: 0.86 }, check: (c) => (forcedOf(c) === "none" ? "No forced induction to cool" : null) },
  ]),
  injectors: list("injectors", "engine", [
    { key: "stock", name: "Stock injectors", price: 0, mass: 0, at: "engine", desc: "~20% headroom over stock power.", p: { flow: 1 } },
    { key: "550", name: "High-flow injectors", price: 700, mass: 0, at: "engine", desc: "+45% flow.", p: { flow: 1.45 } },
    { key: "1000", name: "Race injectors", price: 1300, mass: 0, at: "engine", desc: "+120% flow.", p: { flow: 2.2 } },
  ]),
  fuelPump: list("fuelPump", "center", [
    { key: "stock", name: "Stock pump", price: 0, mass: 0, at: "center", desc: "Matched to stock injectors.", p: { flow: 1 } },
    { key: "hiflow", name: "High-flow pump", price: 450, mass: 1, at: "center", desc: "+50% flow.", p: { flow: 1.5 } },
    { key: "dual", name: "Dual pump surge tank", price: 1200, mass: 6, at: "center", desc: "+140% flow.", p: { flow: 2.4 } },
  ]),
  intake: list("intake", "engine", [
    { key: "stock", name: "Stock airbox", price: 0, mass: 0, at: "engine", desc: "", p: { low: 1, high: 1, iat: 0 } },
    { key: "cai", name: "Cold air intake", price: 350, mass: -1, at: "engine", desc: "+3% top-end flow, −5 °C intake air.", p: { low: 1.0, high: 1.03, iat: -5 } },
  ]),
  intakeManifold: list("intakeManifold", "engine", [
    { key: "stock", name: "Stock manifold", price: 0, mass: 0, at: "engine", desc: "", p: { low: 1, high: 1 } },
    { key: "short", name: "Short-runner manifold", price: 900, mass: -2, at: "engine", desc: "+5% high rpm, −2% low.", p: { low: 0.98, high: 1.05 } },
    { key: "long", name: "Long-runner manifold", price: 900, mass: 0, at: "engine", desc: "+4% low-end torque, −2% top.", p: { low: 1.04, high: 0.98 } },
  ]),
  throttleBody: list("throttleBody", "engine", [
    { key: "stock", name: "Stock throttle body", price: 0, mass: 0, at: "engine", desc: "", p: { low: 1, high: 1, tau: 1 } },
    { key: "big", name: "Oversize throttle body", price: 420, mass: 0, at: "engine", desc: "+2.5% top flow, sharper response.", p: { low: 1, high: 1.025, tau: 0.7 } },
  ]),
  exhaustManifold: list("exhaustManifold", "engine", [
    { key: "stock", name: "Cast manifold", price: 0, mass: 0, at: "engine", desc: "", p: { low: 1, high: 1, spool: 1 } },
    { key: "headers", name: "Tubular headers", price: 1100, mass: -4, at: "engine", desc: "+3% flow, faster turbo spool.", p: { low: 1.01, high: 1.03, spool: 1.12 } },
  ]),
  exhaust: list("exhaust", "under", [
    { key: "stock", name: "Stock exhaust", price: 0, mass: 0, at: "under", desc: "", p: { low: 1, high: 1, lowEnd: 0 } },
    { key: "catback", name: "Cat-back system", price: 800, mass: -5, at: "under", desc: "+3% flow.", p: { low: 1.01, high: 1.03, lowEnd: 0 } },
    { key: "straight", name: "Straight pipe", price: 600, mass: -9, at: "under", desc: "+6% top end, loses 3% below 2200 rpm.", p: { low: 1.0, high: 1.06, lowEnd: 0.03 } },
  ]),
  camshaft: list("camshaft", "engine", [
    { key: "stock", name: "Stock cam", price: 0, mass: 0, at: "engine", desc: "", p: { low: 1, high: 1, rev: 0 } },
    { key: "torque", name: "Torque grind", price: 700, mass: 0, at: "engine", desc: "+6% low end, −3% top.", p: { low: 1.06, high: 0.97, rev: 0 } },
    { key: "race", name: "Race grind", price: 1200, mass: 0, at: "engine", desc: "−10% low end, +10% top, +500 rpm valvetrain.", p: { low: 0.9, high: 1.1, rev: 500 } },
  ]),
  cylinderHead: list("cylinderHead", "engine", [
    { key: "stock", name: "Stock head", price: 0, mass: 0, at: "engine", desc: "", p: { low: 1, high: 1, rev: 0 } },
    { key: "ported", name: "Ported head", price: 1500, mass: 0, at: "engine", desc: "+4% flow, +300 rpm.", p: { low: 1.02, high: 1.05, rev: 300 } },
    { key: "race", name: "Race head, HD valve springs", price: 3200, mass: -3, at: "engine", desc: "+8% flow, +700 rpm.", p: { low: 1.02, high: 1.09, rev: 700 } },
  ]),
  pistons: list("pistons", "engine", [
    { key: "stock", name: "Cast pistons", price: 0, mass: 0, at: "engine", desc: "Safe to ~135% of stock torque.", p: { cap: 1, knock: 0 } },
    { key: "forged", name: "Forged low-compression", price: 2200, mass: -1, at: "engine", desc: "1.6× torque capacity, +2° knock margin.", p: { cap: 1.6, knock: 2 } },
    { key: "billet", name: "Billet race pistons", price: 3600, mass: -2, at: "engine", desc: "2.2× capacity, +3° knock margin.", p: { cap: 2.2, knock: 3 } },
  ]),
  crankshaft: list("crankshaft", "engine", [
    { key: "stock", name: "Cast crank", price: 0, mass: 0, at: "engine", desc: "", p: { cap: 1, rev: 0 } },
    { key: "forged", name: "Forged crank", price: 2400, mass: 2, at: "engine", desc: "1.5× capacity, +500 rpm.", p: { cap: 1.5, rev: 500 } },
    { key: "billet", name: "Billet crank", price: 4200, mass: 1, at: "engine", desc: "2.0× capacity, +1000 rpm.", p: { cap: 2.0, rev: 1000 } },
  ]),
  sparkPlugs: list("sparkPlugs", "engine", [
    { key: "stock", name: "Stock plugs", price: 0, mass: 0, at: "engine", desc: "Misfire above ~1.2 bar.", p: { support: 1.2 } },
    { key: "hot", name: "Hot heat-range plugs", price: 60, mass: 0, at: "engine", desc: "Good for NA, misfire above 0.6 bar.", p: { support: 0.6 }, check: petrolOnly },
    { key: "cold", name: "Cold heat-range plugs", price: 90, mass: 0, at: "engine", desc: "Stable to 2.0 bar.", p: { support: 2.0 }, check: petrolOnly },
    { key: "iridium", name: "Iridium race plugs", price: 160, mass: 0, at: "engine", desc: "Stable to 3.0 bar.", p: { support: 3.0 }, check: petrolOnly },
  ]),
  ignitionCoils: list("ignitionCoils", "engine", [
    { key: "stock", name: "Stock coils", price: 0, mass: 0, at: "engine", desc: "Spark blown out above ~1.5 bar.", p: { support: 1.5 } },
    { key: "hi", name: "High-output coils", price: 520, mass: 0, at: "engine", desc: "Stable to 2.4 bar.", p: { support: 2.4 }, check: petrolOnly },
    { key: "race", name: "CDI race ignition", price: 980, mass: 1, at: "engine", desc: "Stable to 3.2 bar.", p: { support: 3.2 }, check: petrolOnly },
  ]),
  transmission: list("transmission", "center", [
    { key: "stock", name: "Factory gearbox", price: 0, mass: 0, at: "center", desc: "Vehicle's original transmission.", p: { type: "stock", shiftTime: 0, eff: 0, capMul: 1 } },
    { key: "hdauto", name: "HD automatic", price: 4200, mass: 18, at: "center", desc: "Torque converter, 1.8× capacity, 0.45 s shifts.", p: { type: "auto", shiftTime: 0.45, eff: 0.86, capMul: 1.8 } },
    { key: "hdmanual", name: "HD manual", price: 3200, mass: 10, at: "center", desc: "Direct clutch, 0.35 s shifts, 1.7× capacity.", p: { type: "manual", shiftTime: 0.35, eff: 0.92, capMul: 1.7 } },
    { key: "sequential", name: "Sequential dog box", price: 9800, mass: 6, at: "center", desc: "80 ms shifts, 2.2× capacity.", p: { type: "sequential", shiftTime: 0.08, eff: 0.93, capMul: 2.2 } },
  ]),
  gearset: list("gearset", "center", [
    { key: "stock", name: "Factory ratios", price: 0, mass: 0, at: "center", desc: "", p: { kind: "stock" } },
    { key: "close", name: "Close-ratio set", price: 2200, mass: 0, at: "center", desc: "Tighter spacing, keeps revs in the power band.", p: { kind: "close" } },
    { key: "crawler", name: "Crawler first gear", price: 1900, mass: 0, at: "center", desc: "1st ×1.5, 2nd ×1.2 for low-speed control.", p: { kind: "crawler" } },
    { key: "overdrive", name: "Tall overdrive", price: 1400, mass: 0, at: "center", desc: "Top gear ×0.85 for highway rpm.", p: { kind: "overdrive" } },
    { key: "custom", name: "Custom adjustable set", price: 4800, mass: 0, at: "center", desc: "Set every ratio yourself in Tuning.", p: { kind: "custom" } },
  ]),
  transferCase: list("transferCase", "center", [
    { key: "stock", name: "Factory transfer case", price: 0, mass: 0, at: "center", desc: "", p: { low: 0, fullTime: null } },
    { key: "crawl4", name: "4:1 crawl box", price: 2800, mass: 6, at: "center", desc: "4.0:1 low range, part-time.", p: { low: 4.0, fullTime: false } },
    { key: "crawl54", name: "5.4:1 extreme crawl", price: 4600, mass: 9, at: "center", desc: "5.4:1 low range, part-time.", p: { low: 5.4, fullTime: false } },
    { key: "fulltime", name: "Full-time AWD w/ lockable centre", price: 3600, mass: 12, at: "center", desc: "Open centre diff (K to lock), 2.6:1 low.", p: { low: 2.6, fullTime: true } },
  ]),
  frontDiff: list("frontDiff", "axles", [
    { key: "stock", name: "Factory diff", price: 0, mass: 0, at: "axles", desc: "", p: { type: "stock" } },
    { key: "open", name: "Open differential", price: 300, mass: 0, at: "axles", desc: "Equal torque, free wheel speeds.", p: { type: "open" } },
    { key: "lsd", name: "Limited-slip", price: 1100, mass: 2, at: "axles", desc: "Clutch-pack bias.", p: { type: "lsd" } },
    { key: "elocker", name: "Electronic locker", price: 1600, mass: 3, at: "axles", desc: "Open until you lock it (F / L).", p: { type: "elocker" } },
    { key: "auto", name: "Mechanical auto-locker", price: 900, mass: 3, at: "axles", desc: "Always locked under drive torque.", p: { type: "auto" } },
    { key: "spool", name: "Spool", price: 400, mass: 1, at: "axles", desc: "Permanently locked.", p: { type: "spool" } },
  ]),
  rearDiff: list("rearDiff", "axles", [
    { key: "stock", name: "Factory diff", price: 0, mass: 0, at: "axles", desc: "", p: { type: "stock" } },
    { key: "open", name: "Open differential", price: 300, mass: 0, at: "axles", desc: "Equal torque, free wheel speeds.", p: { type: "open" } },
    { key: "lsd", name: "Limited-slip", price: 1100, mass: 2, at: "axles", desc: "Clutch-pack bias.", p: { type: "lsd" } },
    { key: "elocker", name: "Electronic locker", price: 1600, mass: 3, at: "axles", desc: "Open until you lock it (F / L).", p: { type: "elocker" } },
    { key: "auto", name: "Mechanical auto-locker", price: 900, mass: 3, at: "axles", desc: "Always locked under drive torque.", p: { type: "auto" } },
    { key: "spool", name: "Spool", price: 400, mass: 1, at: "axles", desc: "Permanently locked.", p: { type: "spool" } },
  ]),
  driveshaft: list("driveshaft", "center", [
    { key: "stock", name: "Factory driveshafts", price: 0, mass: 0, at: "center", desc: "", p: { cap: 1 } },
    { key: "hd", name: "HD chromoly driveshafts", price: 1400, mass: 8, at: "center", desc: "1.9× torque capacity.", p: { cap: 1.9 } },
  ]),
  axles: list("axles", "axles", [
    { key: "stock", name: "Factory axles & CVs", price: 0, mass: 0, at: "axles", desc: "", p: { cap: 1 } },
    { key: "chromoly", name: "Chromoly shafts, HD CVs", price: 2600, mass: 10, at: "axles", desc: "2× torque capacity.", p: { cap: 2 } },
    { key: "oneton", name: "1-ton axle swap", price: 7800, mass: 85, at: "axles", desc: "3.2× capacity, heavy unsprung mass.", p: { cap: 3.2 } },
  ]),
  brakeDiscs: list("brakeDiscs", "axles", [
    { key: "stock", name: "Factory discs", price: 0, mass: 0, at: "axles", desc: "", p: { radiusAdd: 0, cooling: 1 } },
    { key: "big", name: "Big brake discs", price: 1400, mass: 8, at: "axles", desc: "+30 mm effective radius.", p: { radiusAdd: 0.03, cooling: 1.3 } },
    { key: "slotted", name: "Slotted 2-piece discs", price: 2600, mass: 6, at: "axles", desc: "+40 mm radius, better cooling.", p: { radiusAdd: 0.04, cooling: 1.7 } },
  ]),
  calipers: list("calipers", "axles", [
    { key: "stock", name: "Factory calipers", price: 0, mass: 0, at: "axles", desc: "", p: { area: 1 } },
    { key: "4pot", name: "4-piston calipers", price: 1200, mass: 3, at: "axles", desc: "+30% clamp area.", p: { area: 1.3 } },
    { key: "6pot", name: "6-piston calipers", price: 2200, mass: 4, at: "axles", desc: "+55% clamp area.", p: { area: 1.55 } },
  ]),
  pads: list("pads", "axles", [
    { key: "stock", name: "Organic pads", price: 0, mass: 0, at: "axles", desc: "μ 0.38, fades above 350 °C.", p: { mu: 0.38, fade: 350 } },
    { key: "perf", name: "Performance pads", price: 300, mass: 0, at: "axles", desc: "μ 0.46, fade 500 °C.", p: { mu: 0.46, fade: 500 } },
    { key: "ceramic", name: "Ceramic pads", price: 380, mass: 0, at: "axles", desc: "μ 0.42, fade 650 °C.", p: { mu: 0.42, fade: 650 } },
  ]),
  brakeLines: list("brakeLines", "axles", [
    { key: "stock", name: "Rubber lines", price: 0, mass: 0, at: "axles", desc: "Pedal response 0.12 s.", p: { tau: 0.12 } },
    { key: "braided", name: "Braided steel lines", price: 220, mass: 0, at: "axles", desc: "Pedal response 0.05 s.", p: { tau: 0.05 } },
  ]),
  masterCylinder: list("masterCylinder", "front", [
    { key: "stock", name: "Factory master cylinder", price: 0, mass: 0, at: "front", desc: "", p: { gain: 1 } },
    { key: "big", name: "Big-bore master cylinder", price: 380, mass: 0, at: "front", desc: "+20% line pressure.", p: { gain: 1.2 } },
  ]),
  abs: list("abs", "front", [
    { key: "stock", name: "Standard ABS", price: 0, mass: 0, at: "front", desc: "Releases at 12% slip.", p: { mode: "on" } },
    { key: "offroad", name: "Off-road ABS", price: 600, mass: 0, at: "front", desc: "Allows 30% slip so tyres can dig in on loose ground.", p: { mode: "offroad" } },
    { key: "off", name: "ABS delete", price: 100, mass: -2, at: "front", desc: "Wheels can lock.", p: { mode: "off" } },
  ]),
  handbrake: list("handbrake", "rear", [
    { key: "stock", name: "Cable handbrake", price: 0, mass: 0, at: "rear", desc: "2500 Nm per rear wheel.", p: { torque: 2500 } },
    { key: "hydro", name: "Hydraulic handbrake", price: 450, mass: 1, at: "rear", desc: "5500 Nm per rear wheel.", p: { torque: 5500 } },
  ]),
  frontBumper: ext("frontBumper", "front", [
    { key: "steel", name: "Steel winch bumper", price: 1600, mass: 45, desc: "Protects the front, +10 cm approach height, winch mount.", p: { protect: "front", extend: 0.08, bottomAdd: 0.1 } },
    { key: "stubby", name: "Stubby rock bumper", price: 1400, mass: 32, desc: "Shorter overhang, +15 cm approach height, winch mount.", p: { protect: "front", extend: -0.12, bottomAdd: 0.15 } },
  ]),
  rearBumper: ext("rearBumper", "rear", [
    { key: "steel", name: "Steel rear bumper", price: 1300, mass: 38, desc: "Protects the rear, better departure angle.", p: { protect: "rear", extend: 0.02, bottomAdd: 0.12 } },
  ]),
  bullbar: ext("bullbar", "front", [
    { key: "bar", name: "Bull bar", price: 900, mass: 28, desc: "Front impact protection.", p: { protect: "front", extend: 0.12 } },
  ]),
  winch: ext("winch", "front", [
    { key: "9500", name: "9,500 lb winch", price: 1100, mass: 32, desc: "42 kN pull. G to attach, H to reel.", p: { winchForce: 42000 },
      check: (c) => (c.part("frontBumper").id === "frontBumper:stock" && c.part("bullbar").id === "bullbar:stock" ? "Needs a winch bumper or bull bar to mount" : null) },
    { key: "12000", name: "12,000 lb winch", price: 1600, mass: 40, desc: "53 kN pull.", p: { winchForce: 53000 },
      check: (c) => (c.part("frontBumper").id === "frontBumper:stock" && c.part("bullbar").id === "bullbar:stock" ? "Needs a winch bumper or bull bar to mount" : null) },
  ]),
  snorkel: ext("snorkel", "front", [
    { key: "snorkel", name: "Raised air intake", price: 650, mass: 4, desc: "Moves the engine intake to roof height for deep water.", p: { intakeY: 1.0 } },
  ]),
  roofRack: ext("roofRack", "roof", [
    { key: "rack", name: "Platform roof rack", price: 900, mass: 25, desc: "Raises the centre of gravity, +drag.", p: { cdA: 0.08 } },
  ]),
  roofTent: ext("roofTent", "roof", [
    { key: "tent", name: "Hard-shell roof tent", price: 2800, mass: 60, desc: "Heavy, high mass: noticeable body roll.", p: { cdA: 0.25 },
      check: (c) => (c.part("roofRack").id === "roofRack:stock" ? "Requires a roof rack" : null) },
  ]),
  sliders: ext("sliders", "sides", [
    { key: "sliders", name: "Rock sliders", price: 800, mass: 30, desc: "Protects sills; body slides off rocks instead of hanging up.", p: { protect: "sides" } },
  ]),
  flares: ext("flares", "wheels", [
    { key: "flares", name: "Fender flares + trim", price: 500, mass: 6, desc: "+2.5 cm tyre clearance before rubbing.", p: { clearance: 0.025 } },
  ]),
  skidPlates: ext("skidPlates", "under", [
    { key: "steel", name: "Steel skid plates", price: 900, mass: 35, desc: "Protects sump, gearbox and transfer case.", p: { protect: "under" } },
    { key: "alu", name: "Aluminium skid plates", price: 1500, mass: 16, desc: "Same protection, lighter.", p: { protect: "under" } },
  ]),
  auxLights: ext("auxLights", "front", [
    { key: "pods", name: "LED driving pods", price: 400, mass: 3, desc: "Two forward spot lights.", p: { light: 1 } },
  ]),
  lightBar: ext("lightBar", "roof", [
    { key: "bar", name: "50\" LED light bar", price: 700, mass: 7, desc: "Wide flood light from the roof.", p: { light: 2, cdA: 0.03 } },
  ]),
  spareCarrier: ext("spareCarrier", "rear", [
    { key: "carrier", name: "Swing-out spare carrier", price: 750, mass: 40, desc: "Carries a full-size spare: T to fix a flat in the field.", p: { spare: true },
      check: (c) => (c.part("rearBumper").id === "rearBumper:stock" ? "Requires a steel rear bumper" : null) },
  ]),
  recovery: ext("recovery", "rear", [
    { key: "boards", name: "Traction boards kit", price: 350, mass: 9, desc: "B to deploy under the wheels when stuck.", p: { boards: true } },
  ]),
  mudFlaps: ext("mudFlaps", "wheels", [
    { key: "flaps", name: "Mud flaps", price: 120, mass: 3, desc: "Halves mud thrown onto the body.", p: { mud: 0.5 } },
  ]),
} as { [S in Slot]: Part<S>[] };

export const ALL_SLOTS = Object.keys(PARTS) as Slot[];
export function partById<S extends Slot>(slot: S, id: string | undefined): Part<S> {
  const l = PARTS[slot];
  return (l.find((p) => p.id === id) ?? l[0]) as Part<S>;
}
