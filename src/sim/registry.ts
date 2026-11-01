// Vehicle registry: data-only definitions. Physics derives everything from these.
export type Range = "2H" | "4H" | "4L";

export interface EngineDef {
  name: string;
  idleRpm: number;
  redlineRpm: number;
  /** [rpm, Nm] points, linearly interpolated */
  torqueCurve: [number, number][];
  /** Nm of drag at redline with closed throttle */
  engineBrake: number;
}

export interface VehicleDef {
  id: string;
  name: string;
  category: string;
  mass: number; // kg, curb incl. engine
  frontWeight: number; // 0..1 static share on front axle
  wheelbase: number;
  track: number;
  /** CoG height above suspension mount plane, m */
  cgAboveMount: number;
  body: { length: number; width: number; height: number; color: string };
  tyreRadius: number;
  tyreWidth: number;
  wheelInertia: number;
  suspension: { restLength: number; kFront: number; kRear: number; damping: number };
  engine: EngineDef;
  gears: number[];
  reverseRatio: number;
  finalDrive: number;
  lowRange: number;
  brakeTorque: number; // total Nm at full pedal
  maxSteer: number; // rad
  cdA: number;
}

export const VEHICLES: VehicleDef[] = [
  {
    id: "ridgeback",
    name: "Ridgeback HD",
    category: "4x4 Pickup",
    mass: 2150, frontWeight: 0.56, wheelbase: 3.2, track: 1.68, cgAboveMount: 0.35,
    body: { length: 5.3, width: 1.95, height: 1.25, color: "#8a8f94" },
    tyreRadius: 0.39, tyreWidth: 0.27, wheelInertia: 2.6,
    suspension: { restLength: 0.34, kFront: 46000, kRear: 40000, damping: 3400 },
    engine: { name: "3.0 Turbo Diesel I6", idleRpm: 750, redlineRpm: 4200, engineBrake: 120,
      torqueCurve: [[750, 260], [1500, 500], [2500, 520], [3400, 440], [4200, 330]] },
    gears: [4.7, 2.9, 1.8, 1.3, 1.0, 0.78], reverseRatio: -4.3, finalDrive: 3.73, lowRange: 2.72,
    brakeTorque: 14000, maxSteer: 0.6, cdA: 1.3,
  },
  {
    id: "marmot",
    name: "Marmot",
    category: "Compact Off-road SUV",
    mass: 1350, frontWeight: 0.52, wheelbase: 2.4, track: 1.5, cgAboveMount: 0.3,
    body: { length: 3.9, width: 1.75, height: 1.35, color: "#c46a2b" },
    tyreRadius: 0.36, tyreWidth: 0.23, wheelInertia: 1.8,
    suspension: { restLength: 0.3, kFront: 30000, kRear: 28000, damping: 2400 },
    engine: { name: "2.0 NA Petrol I4", idleRpm: 850, redlineRpm: 6500, engineBrake: 60,
      torqueCurve: [[850, 120], [2500, 175], [4200, 195], [5600, 180], [6500, 150]] },
    gears: [3.9, 2.3, 1.5, 1.1, 0.88], reverseRatio: -3.8, finalDrive: 4.3, lowRange: 2.6,
    brakeTorque: 8500, maxSteer: 0.65, cdA: 1.0,
  },
  {
    id: "goat",
    name: "Goat Crawler",
    category: "Rock Crawler",
    mass: 1800, frontWeight: 0.5, wheelbase: 2.7, track: 1.85, cgAboveMount: 0.25,
    body: { length: 4.0, width: 1.9, height: 1.1, color: "#4a5a2a" },
    tyreRadius: 0.5, tyreWidth: 0.35, wheelInertia: 5.0,
    suspension: { restLength: 0.48, kFront: 26000, kRear: 26000, damping: 2600 },
    engine: { name: "5.7 V8 Petrol", idleRpm: 700, redlineRpm: 5800, engineBrake: 110,
      torqueCurve: [[700, 350], [2000, 520], [3600, 540], [5000, 470], [5800, 400]] },
    gears: [4.0, 2.4, 1.5, 1.0], reverseRatio: -3.6, finalDrive: 4.88, lowRange: 4.0,
    brakeTorque: 13000, maxSteer: 0.7, cdA: 1.4,
  },
];

export interface Build {
  vehicleId: string;
  /** suspension lift in metres (phase 3 adds parts; this is the physical value) */
  lift: number;
}

export interface VehicleSpec extends VehicleDef {
  restLength: number;
  inertia: [number, number, number];
  /** wheel mount points in body frame (origin = CoG): FL, FR, RL, RR */
  mounts: [number, number, number][];
}

/** VehicleCustomization: build -> derived physical spec. */
export function deriveSpec(build: Build): VehicleSpec {
  const def = VEHICLES.find((v) => v.id === build.vehicleId) ?? VEHICLES[0];
  // lift extends spring perch: body rides higher relative to wheels, CoG rises with it.
  const restLength = def.suspension.restLength + build.lift;
  const a = def.wheelbase * (1 - def.frontWeight); // CoG -> front axle
  const b = def.wheelbase * def.frontWeight; // CoG -> rear axle
  const y = -def.cgAboveMount;
  const ht = def.track / 2;
  const { length: l, width: w, height: h } = def.body;
  const m = def.mass;
  return {
    ...def,
    restLength,
    inertia: [(m / 12) * (h * h + l * l), (m / 12) * (w * w + l * l), (m / 12) * (w * w + h * h)],
    mounts: [[ht, y, a], [-ht, y, a], [ht, y, -b], [-ht, y, -b]],
  };
}

export function torqueAt(e: EngineDef, rpm: number) {
  const c = e.torqueCurve;
  if (rpm <= c[0][0]) return c[0][1];
  for (let i = 1; i < c.length; i++) {
    if (rpm <= c[i][0]) {
      const t = (rpm - c[i - 1][0]) / (c[i][0] - c[i - 1][0]);
      return c[i - 1][1] + t * (c[i][1] - c[i - 1][1]);
    }
  }
  return c[c.length - 1][1];
}
