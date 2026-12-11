// VehiclePhysics: rigid chassis + 4 raycast wheels (SuspensionSystem, TyreSystem, BrakeSystem),
// TransmissionSystem, DifferentialSystem, VehicleDamage, water, winch. Uses three's math classes only.
import { Quaternion, Vector3 } from "three";
import { SURFACES, terrainNormal, type SurfaceId, type Terrain } from "./terrain";
import { EngineState } from "./engine";
import type { VehicleSpec } from "./build";
import type { DiffType, Range } from "./vehicles";

export const PHYS_DT = 1 / 120;

export interface DriveInput { throttle: number; brake: number; steer: number; handbrake: boolean }
export interface SimSettings { damage: boolean; autoShift: boolean }
export interface Env { wetness: number; ambient: number }

export interface WheelState {
  compression: number; contact: boolean; omega: number; spin: number; load: number; slip: number; slipLat: number;
  surface: SurfaceId; driveTorque: number; deflection: number; psi: number; flat: boolean; suspDamage: number;
  axleDamage: number; inWater: boolean; steer: number; sink: number;
  center: Vector3; // world wheel centre (render/particles)
}

const UP = new Vector3(0, 1, 0), FWD = new Vector3(0, 0, 1);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const v3 = () => new Vector3();

export class VehicleSim {
  pos = v3(); q = new Quaternion(); vel = v3(); angVel = v3(); prevPos = v3(); prevQ = new Quaternion();
  wheels: WheelState[] = [];
  steer = 0; gear = 1; rpm = 0; engineTorque = 0; wheelPowerW = 0;
  range: Range = "4H"; frontLock = false; rearLock = false; centerLock = false;
  engine = new EngineState();
  settings: SimSettings = { damage: false, autoShift: true };
  env: Env = { wetness: 0, ambient: 25 };
  transTemp = 70; brakeTemp: [number, number] = [60, 60]; brakePedal = 0;
  shaftDamage: [number, number] = [0, 0]; // front, rear
  mud = 0; heightOffset = 0; // air ride live offset
  impact = 0; // recent hull impact speed (m/s), decays for visual effects
  winch: { anchor: Vector3; rope: number; reel: boolean } | null = null;
  boards: { x: number; z: number; uses: number }[] = [];
  spares = 0;
  events: string[] = [];
  private shiftTimer = 0; private eventCooldown: Record<string, number> = {};

  constructor(public spec: VehicleSpec, public terrain: Terrain) { this.reset(0, 0, 0); this.spares = spec.ext.spare ? 1 : 0; }

  /** swap in a new spec without losing position (after workshop changes) */
  setSpec(spec: VehicleSpec) { this.spec = spec; this.spares = spec.ext.spare ? Math.max(this.spares, 1) : 0; this.reset(this.pos.x, this.pos.z, this.yaw()); }
  yaw() { const f = FWD.clone().applyQuaternion(this.q); return Math.atan2(f.x, f.z); }
  speed() { return this.vel.dot(FWD.clone().applyQuaternion(this.q)); }
  emit(msg: string) { if ((this.eventCooldown[msg] ?? 0) > 0) return; this.eventCooldown[msg] = 4; this.events.push(msg); }

  reset(x: number, z: number, yaw: number) {
    const s = this.spec;
    let ground = -Infinity;
    for (const m of s.mounts) ground = Math.max(ground, this.terrain.height(x + m[0], z + m[2]));
    this.pos.set(x, ground + s.tyre.radius + s.restLength * 0.7 - (s.mounts[0]?.[1] ?? 0) + 0.15, z);
    this.q.setFromAxisAngle(UP, yaw);
    this.vel.set(0, 0, 0); this.angVel.set(0, 0, 0);
    this.impact = 0;
    this.prevPos.copy(this.pos); this.prevQ.copy(this.q);
    this.gear = 1; this.winch = null;
    if (s.trans.fullTime && this.range === "2H") this.range = "4H";
    const old = this.wheels;
    this.wheels = s.mounts.map((_, i) => ({
      compression: 0, contact: false, omega: 0, spin: 0, load: 0, slip: 0, slipLat: 0, surface: "asphalt", driveTorque: 0, deflection: 0,
      psi: old[i]?.flat ? 2 : i < 2 ? s.tyre.psiF : s.tyre.psiR, flat: old[i]?.flat ?? false, suspDamage: old[i]?.suspDamage ?? 0,
      axleDamage: old[i]?.axleDamage ?? 0, inWater: false, steer: 0, sink: 0, center: v3(),
    }));
  }

  repairAll() {
    this.engine.damage = 0; this.engine.coolingDamage = 0; this.engine.stalled = false;
    this.shaftDamage = [0, 0]; this.transTemp = 70;
    for (const w of this.wheels) { w.flat = false; w.suspDamage = 0; w.axleDamage = 0; }
    this.wheels.forEach((w, i) => (w.psi = i < 2 ? this.spec.tyre.psiF : this.spec.tyre.psiR));
  }

  totalRatio() {
    const t = this.spec.trans;
    const g = this.gear === -1 ? t.reverse : (t.gears[this.gear - 1] ?? t.gears[0] ?? 1);
    return g * t.finalDrive * (this.range === "4L" ? t.lowRange : 1);
  }
  setRange(r: Range) {
    if (r === "2H" && this.spec.trans.fullTime) { this.emit("Full-time 4WD: 2H not available"); return; }
    if ((r === "4L" || this.range === "4L") && Math.abs(this.speed()) > 3) { this.emit("Slow below 10 km/h to shift low range"); return; }
    this.range = r;
  }
  toggleLock(which: "front" | "rear" | "center") {
    if (which === "center") {
      if (!this.spec.trans.fullTime) { this.emit("Part-time case: centre is always locked in 4H/4L"); return; }
      this.centerLock = !this.centerLock; return;
    }
    const type = this.spec.diffs[which];
    if (type !== "elocker") { this.emit(`${which === "front" ? "Front" : "Rear"} diff is ${DIFF_NAME[type]} — no selectable locker`); return; }
    if (which === "front") this.frontLock = !this.frontLock; else this.rearLock = !this.rearLock;
  }
  shift(d: 1 | -1) {
    if (this.shiftTimer > 0) return;
    const n = this.spec.trans.gears.length;
    const g = this.gear === -1 ? 0 : this.gear;
    let next = clamp(g + d, -1, n);
    if (next === 0) next = d > 0 ? 1 : -1;
    if (next === -1 && Math.abs(this.speed()) > 1.5) return;
    this.gear = next; this.shiftTimer = this.spec.trans.shiftTime;
  }
  adjustRide(d: number) {
    if (!this.spec.airRide) { this.emit("Ride height adjust needs air suspension"); return; }
    this.heightOffset = clamp(this.heightOffset + d, -0.05, 0.05);
  }
  winchPoint() { return new Vector3(0, this.spec.anchors.front[1] - this.spec.cog[1], this.spec.anchors.front[2] - this.spec.cog[2] + 0.1).applyQuaternion(this.q).add(this.pos); }
  toggleWinch() {
    if (!this.spec.ext.winchForce) { this.emit("No winch installed"); return; }
    if (this.winch) { this.winch = null; return; }
    const wp = this.winchPoint();
    let best: Vector3 | null = null, bd = 35;
    for (const a of this.terrain.anchors?.() ?? []) {
      const d = wp.distanceTo(_a.set(a[0], a[1], a[2]));
      if (d < bd) { bd = d; best = _a.clone(); }
    }
    if (!best) { this.emit("No anchor within 35 m"); return; }
    this.winch = { anchor: best, rope: bd, reel: false };
  }
  deployBoards() {
    if (!this.spec.ext.boards) { this.emit("No traction boards carried"); return; }
    this.boards = this.wheels.filter((_, i) => i >= 2 || this.range !== "2H").map((w) => ({ x: w.center.x, z: w.center.z, uses: 1 }));
    this.emit("Traction boards deployed");
  }
  fitSpare() {
    const w = this.wheels.find((x) => x.flat);
    if (!w) { this.emit("No flat tyre"); return; }
    if (this.spares <= 0) { this.emit("No spare carried"); return; }
    if (Math.abs(this.speed()) > 0.5) { this.emit("Stop to change a tyre"); return; }
    w.flat = false; w.psi = this.spec.tyre.psiR; this.spares--; this.emit("Spare fitted");
  }
  restartEngine() { if (this.engine.damage < 1) this.engine.stalled = false; }

  step(dt: number, inp: DriveInput) {
    const s = this.spec, dmg = this.settings.damage;
    this.impact *= Math.exp(-6 * dt);
    for (const k in this.eventCooldown) this.eventCooldown[k] = (this.eventCooldown[k] ?? 0) - dt;
    this.prevPos.copy(this.pos); this.prevQ.copy(this.q);
    const up = UP.clone().applyQuaternion(this.q);
    const fwdBody = FWD.clone().applyQuaternion(this.q);
    const speed = this.vel.dot(fwdBody);
    const tr = s.trans;

    /* ---- TransmissionSystem: gear selection ---- */
    const autoMode = tr.type === "auto" || this.settings.autoShift;
    if (autoMode && Math.abs(speed) < 0.8) {
      if (this.gear > 0 && inp.brake > 0.1 && inp.throttle < 0.05) this.gear = -1;
      else if (this.gear === -1 && inp.throttle > 0.1) this.gear = 1;
    }
    const rev = this.gear === -1 && autoMode;
    const throttle = rev ? inp.brake : inp.throttle;
    const brakeIn = rev ? inp.throttle : inp.brake;
    this.brakePedal += (brakeIn - this.brakePedal) * (1 - Math.exp(-dt / s.brakes.tau));

    /* ---- steering with Ackermann ---- */
    const steerTarget = inp.steer * (s.maxSteer / (1 + Math.abs(speed) / 22));
    this.steer += clamp(steerTarget - this.steer, -dt * 2.5, dt * 2.5);
    const wb = s.def.wheelbase;
    if (Math.abs(this.steer) > 1e-4) {
      const R = wb / Math.tan(Math.abs(this.steer)), sg = Math.sign(this.steer);
      const inner = Math.atan(wb / (R - s.track / 2)), outer = Math.atan(wb / (R + s.track / 2));
      // +steer = left; left wheel (index 1, x<0? mounts[1] is -x) — mounts[0] is +x (left in our +z fwd frame)
      this.wheels[0]!.steer = sg * (sg > 0 ? inner : outer);
      this.wheels[1]!.steer = sg * (sg > 0 ? outer : inner);
    } else { this.wheels[0]!.steer = this.wheels[1]!.steer = 0; }

    /* ---- drive split (transfer case / centre diff) ---- */
    const frontOk = this.shaftDamage[0] < 1, rearOk = this.shaftDamage[1] < 1;
    let split: [number, number] = this.range === "2H" ? [0, 1] : tr.fullTime ? [0.4, 0.6] : [0.5, 0.5];
    split = [frontOk ? split[0] : 0, rearOk ? split[1] : 0];
    const centreLocked = this.range !== "2H" && (!tr.fullTime || this.centerLock || this.range === "4L");
    const W = this.wheels;
    const axleOmega = (a: number) => (W[a * 2]!.omega + W[a * 2 + 1]!.omega) / 2;
    const sumSplit = split[0] + split[1] || 1;
    const avgOmega = (axleOmega(0) * split[0] + axleOmega(1) * split[1]) / sumSplit;

    /* ---- EngineSystem ---- */
    const ratio = this.totalRatio();
    const e = s.engine, ed = e.def;
    const coupledRpm = (avgOmega * ratio * 60) / (2 * Math.PI);
    const launchRpm = ed.idleRpm + throttle * (Math.min(e.revLimit, ed.redlineRpm) - ed.idleRpm) * (tr.converter ? 0.35 : 0.3);
    this.rpm = clamp(Math.max(coupledRpm, launchRpm), ed.idleRpm, e.revLimit + 300);
    const intakeSub = this.intakeSubmerged();
    if (intakeSub && !this.engine.stalled && this.engine.damage < 1) {
      this.engine.stalled = true;
      if (dmg) { this.engine.damage = 1; this.emit("HYDROLOCK — water entered the intake"); } else this.emit("Engine stalled in deep water (R to recover)");
    }
    const limiter = this.rpm >= e.revLimit;
    let te = this.engine.step(e, dt, this.rpm, limiter ? 0 : throttle, this.env.ambient, speed, s.def.radiator, s.def.fuelTank, dmg);
    if (throttle < 0.05 && coupledRpm > ed.idleRpm && !this.engine.stalled) te -= ed.engineBrake * (coupledRpm / ed.redlineRpm);
    this.shiftTimer -= dt;
    if (this.shiftTimer > 0) te *= tr.converter ? 0.55 : 0.05; // torque cut while shifting (converter keeps partial drive)
    const slipping = coupledRpm < launchRpm;
    const mult = tr.converter && slipping ? 1 + 0.9 * (1 - Math.max(0, coupledRpm) / launchRpm) : 1;
    if (!tr.converter && slipping && throttle < 0.05) te = 0; // clutch disengaged
    this.engineTorque = te;
    let shaft = te * mult * ratio * tr.efficiency;
    // converter / clutch slip heats the transmission
    if (slipping) this.transTemp += ((Math.abs(te) * (launchRpm - Math.max(0, coupledRpm)) * 0.105) / (tr.converter ? 40000 : 80000)) * dt;
    this.transTemp += ((this.env.ambient + 45 - this.transTemp) / 90) * dt;
    if (dmg && this.transTemp > 130) this.engine.damage = Math.min(1, this.engine.damage + dt * 0.002);

    /* ---- auto shift ---- */
    if (autoMode && this.gear > 0 && this.shiftTimer <= 0) {
      if (coupledRpm > e.revLimit * (ed.diesel ? 0.92 : 0.9) && this.gear < tr.gears.length) { this.gear++; this.shiftTimer = tr.shiftTime; }
      else if (coupledRpm < e.revLimit * 0.33 && this.gear > 1) { this.gear--; this.shiftTimer = tr.shiftTime; }
    }
    if (dmg && coupledRpm > e.revLimit * 1.15) this.emit("Over-rev! Engine damage");

    /* ---- driveshaft & axle strength ---- */
    const perAxle: [number, number] = [shaft * split[0] / sumSplit, shaft * split[1] / sumSplit];
    for (let a = 0 as 0 | 1; a < 2; a = (a + 1) as 0 | 1) {
      const sh = Math.abs(perAxle[a]) / (s.trans.finalDrive);
      if (dmg && sh > s.shaftCap) {
        this.shaftDamage[a] = Math.min(1, this.shaftDamage[a] + dt * (sh / s.shaftCap - 1) * 1.5);
        if (this.shaftDamage[a] >= 1) this.emit(`${a ? "Rear" : "Front"} driveshaft snapped`);
      }
    }
    const wheelTorque = [0, 1, 2, 3].map((i) => perAxle[i < 2 ? 0 : 1] / 2);

    /* ---- pass 1: suspension geometry ---- */
    const geo = W.map((w, i) => {
      const mount = v3().set(...s.mounts[i]!).applyQuaternion(this.q).add(this.pos);
      let surfId = this.terrain.surface(mount.x, mount.z);
      const board = this.boards.find((b) => b.uses > 0 && Math.hypot(b.x - mount.x, b.z - mount.z) < 1.2);
      const surf = SURFACES[surfId];
      w.surface = surfId;
      const psi = w.flat ? 2 : w.psi;
      // TyreSystem: sinkage – lower pressure & wider tyre float better, more load sinks deeper
      const staticLoad = (s.mass * 9.81) / 4;
      const sink = board ? 0 : surf.sink * Math.sqrt(psi / 30) * (0.27 / s.tyre.width) ** 0.5 * clamp(w.load / staticLoad, 0.3, 2);
      w.sink += (sink - w.sink) * 0.05;
      const ground = this.terrain.height(mount.x, mount.z) - w.sink;
      const r = s.tyre.radius - w.deflection - (w.flat ? 0.04 : 0);
      const d = up.y > 0.2 ? (mount.y - ground) / up.y : Infinity;
      const rest = s.restLength + this.heightOffset;
      const x = rest + r - d;
      return { mount, surfId: board ? ("asphalt" as SurfaceId) : surfId, surf: board ? { ...SURFACES.rock, grip: 1.1, rolling: 0.02 } : surf, ground, r, d, x, board };
    });
    const travelEff = W.map((w) => s.travel * (1 - w.suspDamage * 0.4) - s.rub.travelLoss);
    const comp = geo.map((g, i) => clamp(g.x, 0, travelEff[i] ?? s.travel));

    const force = new Vector3(0, -9.81 * s.mass, 0);
    const torque = v3();
    const addForceAt = (f: Vector3, p: Vector3) => { force.add(f); torque.add(v3().crossVectors(v3().subVectors(p, this.pos), f)); };

    /* ---- pass 2: wheel forces ---- */
    for (let i = 0; i < 4; i++) {
      const w = W[i]!, g = geo[i]!, isFront = i < 2;
      const I = s.wheelInertia;
      const bt = this.brakePedal * (isFront ? s.brakes.perWheelFront : s.brakes.perWheelRear) * this.brakeFade(isFront ? 0 : 1) + (inp.handbrake && !isFront ? s.brakes.handbrake : 0);
      w.driveTorque = w.axleDamage >= 1 ? 0 : wheelTorque[i]!;
      const water = this.terrain.water?.(g.mount.x, g.mount.z) ?? -Infinity;
      w.inWater = water > g.ground;
      w.center.copy(g.mount).addScaledVector(up, -(s.restLength + this.heightOffset - comp[i]!));
      if (g.x <= 0) {
        w.contact = false; w.load = 0; w.compression = 0; w.slip = 0; w.slipLat = 0;
        w.omega += (dt * w.driveTorque) / I;
        w.omega = applyBrake(w.omega, (dt * (bt + 5)) / I);
        continue;
      }
      w.contact = true;
      const xc = comp[i]!;
      const compVel = (xc - w.compression) / dt;
      w.compression = xc;
      const k = isFront ? s.kF : s.kR;
      const pre = isFront ? s.preloadF : s.preloadR;
      const prog = 1 + s.progressive * 2 * (xc / s.travel) ** 2;
      const damp = (compVel > 0 ? (isFront ? s.cCompF : s.cCompR) : (isFront ? s.cRebF : s.cRebR)) * (1 - w.suspDamage * 0.6);
      let fs = k * (xc + pre) * prog + damperForce(damp, compVel);
      // anti-roll bar couples left/right compression on the same axle (soft: lets axles articulate)
      const other = i ^ 1;
      fs += (isFront ? s.arbF : s.arbR) * k * 0.18 * (xc - comp[other]!);
      const bump = g.x - travelEff[i]!;
      if (bump > 0) {
        fs += bump * k * 14 + damperForce(damp, Math.max(0, compVel)) * 0.8;
        if (dmg && compVel > 3.2) {
          w.suspDamage = Math.min(1, w.suspDamage + ((compVel - 3.2) * 0.08) / s.suspDurability);
          this.emit("Suspension bottomed hard — damage");
        }
      }
      fs = Math.max(0, fs);
      w.load = fs;
      const cp = g.mount.clone().addScaledVector(up, -g.d);
      const [nx, ny, nz] = terrainNormal(this.terrain, cp.x, cp.z);
      const n = new Vector3(nx, ny, nz);
      const hdg = new Vector3(Math.sin(w.steer), 0, Math.cos(w.steer)).applyQuaternion(this.q);
      const fwd = hdg.addScaledVector(n, -hdg.dot(n)).normalize();
      const side = v3().crossVectors(n, fwd);
      const rp = v3().subVectors(cp, this.pos);
      const vcp = v3().crossVectors(this.angVel, rp).add(this.vel);
      const vLong = vcp.dot(fwd), vLat = vcp.dot(side);

      /* TyreSystem: grip */
      const psi = w.flat ? 2 : w.psi;
      const surf = g.surf;
      const wet = 1 - this.env.wetness * (1 - surf.wetGrip);
      // tyre deflection: pressure & sidewall set vertical stiffness
      const kTyre = 6000 * psi * (s.tyre.width / 0.27) * clamp(0.15 / s.tyre.sidewall, 0.6, 1.6) + 15000;
      const defl = clamp(fs / kTyre, 0, s.tyre.sidewall * 0.6);
      w.deflection += (defl - w.deflection) * 0.1;
      const patch = clamp(w.deflection / 0.035, 0.5, 2.5); // contact patch growth
      const pressureGrip = surf.loose ? 1 + 0.12 * (patch - 1) : 1 - 0.04 * Math.abs(patch - 1.1);
      const mu = surf.grip * wet * TREAD(s, g.surfId) * s.tyre.compound * pressureGrip * (w.flat ? 0.55 : 1) * (w.inWater ? 0.85 : 1);
      const maxF = mu * fs * Math.max(0.2, 1 - Math.max(0, fs / ((s.mass * 9.81) / 4) - 1) * 0.08); // load sensitivity must never invert grip on hard landings
      const latStiff = 7 * clamp(Math.sqrt(psi / 30), 0.45, 1.2) * (s.tyre.sidewall < 0.1 ? 1.15 : 1);
      const alpha = Math.atan2(vLat, Math.max(Math.abs(vLong), 3));
      let fy = -maxF * Math.tanh(alpha * latStiff);
      w.slipLat = alpha;
      const r = g.r;
      const cx = maxF * 4 + 50;
      let om = (w.omega + (dt / I) * (w.driveTorque + cx * r * vLong)) / (1 + (dt * cx * r * r) / I);
      let fx = cx * (om * r - vLong);
      if (Math.abs(fx) > maxF) { fx = Math.sign(fx) * maxF; om = w.omega + (dt * (w.driveTorque - fx * r)) / I; }
      /* BrakeSystem + ABS */
      let btEff = bt;
      const slipNow = (om * r - vLong) / Math.max(Math.abs(vLong), 1);
      const absLimit = s.brakes.abs === "on" ? 0.12 : s.brakes.abs === "offroad" ? 0.3 : Infinity;
      if (!inp.handbrake && Math.abs(vLong) > 1.5 && -Math.sign(vLong) * slipNow > absLimit) btEff *= 0.35;
      om = applyBrake(om, (dt * btEff) / I);
      this.brakeTemp[isFront ? 0 : 1] += (btEff * Math.abs(om) * dt) / 9000;
      fx = clamp(cx * (om * r - vLong), -maxF, maxF);
      w.omega = om;
      w.slip = (om * r - vLong) / Math.max(Math.abs(vLong), 1);
      // rolling resistance: soft tyres cost energy on hard ground, sinkage costs energy in soft ground
      const rr = surf.rolling * (surf.loose ? Math.sqrt(psi / 30) : Math.sqrt(30 / Math.max(psi, 4))) * (w.flat ? 3 : 1) * (w.inWater ? 1.6 : 1);
      fx -= fs * rr * clamp(vLong * 4, -1, 1);
      const comb = Math.hypot(fx, fy);
      if (comb > maxF) { fx *= maxF / comb; fy *= maxF / comb; }
      /* VehicleDamage: tyres & axles */
      if (dmg && !w.flat) {
        if (!s.tyre.beadlock && psi < 12 && Math.abs(fy) > 0.7 * fs && Math.abs(vLong) > 3) { w.flat = true; this.emit("Tyre debeaded — pressure too low without beadlocks"); }
        if (surf.id === "rock" && psi > 38 && compVel > 2.8) { w.flat = true; this.emit("Puncture on sharp rock"); }
      }
      if (dmg && Math.abs(w.driveTorque) > s.axleCap) {
        w.axleDamage = Math.min(1, w.axleDamage + dt * (Math.abs(w.driveTorque) / s.axleCap - 1) * 2);
        if (w.axleDamage >= 1) this.emit("Axle shaft / CV joint broken");
      }
      if (g.board && Math.abs(vLong) > 1) g.board.uses = 0;
      if (surf.id === "mud") this.mud = Math.min(1, this.mud + dt * 0.02 * Math.abs(w.omega * r) * s.ext.mudRate);
      const f = v3().copy(n).multiplyScalar(fs).addScaledVector(fwd, fx).addScaledVector(side, fy);
      addForceAt(f, cp);
    }
    for (let a = 0 as 0 | 1; a < 2; a = (a + 1) as 0 | 1) this.brakeTemp[a] += ((this.env.ambient - this.brakeTemp[a]) / 60) * s.brakes.cooling * (1 + Math.abs(speed) / 10) * dt;

    /* ---- DifferentialSystem ---- */
    const lockPair = (a: number, b: number, amt: number) => {
      const wa = W[a]!, wb = W[b]!;
      if (wa.axleDamage >= 1 || wb.axleDamage >= 1) return;
      const m = (wa.omega + wb.omega) / 2;
      wa.omega += (m - wa.omega) * amt; wb.omega += (m - wb.omega) * amt;
    };
    const diffAmt = (t: DiffType, locked: boolean, axleTorque: number) =>
      t === "spool" ? 1 : t === "auto" ? (Math.abs(axleTorque) > 50 ? 1 : 0.1) : t === "elocker" ? (locked ? 1 : 0) : t === "lsd" ? 0.12 + Math.min(0.2, Math.abs(axleTorque) / 20000) : 0;
    if (frontOk || this.range === "2H") lockPair(0, 1, diffAmt(s.diffs.front, this.frontLock, perAxle[0]));
    lockPair(2, 3, diffAmt(s.diffs.rear, this.rearLock, perAxle[1]));
    if (centreLocked && frontOk && rearOk) {
      const f = axleOmega(0), rr = axleOmega(1), m = (f + rr) / 2;
      W[0]!.omega += m - f; W[1]!.omega += m - f; W[2]!.omega += m - rr; W[3]!.omega += m - rr;
    }
    for (const w of W) w.spin += w.omega * dt;
    this.wheelPowerW = W.reduce((a, w) => a + w.driveTorque * w.omega, 0);

    /* ---- hull contacts (+ solid axle housings) ---- */
    const hullPts = s.hull.map((h, idx) => ({ p: v3().set(...h).applyQuaternion(this.q).add(this.pos), zone: idx < 2 ? "front" : idx < 4 ? "rear" : idx < 6 ? "sides" : idx < 8 ? "under" : "roof" }));
    if (s.def.suspension.solidFront) hullPts.push({ p: W[0]!.center.clone().add(W[1]!.center).multiplyScalar(0.5).addScaledVector(up, -0.14), zone: "axle" });
    if (s.def.suspension.solidRear) hullPts.push({ p: W[2]!.center.clone().add(W[3]!.center).multiplyScalar(0.5).addScaledVector(up, -0.14), zone: "axle" });
    for (const { p: c, zone } of hullPts) {
      const pen = this.terrain.height(c.x, c.z) - c.y;
      if (pen <= 0) continue;
      const [nx, ny, nz] = terrainNormal(this.terrain, c.x, c.z);
      const n = new Vector3(nx, ny, nz);
      const rp = v3().subVectors(c, this.pos);
      const vc = v3().crossVectors(this.angVel, rp).add(this.vel);
      const vn = vc.dot(n);
      const fn = Math.max(0, pen * s.mass * 300 - vn * s.mass * 8);
      const protectedZone = s.ext.protect.has(zone);
      const fric = zone === "axle" ? 0.5 : protectedZone ? 0.25 : 0.6;
      const vt = vc.clone().addScaledVector(n, -vn);
      const tangentialSpeed = vt.length();
      const ft = tangentialSpeed > 1e-3 ? vt.multiplyScalar(-Math.min(fn * fric, tangentialSpeed * s.mass * 4) / tangentialSpeed) : v3();
      this.impact = Math.max(this.impact, Math.max(0, -vn));
      addForceAt(n.multiplyScalar(fn).add(ft), c);
      if (dmg && -vn > 2.5 && !protectedZone) {
        const hit = (-vn - 2.5) * 0.06;
        if (zone === "front") { this.engine.coolingDamage = Math.min(0.8, this.engine.coolingDamage + hit); this.emit("Front impact — radiator damaged"); }
        if (zone === "under") { this.engine.damage = Math.min(1, this.engine.damage + hit * 0.5); this.emit("Underbody strike — sump damaged (fit skid plates)"); }
      }
    }

    /* ---- water: drag & buoyancy ---- */
    const wl = this.terrain.water?.(this.pos.x, this.pos.z) ?? -Infinity;
    const bottom = this.pos.y + (s.hull[4]?.[1] ?? 0);
    if (wl > bottom) {
      const depth = Math.min(wl - bottom, s.def.body.height);
      const sub = depth / s.def.body.height;
      force.y += depth * s.def.body.length * s.def.body.width * 1000 * 9.81 * 0.18;
      force.addScaledVector(this.vel, -sub * s.mass * 1.2 * (1 + this.vel.length() * 0.3));
      this.mud = Math.max(0, this.mud - dt * 0.15 * sub);
    }
    if (this.env.wetness > 0.5) this.mud = Math.max(0, this.mud - dt * 0.002);

    /* ---- winch ---- */
    if (this.winch) {
      const wp = this.winchPoint();
      const dir = v3().subVectors(this.winch.anchor, wp);
      const len = dir.length();
      if (this.winch.reel) this.winch.rope = Math.max(1.5, this.winch.rope - dt * 0.5);
      if (len > this.winch.rope) {
        const f = Math.min(s.ext.winchForce, (len - this.winch.rope) * 400000);
        addForceAt(dir.normalize().multiplyScalar(f), wp);
      }
    }

    /* ---- aero + integrate ---- */
    force.addScaledVector(this.vel, -0.6 * s.cdA * this.vel.length());
    this.vel.addScaledVector(force, dt / s.mass);
    this.pos.addScaledVector(this.vel, dt);
    const qi = this.q.clone().invert();
    const tb = torque.applyQuaternion(qi);
    const wbv = this.angVel.clone().applyQuaternion(qi);
    const [ix, iy, iz] = s.inertia;
    const gyro = v3().crossVectors(wbv, new Vector3(wbv.x * ix, wbv.y * iy, wbv.z * iz));
    wbv.x += ((tb.x - gyro.x) / ix) * dt; wbv.y += ((tb.y - gyro.y) / iy) * dt; wbv.z += ((tb.z - gyro.z) / iz) * dt;
    wbv.multiplyScalar(Math.exp(-0.15 * dt));
    this.angVel.copy(wbv.applyQuaternion(this.q));
    const a = this.angVel;
    const dq = new Quaternion(a.x * dt * 0.5, a.y * dt * 0.5, a.z * dt * 0.5, 0).multiply(this.q);
    this.q.set(this.q.x + dq.x, this.q.y + dq.y, this.q.z + dq.z, this.q.w + dq.w).normalize();

    if (dmg && this.engine.coolant > 115) this.emit("ENGINE OVERHEATING");
    if (this.engine.fuel <= 0) this.emit("Out of fuel");
  }

  intakeSubmerged() {
    const p = v3().set(0, this.spec.ext.intakeY - this.spec.cog[1], this.spec.anchors.engine[2] - this.spec.cog[2]).applyQuaternion(this.q).add(this.pos);
    const wl = this.terrain.water?.(p.x, p.z) ?? -Infinity;
    return wl > p.y;
  }
  brakeFade(axle: 0 | 1) {
    const over = this.brakeTemp[axle] - this.spec.brakes.fadeTemp;
    return over > 0 ? Math.max(0.35, 1 - over / 300) : 1;
  }
  /** CoG height above local ground */
  cgHeight() { return this.pos.y - this.terrain.height(this.pos.x, this.pos.z); }
  /** what a speedometer calibrated for stock tyres reads (m/s) */
  indicatedSpeed() {
    const W = this.wheels;
    const om = this.range === "2H" ? (W[2]!.omega + W[3]!.omega) / 2 : W.reduce((a, w) => a + w.omega, 0) / 4;
    return om * this.spec.stockTyreRadius;
  }
}

const _a = v3();
export const DIFF_NAME: Record<DiffType, string> = { open: "open", lsd: "limited-slip", elocker: "e-locker", auto: "auto-locker", spool: "spool" };
function TREAD(s: VehicleSpec, surf: SurfaceId) { return TREAD_TABLE[s.tyre.tread][surf]; }
import { TREAD_GRIP as TREAD_TABLE } from "./build";
/** Digressive shock valving: full rate below the knee, blow-off (35% rate) above, so sharp hits don't hydraulic-lock. */
export const DAMPER_KNEE = 0.5, DAMPER_BLOWOFF = 0.35;
export function damperForce(c: number, v: number) {
  const a = Math.abs(v);
  return Math.sign(v) * c * (a <= DAMPER_KNEE ? a : DAMPER_KNEE + (a - DAMPER_KNEE) * DAMPER_BLOWOFF);
}
function applyBrake(omega: number, step: number) { return Math.abs(omega) <= step ? 0 : omega - Math.sign(omega) * step; }

/** Telemetry: every dashboard value is read from live simulation state here. */
export function telemetry(sim: VehicleSim) {
  const s = sim.spec, e = sim.engine;
  return {
    speedKmh: sim.speed() * 3.6, indicatedKmh: sim.indicatedSpeed() * 3.6, rpm: sim.rpm, gear: sim.gear,
    revLimit: s.engine.revLimit, range: sim.range, centerLock: sim.centerLock, fullTime: s.trans.fullTime,
    frontLock: sim.frontLock, rearLock: sim.rearLock, diffs: s.diffs,
    torqueNm: sim.engineTorque, hp: (Math.max(0, sim.engineTorque) * sim.rpm) / 7127,
    boostBar: e.boost, iat: e.iat, coolant: e.coolant, oil: e.oil, transTemp: sim.transTemp, fuelPct: e.fuel * 100,
    fuelL: e.fuel * s.def.fuelTank, lean: e.last.lean && e.throttle > 0.5, knock: e.last.knock, knockRetard: e.last.knockRetard,
    misfire: e.last.misfire > 0.05, engineDamage: e.damage, stalled: e.stalled, brakeTemp: [...sim.brakeTemp],
    shaftDamage: [...sim.shaftDamage], cgHeight: sim.cgHeight(), lift: s.lift + sim.heightOffset, mud: sim.mud,
    winch: !!sim.winch, spares: sim.spares, ...attitude(sim.q),
    wheels: sim.wheels.map((w) => ({ slip: w.slip, comp: w.compression / s.travel, contact: w.contact, surface: w.surface, load: w.load, psi: w.flat ? 2 : w.psi, flat: w.flat, suspDamage: w.suspDamage, axleDamage: w.axleDamage })),
  };
}
function attitude(q: { x: number; y: number; z: number; w: number }) {
  // body forward = +Z, right = +X; degrees, nose-up and right-side-down positive
  const fy = 2 * (q.y * q.z - q.w * q.x), ry = 2 * (q.x * q.y + q.w * q.z);
  return { pitchDeg: (Math.asin(Math.max(-1, Math.min(1, fy))) * 180) / Math.PI, rollDeg: (Math.asin(Math.max(-1, Math.min(1, -ry))) * 180) / Math.PI };
}
export type Telemetry = ReturnType<typeof telemetry>;
