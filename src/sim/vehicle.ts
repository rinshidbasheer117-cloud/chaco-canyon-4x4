// VehiclePhysics: rigid chassis + 4 raycast wheels, drivetrain, diffs. Uses three's math classes only.
import { Quaternion, Vector3 } from "three";
import { SURFACES, terrainNormal, type SurfaceId, type Terrain } from "./terrain";
import { torqueAt, type Range, type VehicleSpec } from "./registry";

export const PHYS_DT = 1 / 120;

export interface DriveInput {
  throttle: number; // 0..1
  brake: number; // 0..1
  steer: number; // -1 (right) .. 1 (left)
  handbrake: boolean;
}

export interface WheelState {
  compression: number;
  contact: boolean;
  omega: number;
  spin: number; // render angle
  load: number;
  slip: number; // slip ratio
  surface: SurfaceId;
  driveTorque: number;
}

const _v = new Vector3(), _w = new Vector3(), _r = new Vector3(), _f = new Vector3();
const UP = new Vector3(0, 1, 0), FWD = new Vector3(0, 0, 1);
const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));

export class VehicleSim {
  pos = new Vector3();
  q = new Quaternion();
  vel = new Vector3();
  angVel = new Vector3();
  prevPos = new Vector3();
  prevQ = new Quaternion();
  wheels: WheelState[] = [];
  steer = 0;
  gear = 1;
  rpm = 0;
  engineTorque = 0;
  range: Range = "4H";
  frontLock = false;
  rearLock = false;
  private shiftTimer = 0;

  constructor(public spec: VehicleSpec, public terrain: Terrain) {
    this.reset(0, 0, 0);
  }

  setSpec(spec: VehicleSpec) {
    this.spec = spec;
    this.reset(this.pos.x, this.pos.z, this.yaw());
  }

  yaw() {
    const f = FWD.clone().applyQuaternion(this.q);
    return Math.atan2(f.x, f.z);
  }

  reset(x: number, z: number, yaw: number) {
    const s = this.spec;
    let ground = -Infinity;
    for (const m of s.mounts) ground = Math.max(ground, this.terrain.height(x + m[0], z + m[2]));
    this.pos.set(x, ground + s.tyreRadius + s.restLength * 0.7 + s.cgAboveMount + 0.1, z);
    this.q.setFromAxisAngle(UP, yaw);
    this.vel.set(0, 0, 0);
    this.angVel.set(0, 0, 0);
    this.prevPos.copy(this.pos);
    this.prevQ.copy(this.q);
    this.gear = 1;
    this.wheels = s.mounts.map(() => ({ compression: 0, contact: false, omega: 0, spin: 0, load: 0, slip: 0, surface: "asphalt", driveTorque: 0 }));
  }

  /** forward speed m/s */
  speed() {
    return this.vel.dot(FWD.clone().applyQuaternion(this.q));
  }

  totalRatio() {
    const s = this.spec;
    const g = this.gear === -1 ? s.reverseRatio : s.gears[this.gear - 1];
    return g * s.finalDrive * (this.range === "4L" ? s.lowRange : 1);
  }

  step(dt: number, inp: DriveInput) {
    const s = this.spec;
    this.prevPos.copy(this.pos);
    this.prevQ.copy(this.q);
    const up = UP.clone().applyQuaternion(this.q);
    const fwdBody = FWD.clone().applyQuaternion(this.q);
    const speed = this.vel.dot(fwdBody);

    // --- gear selection (auto box; brake at standstill selects reverse)
    if (Math.abs(speed) < 0.8) {
      if (this.gear > 0 && inp.brake > 0.1 && inp.throttle < 0.05) this.gear = -1;
      else if (this.gear === -1 && inp.throttle > 0.1) this.gear = 1;
    }
    const rev = this.gear === -1;
    const throttle = rev ? inp.brake : inp.throttle;
    const brake = rev ? inp.throttle : inp.brake;

    // --- steering (rate limited, reduced at speed)
    const steerTarget = inp.steer * (s.maxSteer / (1 + Math.abs(speed) / 22));
    this.steer += clamp(steerTarget - this.steer, -dt * 2.5, dt * 2.5);

    // --- engine & transmission
    const driven = this.range === "2H" ? [2, 3] : [0, 1, 2, 3];
    let avgOmega = 0;
    for (const i of driven) avgOmega += this.wheels[i].omega;
    avgOmega /= driven.length;
    const ratio = this.totalRatio();
    const coupledRpm = (avgOmega * ratio * 60) / (2 * Math.PI);
    const e = s.engine;
    const launchRpm = e.idleRpm + throttle * (e.redlineRpm - e.idleRpm) * 0.35;
    // torque converter approximation: engine can't drop below a throttle-dependent stall speed
    this.rpm = clamp(Math.max(coupledRpm, launchRpm), e.idleRpm, e.redlineRpm + 200);
    let te = this.rpm >= e.redlineRpm ? 0 : torqueAt(e, this.rpm) * throttle;
    if (throttle < 0.05 && coupledRpm > e.idleRpm) te -= e.engineBrake * (coupledRpm / e.redlineRpm);
    // converter multiplication while slipping
    const slipFactor = coupledRpm < launchRpm ? 1 + 0.8 * (1 - Math.max(0, coupledRpm) / launchRpm) : 1;
    this.engineTorque = te;
    const shaftTorque = te * slipFactor * ratio * 0.86;
    const perWheel = shaftTorque / driven.length;

    this.shiftTimer -= dt;
    if (this.gear > 0 && this.shiftTimer <= 0) {
      if (coupledRpm > e.redlineRpm * 0.88 && this.gear < s.gears.length) { this.gear++; this.shiftTimer = 0.5; }
      else if (coupledRpm < e.redlineRpm * 0.35 && this.gear > 1) { this.gear--; this.shiftTimer = 0.5; }
    }

    const force = new Vector3(0, -9.81 * s.mass, 0);
    const torque = new Vector3();

    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.driveTorque = driven.includes(i) ? perWheel : 0;
      const isFront = i < 2;
      const mount = _v.set(...s.mounts[i]).applyQuaternion(this.q).add(this.pos);
      const surfId = this.terrain.surface(mount.x, mount.z);
      const surf = SURFACES[surfId];
      w.surface = surfId;
      const ground = this.terrain.height(mount.x, mount.z) - surf.sink;
      const I = s.wheelInertia;
      const r = s.tyreRadius;
      const bTorque = brake * s.brakeTorque * (isFront ? 0.3 : 0.2) + (inp.handbrake && !isFront ? 4000 : 0);
      const d = up.y > 0.25 ? (mount.y - ground) / up.y : Infinity;
      const x = s.restLength + r - d;
      if (x <= 0) {
        w.contact = false; w.load = 0; w.compression = 0; w.slip = 0;
        w.omega += (dt * w.driveTorque) / I;
        w.omega = applyBrake(w.omega, (dt * (bTorque + 5)) / I);
        continue;
      }
      w.contact = true;
      const travel = s.restLength;
      const xc = Math.min(x, travel);
      const compVel = (xc - w.compression) / dt;
      w.compression = xc;
      const k = isFront ? s.suspension.kFront : s.suspension.kRear;
      let fs = k * xc + s.suspension.damping * compVel;
      if (x > travel) fs += (x - travel) * k * 12 + Math.max(0, compVel) * s.suspension.damping * 2;
      fs = Math.max(0, fs);
      w.load = fs;

      const cp = mount.clone().addScaledVector(up, -d);
      const [nx, ny, nz] = terrainNormal(this.terrain, cp.x, cp.z);
      const n = new Vector3(nx, ny, nz);
      const st = isFront ? this.steer : 0;
      const hdg = new Vector3(Math.sin(st), 0, Math.cos(st)).applyQuaternion(this.q);
      const fwd = hdg.addScaledVector(n, -hdg.dot(n)).normalize();
      const side = new Vector3().crossVectors(n, fwd);
      _r.copy(cp).sub(this.pos);
      const vcp = _w.crossVectors(this.angVel, _r).add(this.vel);
      const vLong = vcp.dot(fwd);
      const vLat = vcp.dot(side);
      const maxF = surf.grip * 1.05 * fs;

      // lateral: slip-angle model, viscous at low speed for stability
      const alpha = Math.atan2(vLat, Math.max(Math.abs(vLong), 3));
      let fy = -maxF * Math.tanh(alpha * 7);

      // longitudinal: implicit wheel/tyre solve
      const cx = maxF * 4 + 50;
      let om = (w.omega + (dt / I) * (w.driveTorque + cx * r * vLong)) / (1 + (dt * cx * r * r) / I);
      let fx = cx * (om * r - vLong);
      if (Math.abs(fx) > maxF) {
        fx = Math.sign(fx) * maxF;
        om = w.omega + (dt * (w.driveTorque - fx * r)) / I;
      }
      om = applyBrake(om, (dt * bTorque) / I);
      fx = clamp(cx * (om * r - vLong), -maxF, maxF);
      w.omega = om;
      w.slip = (om * r - vLong) / Math.max(Math.abs(vLong), 1);
      // rolling resistance (sand/mud sinkage increases it)
      fx -= Math.sign(vLong) * fs * surf.rolling * Math.min(1, Math.abs(vLong) * 2);
      // friction circle
      const comb = Math.hypot(fx, fy);
      if (comb > maxF) { fx *= maxF / comb; fy *= maxF / comb; }

      _f.copy(up).multiplyScalar(fs).addScaledVector(fwd, fx).addScaledVector(side, fy);
      force.add(_f);
      torque.add(new Vector3().crossVectors(_r, _f));
    }

    // --- differentials: locks are velocity constraints, open diffs split torque equally (above)
    const W = this.wheels;
    const lockPair = (a: number, b: number, amt: number) => {
      const m = (W[a].omega + W[b].omega) / 2;
      W[a].omega += (m - W[a].omega) * amt;
      W[b].omega += (m - W[b].omega) * amt;
    };
    if (this.frontLock) lockPair(0, 1, 1);
    if (this.rearLock) lockPair(2, 3, 1);
    if (this.range !== "2H") {
      // part-time transfer case: front and rear driveshafts locked together
      const f = (W[0].omega + W[1].omega) / 2, rr = (W[2].omega + W[3].omega) / 2, m = (f + rr) / 2;
      W[0].omega += m - f; W[1].omega += m - f; W[2].omega += m - rr; W[3].omega += m - rr;
    }
    for (const w of W) w.spin += w.omega * dt;

    // --- body collision with terrain (penalty contacts at hull corners)
    const { length: L, width: Wd, height: H } = s.body;
    for (const cy of [-s.cgAboveMount + 0.05, H * 0.9]) for (const cxs of [-1, 1]) for (const czs of [-1, 1]) {
      const c = new Vector3((cxs * Wd) / 2, cy, (czs * L) / 2).applyQuaternion(this.q).add(this.pos);
      const pen = this.terrain.height(c.x, c.z) - c.y;
      if (pen > 0) {
        const [nx, ny, nz] = terrainNormal(this.terrain, c.x, c.z);
        const n = new Vector3(nx, ny, nz);
        _r.copy(c).sub(this.pos);
        const vc = new Vector3().crossVectors(this.angVel, _r).add(this.vel);
        const vn = vc.dot(n);
        const fn = Math.max(0, pen * s.mass * 300 - vn * s.mass * 8);
        const vt = vc.clone().addScaledVector(n, -vn);
        const ft = vt.lengthSq() > 1e-6 ? vt.normalize().multiplyScalar(-Math.min(fn * 0.6, vt.length() * s.mass * 4)) : new Vector3();
        const fc = n.multiplyScalar(fn).add(ft);
        force.add(fc);
        torque.add(new Vector3().crossVectors(_r, fc));
      }
    }

    // --- aero drag
    force.addScaledVector(this.vel, -0.6 * s.cdA * this.vel.length());

    // --- integrate (semi-implicit Euler)
    this.vel.addScaledVector(force, dt / s.mass);
    this.pos.addScaledVector(this.vel, dt);
    const qi = this.q.clone().invert();
    const tb = torque.applyQuaternion(qi);
    const wb = this.angVel.clone().applyQuaternion(qi);
    const [ix, iy, iz] = s.inertia;
    const Iw = new Vector3(wb.x * ix, wb.y * iy, wb.z * iz);
    const gyro = new Vector3().crossVectors(wb, Iw);
    wb.x += ((tb.x - gyro.x) / ix) * dt;
    wb.y += ((tb.y - gyro.y) / iy) * dt;
    wb.z += ((tb.z - gyro.z) / iz) * dt;
    wb.multiplyScalar(Math.exp(-0.15 * dt));
    this.angVel.copy(wb.applyQuaternion(this.q));
    const a = this.angVel;
    const dq = new Quaternion(a.x * dt * 0.5, a.y * dt * 0.5, a.z * dt * 0.5, 0).multiply(this.q);
    this.q.set(this.q.x + dq.x, this.q.y + dq.y, this.q.z + dq.z, this.q.w + dq.w).normalize();
  }

  /** world-space centre of gravity height above local ground */
  cgHeight() {
    return this.pos.y - this.terrain.height(this.pos.x, this.pos.z);
  }
}

function applyBrake(omega: number, step: number) {
  if (Math.abs(omega) <= step) return 0;
  return omega - Math.sign(omega) * step;
}
