import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer } from "@react-three/drei";
import { useEffect, useMemo, useRef, useState } from "react";
import * as THREE from "three";
import { canyonTerrain, SURFACES, WORLD_SIZE } from "@/sim/terrain";
import { deriveSpec, VEHICLES, type Build } from "@/sim/registry";
import { PHYS_DT, VehicleSim, type DriveInput } from "@/sim/vehicle";
import { Hud, type HudData } from "./Hud";

type CamMode = "chase" | "cockpit" | "drone";
const CAMS: CamMode[] = ["chase", "cockpit", "drone"];

function useKeys() {
  const keys = useRef(new Set<string>());
  useEffect(() => {
    const d = (e: KeyboardEvent) => keys.current.add(e.code);
    const u = (e: KeyboardEvent) => keys.current.delete(e.code);
    window.addEventListener("keydown", d);
    window.addEventListener("keyup", u);
    return () => { window.removeEventListener("keydown", d); window.removeEventListener("keyup", u); };
  }, []);
  return keys;
}

function TerrainMesh() {
  const geo = useMemo(() => {
    const seg = 220;
    const g = new THREE.PlaneGeometry(WORLD_SIZE, WORLD_SIZE, seg, seg);
    g.rotateX(-Math.PI / 2);
    const p = g.attributes.position;
    const col = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), z = p.getZ(i);
      p.setY(i, canyonTerrain.height(x, z));
      const c = SURFACES[canyonTerrain.surface(x, z)].color;
      const shade = 0.88 + 0.12 * Math.sin(x * 1.7 + z * 2.3) * Math.cos(z * 0.9);
      col[i * 3] = c[0] * shade; col[i * 3 + 1] = c[1] * shade; col[i * 3 + 2] = c[2] * shade;
    }
    g.setAttribute("color", new THREE.BufferAttribute(col, 3));
    g.computeVertexNormals();
    return g;
  }, []);
  return (
    <mesh geometry={geo} receiveShadow>
      <meshStandardMaterial vertexColors roughness={0.95} metalness={0} />
    </mesh>
  );
}

function VehicleView({ sim, simRef }: { sim: VehicleSim; simRef: React.MutableRefObject<VehicleSim> }) {
  const s = sim.spec;
  const body = useRef<THREE.Group>(null);
  const wheels = useRef<(THREE.Group | null)[]>([]);
  const { length: L, height: H, color } = s.body;
  const W = Math.min(s.body.width, s.track - s.tyreWidth * 0.2);
  const bottom = -s.cgAboveMount + 0.05;
  useFrame(() => {
    const v = simRef.current;
    if (!body.current) return;
    // interpolation alpha stored on sim by the stepper
    const a = (v as unknown as { alpha: number }).alpha ?? 1;
    body.current.position.lerpVectors(v.prevPos, v.pos, a);
    body.current.quaternion.slerpQuaternions(v.prevQ, v.q, a);
    v.wheels.forEach((w, i) => {
      const g = wheels.current[i];
      if (!g) return;
      const m = s.mounts[i];
      // wheel hangs from its body mount by the current suspension length
      g.position.set(m[0], m[1] - (s.restLength - w.compression), m[2]);
      g.rotation.set(w.spin, i < 2 ? v.steer : 0, 0, "YXZ");
    });
  });
  return (
    <group ref={body}>
      {/* frame rails sit at the mount plane; body sits on the frame */}
      <mesh position={[0, bottom + 0.1, 0]} castShadow>
        <boxGeometry args={[W * 0.55, 0.16, L * 0.9]} />
        <meshStandardMaterial color="#1b1c1e" roughness={0.7} />
      </mesh>
      <mesh position={[0, bottom + 0.18 + H * 0.25, 0]} castShadow>
        <boxGeometry args={[W, H * 0.5, L]} />
        <meshStandardMaterial color={color} metalness={0.5} roughness={0.45} />
      </mesh>
      <mesh position={[0, bottom + 0.18 + H * 0.72, L * 0.05]} castShadow>
        <boxGeometry args={[W * 0.92, H * 0.45, L * 0.42]} />
        <meshStandardMaterial color={color} metalness={0.5} roughness={0.45} />
      </mesh>
      <mesh position={[0, bottom + 0.18 + H * 0.72, L * 0.05 + L * 0.211]}>
        <boxGeometry args={[W * 0.86, H * 0.36, 0.02]} />
        <meshStandardMaterial color="#20303a" metalness={0.9} roughness={0.1} />
      </mesh>
      {s.mounts.map((m, i) => (
        <group key={i} ref={(el) => { wheels.current[i] = el; }} position={m}>
          <mesh rotation={[0, 0, Math.PI / 2]} castShadow>
            <cylinderGeometry args={[s.tyreRadius, s.tyreRadius, s.tyreWidth, 24]} />
            <meshStandardMaterial color="#151515" roughness={0.9} />
          </mesh>
          <mesh rotation={[0, 0, Math.PI / 2]}>
            <cylinderGeometry args={[s.tyreRadius * 0.55, s.tyreRadius * 0.55, s.tyreWidth + 0.01, 6]} />
            <meshStandardMaterial color="#9aa0a6" metalness={0.8} roughness={0.3} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Stepper({ simRef, keys, cam, onHud }: {
  simRef: React.MutableRefObject<VehicleSim>;
  keys: React.MutableRefObject<Set<string>>;
  cam: CamMode;
  onHud: (d: HudData) => void;
}) {
  const acc = useRef(0);
  const hudT = useRef(0);
  const { camera } = useThree();
  const camPos = useRef(new THREE.Vector3(0, 6, -12));
  useFrame((_, delta) => {
    const sim = simRef.current;
    const k = keys.current;
    const inp: DriveInput = {
      throttle: k.has("KeyW") || k.has("ArrowUp") ? 1 : 0,
      brake: k.has("KeyS") || k.has("ArrowDown") ? 1 : 0,
      steer: (k.has("KeyA") || k.has("ArrowLeft") ? 1 : 0) - (k.has("KeyD") || k.has("ArrowRight") ? 1 : 0),
      handbrake: k.has("Space"),
    };
    acc.current += Math.min(delta, 0.1);
    while (acc.current >= PHYS_DT) { sim.step(PHYS_DT, inp); acc.current -= PHYS_DT; }
    (sim as unknown as { alpha: number }).alpha = acc.current / PHYS_DT;

    const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(sim.q);
    const flatFwd = new THREE.Vector3(fwd.x, 0, fwd.z).normalize();
    const p = sim.pos;
    if (cam === "chase") {
      const target = p.clone().addScaledVector(flatFwd, -9).add(new THREE.Vector3(0, 3.6, 0));
      const gh = canyonTerrain.height(target.x, target.z) + 1.2;
      if (target.y < gh) target.y = gh;
      camPos.current.lerp(target, 1 - Math.exp(-6 * delta));
      camera.position.copy(camPos.current);
      camera.lookAt(p.x, p.y + 1, p.z);
    } else if (cam === "cockpit") {
      const s = sim.spec;
      const eye = new THREE.Vector3(s.track * 0.2, -s.cgAboveMount + 0.25 + s.body.height * 0.75, 0.1).applyQuaternion(sim.q).add(p);
      camera.position.copy(eye);
      camera.lookAt(eye.clone().add(fwd));
      camera.up.set(0, 1, 0).applyQuaternion(sim.q);
    } else {
      camPos.current.lerp(p.clone().add(new THREE.Vector3(-14, 18, -14)), 1 - Math.exp(-3 * delta));
      camera.position.copy(camPos.current);
      camera.lookAt(p);
    }
    if (cam !== "cockpit") camera.up.set(0, 1, 0);

    hudT.current += delta;
    if (hudT.current > 0.1) {
      hudT.current = 0;
      onHud({
        speedKmh: sim.speed() * 3.6, rpm: sim.rpm, gear: sim.gear, range: sim.range,
        frontLock: sim.frontLock, rearLock: sim.rearLock, engineTorque: sim.engineTorque,
        redline: sim.spec.engine.redlineRpm, cgHeight: sim.cgHeight(),
        wheels: sim.wheels.map((w) => ({ slip: w.slip, comp: w.compression / sim.spec.restLength, contact: w.contact, surface: w.surface, load: w.load })),
      });
    }
  });
  return null;
}

export default function Game() {
  const [build, setBuild] = useState<Build>({ vehicleId: VEHICLES[0].id, lift: 0 });
  const spec = useMemo(() => deriveSpec(build), [build]);
  const simRef = useRef<VehicleSim>(null as unknown as VehicleSim);
  if (!simRef.current) simRef.current = new VehicleSim(spec, canyonTerrain);
  const [simKey, setSimKey] = useState(0);
  useEffect(() => {
    if (simRef.current.spec !== spec) { simRef.current.setSpec(spec); setSimKey((k) => k + 1); }
  }, [spec]);
  const keys = useKeys();
  const [cam, setCam] = useState<CamMode>("chase");
  const [hud, setHud] = useState<HudData | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const s = simRef.current;
      if (e.code === "KeyC") setCam((c) => CAMS[(CAMS.indexOf(c) + 1) % CAMS.length]);
      if (e.code === "Digit1") s.range = "2H";
      if (e.code === "Digit2") s.range = "4H";
      if (e.code === "Digit3") s.range = "4L";
      if (e.code === "KeyF") s.frontLock = !s.frontLock;
      if (e.code === "KeyL") s.rearLock = !s.rearLock;
      if (e.code === "KeyR") s.reset(s.pos.x, s.pos.z, s.yaw());
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-background" data-scene-ready={ready ? "true" : undefined}>
      <Canvas shadows camera={{ fov: 60, near: 0.1, far: 1500, position: [0, 6, -12] }} onCreated={() => setReady(true)}>
        <color attach="background" args={["#d9b48f"]} />
        <fog attach="fog" args={["#d9b48f", 120, 650]} />
        <hemisphereLight args={["#ffe9cc", "#6b4a33", 0.45]} />
        <directionalLight position={[120, 160, 60]} intensity={1.5} castShadow shadow-mapSize={[1024, 1024]}
          shadow-camera-left={-60} shadow-camera-right={60} shadow-camera-top={60} shadow-camera-bottom={-60} />
        <Environment>
          <Lightformer intensity={0.8} position={[0, 5, 0]} scale={[10, 10, 1]} />
          <Lightformer intensity={1} color="#ffcf9e" position={[-5, 1, -1]} rotation-y={Math.PI / 2} scale={[20, 1, 1]} />
        </Environment>
        <TerrainMesh />
        <VehicleView key={simKey} sim={simRef.current} simRef={simRef} />
        <Stepper simRef={simRef} keys={keys} cam={cam} onHud={setHud} />
      </Canvas>
      <Hud data={hud} cam={cam} build={build} setBuild={setBuild} />
    </div>
  );
}
