import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { canyonTerrain, POIS, SURFACES } from "@/sim/terrain";
import { deriveSpec } from "@/sim/build";
import { PHYS_DT, VehicleSim, telemetry, type DriveInput, type Telemetry } from "@/sim/vehicle";
import { World, Atmosphere, type WorldState } from "./World";
import { VehicleModel } from "./VehicleModel";
import { Hud, TouchControls, type TouchState } from "./Hud";
import { Garage } from "./Garage";
import { currentBuild, discover, getGame, useGame, updateSettings } from "./store";

export type CamMode = "chase" | "close" | "cockpit" | "bonnet" | "wheel" | "drone";
export const CAMS: CamMode[] = ["chase", "close", "cockpit", "bonnet", "wheel", "drone"];

function useKeys() {
  const keys = useRef(new Set<string>());
  useEffect(() => {
    const d = (e: KeyboardEvent) => { if ((e.target as HTMLElement)?.tagName === "INPUT") return; keys.current.add(e.code); };
    const u = (e: KeyboardEvent) => keys.current.delete(e.code);
    window.addEventListener("keydown", d); window.addEventListener("keyup", u);
    return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); };
  }, []);
  return keys;
}

/** pooled dust / mud / water particles emitted from wheel contact */
function Particles({ simRef }: { simRef: React.MutableRefObject<VehicleSim> }) {
  const N = 700;
  const st = useMemo(() => ({ p: new Float32Array(N * 3), v: new Float32Array(N * 3), life: new Float32Array(N), c: new Float32Array(N * 3), i: 0 }), []);
  const pts = useMemo(() => {
    const g = new THREE.BufferGeometry();
    g.setAttribute("position", new THREE.BufferAttribute(st.p, 3));
    g.setAttribute("color", new THREE.BufferAttribute(st.c, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ size: 0.5, vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }));
  }, [st]);
  useFrame((_, dtr) => {
    const dt = Math.min(dtr, 0.05);
    const sim = simRef.current;
    for (const w of sim.wheels) {
      if (!w.contact) continue;
      const surf = SURFACES[w.surface];
      const slipV = Math.abs(w.slip) * 4 + Math.abs(sim.speed()) * 0.15;
      const water = w.inWater;
      const rate = water ? slipV * 3 : surf.id === "mud" ? slipV * 2 : surf.dust * slipV * (1 - sim.env.wetness);
      let n = Math.floor(rate * dt * 30 + Math.random());
      while (n-- > 0) {
        const k = st.i++ % N;
        st.p[k * 3] = w.center.x + (Math.random() - 0.5) * 0.4; st.p[k * 3 + 1] = w.center.y - sim.spec.tyre.radius * 0.6; st.p[k * 3 + 2] = w.center.z + (Math.random() - 0.5) * 0.4;
        st.v[k * 3] = -sim.vel.x * 0.2 + (Math.random() - 0.5) * 2; st.v[k * 3 + 1] = 1 + Math.random() * (water ? 3 : 1.5); st.v[k * 3 + 2] = -sim.vel.z * 0.2 + (Math.random() - 0.5) * 2;
        const col: [number, number, number] = water ? [0.8, 0.88, 0.92] : surf.color;
        st.c[k * 3] = col[0]; st.c[k * 3 + 1] = col[1]; st.c[k * 3 + 2] = col[2];
        st.life[k] = water || surf.id === "mud" ? 0.8 : 2.2;
      }
    }
    for (let k = 0; k < N; k++) {
      const lf = st.life[k] ?? 0;
      if (lf <= 0) { st.p[k * 3 + 1] = -9999; continue; }
      st.life[k] = lf - dt;
      const heavy = st.life[k]! < 1 ? 9.8 : 0.6;
      st.v[k * 3 + 1] = (st.v[k * 3 + 1] ?? 0) - heavy * dt;
      for (let a = 0; a < 3; a++) st.p[k * 3 + a] = (st.p[k * 3 + a] ?? 0) + (st.v[k * 3 + a] ?? 0) * dt;
    }
    const posAttr = pts.geometry.attributes["position"];
    const colAttr = pts.geometry.attributes["color"];
    if (posAttr) posAttr.needsUpdate = true;
    if (colAttr) colAttr.needsUpdate = true;
  });
  return <primitive object={pts} frustumCulled={false} />;
}

function WinchRope({ simRef }: { simRef: React.MutableRefObject<VehicleSim> }) {
  const line = useMemo(() => new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: "#e8711c" })), []);
  useFrame(() => {
    const w = simRef.current.winch;
    line.visible = !!w;
    if (w) { line.geometry.setFromPoints([simRef.current.winchPoint(), w.anchor]); }
  });
  return <primitive object={line} />;
}

interface Look { yaw: number; pitch: number; t: number }

function Stepper({ simRef, keys, touch, cam, look, world, onTele, onEvent, paused }: {
  simRef: React.MutableRefObject<VehicleSim>; keys: React.MutableRefObject<Set<string>>; touch: React.MutableRefObject<TouchState>;
  cam: CamMode; look: React.MutableRefObject<Look>; world: React.MutableRefObject<WorldState>;
  onTele: (t: Telemetry) => void; onEvent: (m: string) => void; paused: boolean;
}) {
  const acc = useRef(0), hudT = useRef(0), poiT = useRef(0);
  const { camera } = useThree();
  const camPos = useRef(new THREE.Vector3(0, 6, -12));
  const body = useRef<THREE.Group>(null);
  useFrame((_, delta) => {
    const sim = simRef.current;
    const k = keys.current, tc = touch.current;
    const set = getGame().settings;
    const inp: DriveInput = {
      throttle: Math.max(k.has("KeyW") || k.has("ArrowUp") ? 1 : 0, tc.throttle),
      brake: Math.max(k.has("KeyS") || k.has("ArrowDown") ? 1 : 0, tc.brake),
      steer: (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0) - (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0) + tc.steer,
      handbrake: k.has("Space") || tc.handbrake,
    };
    if (sim.winch) sim.winch.reel = k.has("KeyH") || tc.reel;
    if (!paused) {
      acc.current += Math.min(delta, 0.1);
      while (acc.current >= PHYS_DT) { sim.step(PHYS_DT, inp); acc.current -= PHYS_DT; }
      // world clock: 1 game hour per real minute at speed 1
      const w = world.current;
      w.time = (w.time + (delta / 60) * set.timeSpeed) % 24;
      const wetTarget = w.weather === "rain" ? 1 : 0;
      w.wetness += (wetTarget - w.wetness) * Math.min(1, delta / (wetTarget ? 40 : 120));
      sim.env.wetness = w.wetness;
      sim.env.ambient = 14 + 16 * Math.max(0, Math.sin(((w.time - 8) / 24) * Math.PI * 2));
    }
    const a = acc.current / PHYS_DT;
    while (sim.events.length) onEvent(sim.events.shift()!);

    /* CameraController */
    const pos = new THREE.Vector3().lerpVectors(sim.prevPos, sim.pos, a);
    const q = new THREE.Quaternion().slerpQuaternions(sim.prevQ, sim.q, a);
    const L = look.current;
    L.t += delta;
    if (L.t > 2.5) { L.yaw *= Math.exp(-3 * delta); L.pitch *= Math.exp(-3 * delta); }
    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const flat = new THREE.Vector3(fwd.x, 0, fwd.z).normalize().applyAxisAngle(new THREE.Vector3(0, 1, 0), L.yaw);
    const s = sim.spec;
    const persp = camera as THREE.PerspectiveCamera;
    if (persp.fov !== set.fov) { persp.fov = set.fov; persp.updateProjectionMatrix(); }
    camera.up.set(0, 1, 0);
    if (cam === "chase" || cam === "close" || cam === "drone") {
      const dist = (cam === "chase" ? 7 + s.def.body.length : cam === "close" ? 3.5 + s.def.body.length * 0.6 : 18) * set.camDistance;
      const h = (cam === "chase" ? 2.8 : cam === "close" ? 1.6 : 16) * set.camHeight + L.pitch * 6;
      const target = pos.clone().addScaledVector(flat, -dist).add(new THREE.Vector3(0, h, 0));
      const gh = canyonTerrain.height(target.x, target.z) + 0.8;
      if (target.y < gh) target.y = gh;
      camPos.current.lerp(target, 1 - Math.exp(-(cam === "drone" ? 2.5 : 7) * delta));
      camera.position.copy(camPos.current);
      camera.lookAt(pos.x, pos.y + 0.8, pos.z);
    } else {
      const local = cam === "cockpit" ? new THREE.Vector3(s.track * 0.2, s.def.body.height * 0.72 + 0.1, 0.1)
        : cam === "bonnet" ? new THREE.Vector3(0, s.def.body.height * 0.55 + 0.2, s.def.wheelbase / 2 + 0.2)
        : new THREE.Vector3(s.track / 2 + 0.35, -s.restLength * 0.5, s.def.wheelbase / 2 - 0.9);
      local.sub(new THREE.Vector3(...s.cog)).add(new THREE.Vector3(0, s.cog[1] * 0, 0));
      const eye = local.applyQuaternion(q).add(pos);
      camera.position.copy(eye);
      const dir = fwd.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), L.yaw);
      dir.y += L.pitch;
      camera.lookAt(eye.clone().add(dir));
      if (cam !== "wheel") camera.up.set(0, 1, 0).applyQuaternion(q);
    }

    hudT.current += delta;
    if (hudT.current > 0.1) { hudT.current = 0; onTele(telemetry(sim)); }
    poiT.current += delta;
    if (poiT.current > 1) {
      poiT.current = 0;
      for (const p of POIS) if (Math.hypot(p.x - sim.pos.x, p.z - sim.pos.z) < 18 && discover(p.id, p.reward)) onEvent(`Discovered ${p.name}! +${p.reward.toLocaleString()} cr`);
    }
    if (body.current) { body.current.position.copy(pos); body.current.quaternion.copy(q); }
  });
  return <BodyHolder ref={body} simRef={simRef} world={world} />;
}

import { forwardRef } from "react";
const BodyHolder = forwardRef<THREE.Group, { simRef: React.MutableRefObject<VehicleSim>; world: React.MutableRefObject<WorldState> }>(function BodyHolder({ simRef, world }, ref) {
  const sim = simRef.current;
  const [lights, setLights] = useState(false);
  useFrame(() => {
    const t = world.current.time;
    const want = t < 7 || t > 18.5 || world.current.weather === "dust";
    if (want !== lights) setLights(want);
  });
  return (
    <group ref={ref}>
      <VehicleModel key={JSON.stringify(sim.spec.build)} spec={sim.spec} wheels={() => simRef.current.wheels} heightOffset={() => simRef.current.heightOffset} mud={() => simRef.current.mud} lightsOn={lights} />
    </group>
  );
});

export default function Game() {
  const game = useGame();
  const build = currentBuild(game);
  const spec = useMemo(() => deriveSpec(build), [build]);
  const simRef = useRef<VehicleSim>(null as unknown as VehicleSim);
  if (!simRef.current) { simRef.current = new VehicleSim(spec, canyonTerrain); simRef.current.reset(0, 8, 0); }
  const lastSpecRef = useRef(spec);
  useEffect(() => {
    if (lastSpecRef.current !== spec) {
      const sim = simRef.current;
      const sameVehicle = sim.spec.def.id === spec.def.id;
      lastSpecRef.current = spec;
      sim.setSpec(spec);
      if (!sameVehicle) sim.repairAll();
    }
  }, [spec]);
  useEffect(() => { simRef.current.settings = { damage: game.settings.damage, autoShift: game.settings.autoShift }; }, [game.settings.damage, game.settings.autoShift]);
  const world = useRef<WorldState>({ time: game.settings.timeOfDay, weather: game.settings.weather, wetness: game.settings.weather === "rain" ? 1 : 0 });
  useEffect(() => { world.current.weather = game.settings.weather; }, [game.settings.weather]);
  useEffect(() => { world.current.time = game.settings.timeOfDay; }, [game.settings.timeOfDay]);
  // automatic weather changes every few minutes
  useEffect(() => {
    if (!game.settings.autoWeather) return;
    const id = setInterval(() => {
      const opts = ["clear", "clear", "overcast", "rain", "dust"] as const;
      updateSettings({ weather: opts[Math.floor(Math.random() * opts.length)] ?? "clear" });
    }, 240000);
    return () => clearInterval(id);
  }, [game.settings.autoWeather]);

  const keys = useKeys();
  const touch = useRef<TouchState>({ throttle: 0, brake: 0, steer: 0, handbrake: false, reel: false });
  const [cam, setCam] = useState<CamMode>("chase");
  const [tele, setTele] = useState<Telemetry | null>(null);
  const [garage, setGarage] = useState(false);
  const [toasts, setToasts] = useState<{ id: number; msg: string }[]>([]);
  const [ready, setReady] = useState(false);
  const look = useRef<Look>({ yaw: 0, pitch: 0, t: 99 });
  const onEvent = (msg: string) => {
    const id = Math.random();
    setToasts((t) => [...t.slice(-3), { id, msg }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 3500);
  };

  const actions = useMemo(() => ({
    cam: () => setCam((c) => CAMS[(CAMS.indexOf(c) + 1) % CAMS.length] ?? "chase"),
    range: (r: "2H" | "4H" | "4L") => simRef.current.setRange(r),
    lock: (w: "front" | "rear" | "center") => simRef.current.toggleLock(w),
    reset: () => { const s = simRef.current; s.reset(s.pos.x, s.pos.z, s.yaw()); s.restartEngine(); },
    winch: () => simRef.current.toggleWinch(),
    boards: () => simRef.current.deployBoards(),
    spare: () => simRef.current.fitSpare(),
    garage: () => setGarage(true),
    home: () => { simRef.current.reset(0, 8, 0); },
  }), []);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (garage || (e.target as HTMLElement)?.tagName === "INPUT") return;
      const s = simRef.current;
      const map: Record<string, () => void> = {
        KeyC: actions.cam, Digit1: () => actions.range("2H"), Digit2: () => actions.range("4H"), Digit3: () => actions.range("4L"),
        KeyF: () => actions.lock("front"), KeyL: () => actions.lock("rear"), KeyK: () => actions.lock("center"),
        KeyR: actions.reset, KeyG: actions.winch, KeyB: actions.boards, KeyT: actions.spare, KeyM: actions.garage,
        KeyE: () => s.shift(1), KeyQ: () => s.shift(-1), BracketRight: () => s.adjustRide(0.01), BracketLeft: () => s.adjustRide(-0.01),
      };
      map[e.code]?.();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [actions, garage]);

  // look-around: drag on the canvas
  const drag = useRef<{ x: number; y: number } | null>(null);
  return (
    <div className="relative h-[100dvh] w-screen select-none overflow-hidden bg-background" data-scene-ready={ready ? "true" : undefined}>
      <div className="absolute inset-0"
        onPointerDown={(e) => { drag.current = { x: e.clientX, y: e.clientY }; }}
        onPointerMove={(e) => {
          if (!drag.current) return;
          const sens = game.settings.sensitivity * 0.005;
          look.current.yaw -= (e.clientX - drag.current.x) * sens; look.current.pitch = Math.max(-0.8, Math.min(0.8, look.current.pitch - (e.clientY - drag.current.y) * sens));
          look.current.t = 0; drag.current = { x: e.clientX, y: e.clientY };
        }}
        onPointerUp={() => (drag.current = null)} onPointerLeave={() => (drag.current = null)}>
        <Canvas shadows dpr={[1, 1.5]} camera={{ fov: 60, near: 0.1, far: 4000, position: [0, 6, -12] }} onCreated={() => setReady(true)}>
          <color attach="background" args={["#d9b48f"]} />
          <fog attach="fog" args={["#d9b48f", 60, 650]} />
          <Atmosphere world={world} target={() => simRef.current.pos} />
          <World discovered={game.discovered} />
          <Stepper simRef={simRef} keys={keys} touch={touch} cam={cam} look={look} world={world} onTele={setTele} onEvent={onEvent} paused={garage} />
          <Particles simRef={simRef} />
          <WinchRope simRef={simRef} />
        </Canvas>
      </div>
      <Hud tele={tele} cam={cam} actions={actions} world={world} />
      <TouchControls touch={touch} actions={actions} />
      <div className="pointer-events-none absolute left-1/2 top-16 flex -translate-x-1/2 flex-col items-center gap-2">
        {toasts.map((t) => <div key={t.id} className="hud-panel px-4 py-2 hud-value text-sm text-foreground">{t.msg}</div>)}
      </div>
      {garage && <Garage onClose={() => setGarage(false)} sim={simRef.current} onEvent={onEvent} />}
    </div>
  );
}
