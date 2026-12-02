// Vehicle registry: data-only base definitions. Every physical value used by the sim starts here.
export type BodyStyle = "pickup" | "suv" | "compact" | "crawler" | "buggy" | "expedition" | "classic";
export type DiffType = "open" | "lsd" | "elocker" | "auto" | "spool";
export type TransType = "manual" | "auto" | "sequential";
export type Range = "2H" | "4H" | "4L";
export type RimMaterial = "steel" | "alloy" | "forged" | "beadlock";

export interface VehicleDef {
  id: string;
  name: string;
  category: string;
  price: number;
  blurb: string;
  mass: number; // curb kg incl. stock engine & wheels
  frontWeight: number;
  wheelbase: number;
  track: number;
  cgAboveMount: number;
  body: { length: number; width: number; height: number; style: BodyStyle; color: string; overhangF: number; overhangR: number };
  engineId: string;
  bay: number;
  engineBehindAxle: number; // m behind front axle (negative = ahead)
  tyre: { diameterIn: number; widthMm: number; rimIn: number; psi: number; rim: RimMaterial };
  suspension: { restLength: number; kFront: number; kRear: number; damping: number; solidFront: boolean; solidRear: boolean };
  fenderClearance: number; // m of tyre radius growth before rubbing
  transmission: TransType;
  gears: number[];
  reverseRatio: number;
  finalDrive: number;
  lowRange: number;
  fullTime: boolean;
  diffs: { front: DiffType; rear: DiffType };
  axleCap: number; // Nm per half-shaft
  shaftCap: number; // Nm per driveshaft
  brakeTorque: number; // total Nm stock
  discRadius: number;
  maxSteer: number;
  cdA: number;
  fuelTank: number; // L
  radiator: number; // W/K
  intakeHeight: number; // m above mount plane
}

export const VEHICLES: VehicleDef[] = [
  {
    id: "ridgeback", name: "Ridgeback HD", category: "4x4 Pickup", price: 0,
    blurb: "Body-on-frame workhorse. IFS front, leaf-sprung live rear axle, rear e-locker.",
    mass: 2150, frontWeight: 0.56, wheelbase: 3.2, track: 1.68, cgAboveMount: 0.35,
    body: { length: 5.3, width: 1.95, height: 1.25, style: "pickup", color: "#8a8f94", overhangF: 0.95, overhangR: 1.15 },
    engineId: "i6-30td", bay: 3, engineBehindAxle: 0.3,
    tyre: { diameterIn: 31, widthMm: 265, rimIn: 17, psi: 35, rim: "alloy" },
    suspension: { restLength: 0.34, kFront: 46000, kRear: 40000, damping: 3400, solidFront: false, solidRear: true },
    fenderClearance: 0.03, transmission: "auto", gears: [4.7, 2.9, 1.8, 1.3, 1.0, 0.78], reverseRatio: -4.3, finalDrive: 3.73, lowRange: 2.72,
    fullTime: false, diffs: { front: "open", rear: "elocker" }, axleCap: 4200, shaftCap: 3200,
    brakeTorque: 14000, discRadius: 0.17, maxSteer: 0.6, cdA: 1.3, fuelTank: 80, radiator: 1500, intakeHeight: 0.55,
  },
  {
    id: "sierra", name: "Sierra Grande", category: "Full-size Off-road SUV", price: 38000,
    blurb: "Supercharged V6, independent all round, full-time AWD with lockable centre.",
    mass: 2600, frontWeight: 0.53, wheelbase: 2.95, track: 1.72, cgAboveMount: 0.42,
    body: { length: 5.1, width: 2.0, height: 1.45, style: "suv", color: "#2c3a4a", overhangF: 0.95, overhangR: 1.2 },
    engineId: "v6-35s", bay: 3, engineBehindAxle: 0.35,
    tyre: { diameterIn: 32, widthMm: 275, rimIn: 18, psi: 36, rim: "alloy" },
    suspension: { restLength: 0.3, kFront: 52000, kRear: 50000, damping: 3800, solidFront: false, solidRear: false },
    fenderClearance: 0.025, transmission: "auto", gears: [4.0, 2.6, 1.7, 1.25, 1.0, 0.8], reverseRatio: -3.6, finalDrive: 3.55, lowRange: 2.6,
    fullTime: true, diffs: { front: "open", rear: "lsd" }, axleCap: 4000, shaftCap: 3000,
    brakeTorque: 16000, discRadius: 0.18, maxSteer: 0.58, cdA: 1.25, fuelTank: 95, radiator: 1600, intakeHeight: 0.6,
  },
  {
    id: "marmot", name: "Marmot", category: "Compact Off-road SUV", price: 18000,
    blurb: "Light, short and nimble. Small NA petrol, manual box, open diffs.",
    mass: 1350, frontWeight: 0.52, wheelbase: 2.4, track: 1.5, cgAboveMount: 0.3,
    body: { length: 3.9, width: 1.75, height: 1.35, style: "compact", color: "#c46a2b", overhangF: 0.7, overhangR: 0.8 },
    engineId: "i4-20", bay: 1, engineBehindAxle: 0.2,
    tyre: { diameterIn: 29, widthMm: 215, rimIn: 16, psi: 32, rim: "steel" },
    suspension: { restLength: 0.3, kFront: 30000, kRear: 28000, damping: 2400, solidFront: false, solidRear: true },
    fenderClearance: 0.025, transmission: "manual", gears: [3.9, 2.3, 1.5, 1.1, 0.88], reverseRatio: -3.8, finalDrive: 4.3, lowRange: 2.6,
    fullTime: false, diffs: { front: "open", rear: "open" }, axleCap: 2600, shaftCap: 1800,
    brakeTorque: 8500, discRadius: 0.15, maxSteer: 0.65, cdA: 1.0, fuelTank: 50, radiator: 1000, intakeHeight: 0.5,
  },
  {
    id: "goat", name: "Goat Crawler", category: "Rock Crawler", price: 52000,
    blurb: "Solid axles, 39s on beadlocks, 4:1 low range and lockers front and rear.",
    mass: 1800, frontWeight: 0.5, wheelbase: 2.7, track: 1.85, cgAboveMount: 0.25,
    body: { length: 4.0, width: 1.9, height: 1.1, style: "crawler", color: "#5d6b2f", overhangF: 0.55, overhangR: 0.75 },
    engineId: "v8-57", bay: 2, engineBehindAxle: 0.15,
    tyre: { diameterIn: 39, widthMm: 345, rimIn: 17, psi: 14, rim: "beadlock" },
    suspension: { restLength: 0.48, kFront: 26000, kRear: 26000, damping: 2600, solidFront: true, solidRear: true },
    fenderClearance: 0.12, transmission: "auto", gears: [4.0, 2.4, 1.5, 1.0], reverseRatio: -3.6, finalDrive: 4.88, lowRange: 4.0,
    fullTime: false, diffs: { front: "elocker", rear: "elocker" }, axleCap: 8000, shaftCap: 4500,
    brakeTorque: 13000, discRadius: 0.17, maxSteer: 0.7, cdA: 1.4, fuelTank: 60, radiator: 1700, intakeHeight: 0.7,
  },
  {
    id: "sidewinder", name: "Sidewinder", category: "Off-road Buggy", price: 46000,
    blurb: "Mid-engine turbo tube buggy with 55 cm of travel and a sequential box.",
    mass: 1050, frontWeight: 0.42, wheelbase: 2.9, track: 1.9, cgAboveMount: 0.3,
    body: { length: 4.1, width: 2.0, height: 1.2, style: "buggy", color: "#d8cfb4", overhangF: 0.6, overhangR: 0.6 },
    engineId: "i4-27t", bay: 1, engineBehindAxle: 2.3,
    tyre: { diameterIn: 35, widthMm: 315, rimIn: 15, psi: 22, rim: "beadlock" },
    suspension: { restLength: 0.55, kFront: 18000, kRear: 22000, damping: 1900, solidFront: false, solidRear: false },
    fenderClearance: 0.1, transmission: "sequential", gears: [3.3, 2.2, 1.6, 1.25, 1.0], reverseRatio: -3.3, finalDrive: 4.1, lowRange: 2.0,
    fullTime: false, diffs: { front: "open", rear: "lsd" }, axleCap: 3600, shaftCap: 2500,
    brakeTorque: 9000, discRadius: 0.16, maxSteer: 0.55, cdA: 1.1, fuelTank: 70, radiator: 1300, intakeHeight: 0.8,
  },
  {
    id: "atlas", name: "Atlas Expedition", category: "Heavy-duty Expedition Truck", price: 90000,
    blurb: "4.2 t overlander. V8 diesel, 37s, full-time 4WD, lockers both ends, huge tank.",
    mass: 4200, frontWeight: 0.55, wheelbase: 3.6, track: 1.9, cgAboveMount: 0.6,
    body: { length: 6.2, width: 2.3, height: 2.3, style: "expedition", color: "#a39274", overhangF: 1.0, overhangR: 1.6 },
    engineId: "v8-45td", bay: 3, engineBehindAxle: 0.4,
    tyre: { diameterIn: 37, widthMm: 365, rimIn: 20, psi: 45, rim: "steel" },
    suspension: { restLength: 0.38, kFront: 120000, kRear: 130000, damping: 9000, solidFront: true, solidRear: true },
    fenderClearance: 0.04, transmission: "auto", gears: [5.0, 3.0, 1.9, 1.4, 1.0, 0.8], reverseRatio: -4.5, finalDrive: 4.1, lowRange: 2.9,
    fullTime: true, diffs: { front: "elocker", rear: "elocker" }, axleCap: 10000, shaftCap: 6500,
    brakeTorque: 30000, discRadius: 0.21, maxSteer: 0.5, cdA: 2.6, fuelTank: 200, radiator: 2400, intakeHeight: 1.1,
  },
  {
    id: "pioneer", name: "Pioneer '78", category: "Classic 4x4", price: 24000,
    blurb: "Leaf-sprung solid axles, straight six, 4-speed manual. Honest and simple.",
    mass: 1700, frontWeight: 0.55, wheelbase: 2.55, track: 1.45, cgAboveMount: 0.38,
    body: { length: 4.1, width: 1.7, height: 1.5, style: "classic", color: "#6b8f6a", overhangF: 0.7, overhangR: 0.9 },
    engineId: "i6-40", bay: 2, engineBehindAxle: 0.3,
    tyre: { diameterIn: 30, widthMm: 235, rimIn: 15, psi: 30, rim: "steel" },
    suspension: { restLength: 0.28, kFront: 42000, kRear: 38000, damping: 2200, solidFront: true, solidRear: true },
    fenderClearance: 0.03, transmission: "manual", gears: [4.0, 2.4, 1.5, 1.0], reverseRatio: -4.1, finalDrive: 4.1, lowRange: 2.3,
    fullTime: false, diffs: { front: "open", rear: "open" }, axleCap: 3200, shaftCap: 2200,
    brakeTorque: 8000, discRadius: 0.14, maxSteer: 0.55, cdA: 1.5, fuelTank: 65, radiator: 1100, intakeHeight: 0.5,
  },
];
export const vehicleById = (id: string): VehicleDef => VEHICLES.find((v) => v.id === id) ?? VEHICLES[0]!;
