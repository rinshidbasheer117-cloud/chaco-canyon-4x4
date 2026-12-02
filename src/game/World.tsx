// Open world rendering: chunked LOD terrain, instanced boulders & shrubs, water, sky, weather.
import { useFrame, useThree } from "@react-three/fiber";
import { Sky, Stars } from "@react-three/drei";
import { useMemo, useRef } from "react";
import * as THREE from "three";
import { BOULDERS, canyonTerrain, fbm, PONDS, POIS, RIVER_ZONE, SURFACES, terrainBaseHeight, WORLD_SIZE } from "@/sim/terrain";

export interface WorldState { time: number; weather: "clear" | "overcast" | "rain" | "dust"; wetness: number }

const CHUNK = 150;
function chunkGeo(cx: number, cz: number, seg: number) {
  const g = new THREE.PlaneGeometry(CHUNK, CHUNK, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const p = g.attributes["position"]!;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i);
    const h = terrainBaseHeight(x, z);
    p.setY(i, h);
    const c = SURFACES[canyonTerrain.surface(x, z)].color;
    const strata = 0.9 + 0.1 * Math.sin(h * 1.3) + (fbm(x / 6, z / 6) - 0.5) * 0.18;
    col[i * 3] = c[0] * strata; col[i * 3 + 1] = c[1] * strata; col[i * 3 + 2] = c[2] * strata;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

function Terrain() {
  const lods = useMemo(() => {
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95 });
    const out: THREE.LOD[] = [];
    const n = Math.ceil(WORLD_SIZE / CHUNK);
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) {
      const cx = -WORLD_SIZE / 2 + CHUNK / 2 + i * CHUNK, cz = -WORLD_SIZE / 2 + CHUNK / 2 + j * CHUNK;
      const lod = new THREE.LOD();
      ([[72, 0], [24, 260]] as const).forEach(([seg, d]) => {
        const m = new THREE.Mesh(chunkGeo(cx, cz, seg), mat);
        m.receiveShadow = true;
        lod.addLevel(m, d);
      });
      out.push(lod);
    }
    return out;
  }, []);
  return <>{lods.map((l, i) => <primitive key={i} object={l} />)}</>;
}

function Boulders() {
  const mesh = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const p = g.attributes["position"]!;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      v.multiplyScalar(0.92 + 0.12 * Math.sin(v.x * 5 + v.z * 3));
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const m = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ color: "#9a5a3c", roughness: 0.9 }), BOULDERS.length);
    const o = new THREE.Object3D();
    BOULDERS.forEach((b, i) => {
      o.position.set(b.x, b.cy, b.z); o.scale.set(b.r, b.r * b.sy, b.r); o.rotation.y = i; o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = true; m.receiveShadow = true;
    return m;
  }, []);
  return <primitive object={mesh} />;
}

function Shrubs() {
  const mesh = useMemo(() => {
    const pts: [number, number, number, number][] = [];
    for (let i = 0; i < 2500 && pts.length < 700; i++) {
      const x = (Math.sin(i * 12.9898) * 43758.5453 % 1) * 400, z = (Math.sin(i * 78.233) * 12345.678 % 1) * 400;
      if (Math.hypot(x, z) < 100) continue;
      const s = canyonTerrain.surface(x, z);
      if (s !== "dirt" && s !== "gravel") continue;
      pts.push([x, terrainBaseHeight(x, z), z, 0.6 + ((i * 7) % 10) / 8]);
    }
    const m = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: "#5f6b3a", roughness: 1, flatShading: true }), pts.length);
    const o = new THREE.Object3D();
    pts.forEach(([x, y, z, s], i) => { o.position.set(x, y + s * 0.4, z); o.scale.set(s, s * 0.7, s); o.updateMatrix(); m.setMatrixAt(i, o.matrix); });
    m.castShadow = true;
    return m;
  }, []);
  return <primitive object={mesh} />;
}

function Water() {
  const mat = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3d6f73", transparent: true, opacity: 0.72, roughness: 0.08, metalness: 0.2 }), []);
  return (
    <>
      <mesh position={[0, RIVER_ZONE.level, (RIVER_ZONE.z0 + RIVER_ZONE.z1) / 2]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
        <planeGeometry args={[280, RIVER_ZONE.z1 - RIVER_ZONE.z0]} />
      </mesh>
      {PONDS.map((p, i) => (
        <mesh key={i} position={[p.x, canyonTerrain.water!(p.x, p.z), p.z]} rotation={[-Math.PI / 2, 0, 0]} material={mat}>
          <circleGeometry args={[p.r, 40]} />
        </mesh>
      ))}
    </>
  );
}

function Landmarks({ discovered }: { discovered: string[] }) {
  return (
    <>
      {/* workshop at the pad */}
      <group position={[-34, 0, -18]}>
        <mesh position={[0, 3, 0]} castShadow receiveShadow><boxGeometry args={[16, 6, 12]} /><meshStandardMaterial color="#4b4f55" metalness={0.6} roughness={0.5} /></mesh>
        <mesh position={[0, 2.4, 6.01]}><boxGeometry args={[10, 4.8, 0.05]} /><meshStandardMaterial color="#1a1c1f" /></mesh>
        <mesh position={[0, 5.3, 6.05]}><boxGeometry args={[8, 0.6, 0.05]} /><meshStandardMaterial color="#b6f03c" emissive="#b6f03c" emissiveIntensity={0.6} /></mesh>
      </group>
      {POIS.filter((p) => !discovered.includes(p.id)).map((p) => (
        <mesh key={p.id} position={[p.x, canyonTerrain.height(p.x, p.z) + 20, p.z]}>
          <cylinderGeometry args={[0.4, 0.4, 40, 8]} />
          <meshBasicMaterial color="#e8711c" transparent opacity={0.45} />
        </mesh>
      ))}
      {/* kiva ruins */}
      <group position={[255, terrainBaseHeight(255, -300), -300]}>
        {Array.from({ length: 18 }).map((_, i) => (
          <mesh key={i} position={[Math.cos(i / 18 * Math.PI * 2) * 7, 0.8, Math.sin(i / 18 * Math.PI * 2) * 7]} castShadow>
            <boxGeometry args={[2.2, 1.6 + (i % 3) * 0.5, 0.8]} /><meshStandardMaterial color="#b98a62" roughness={1} />
          </mesh>
        ))}
      </group>
    </>
  );
}

export function Atmosphere({ world, target }: { world: React.MutableRefObject<WorldState>; target: () => THREE.Vector3 }) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const { scene, camera } = useThree();
  const sunPos = useRef(new THREE.Vector3(1, 1, 0));
  const skyRef = useRef<THREE.Mesh>(null);
  const rain = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 1500;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) a[i] = (Math.random() - 0.5) * 60;
    g.setAttribute("position", new THREE.BufferAttribute(a, 3));
    return new THREE.Points(g, new THREE.PointsMaterial({ color: "#c9d4dc", size: 0.08, transparent: true, opacity: 0.7 }));
  }, []);
  useFrame((_, dt) => {
    const w = world.current;
    const ang = ((w.time - 6) / 24) * Math.PI * 2;
    const elev = Math.sin(ang);
    sunPos.current.set(Math.cos(ang) * 0.8, elev, 0.35).normalize();
    const day = THREE.MathUtils.smoothstep(elev, -0.12, 0.25);
    const over = w.weather === "clear" ? 1 : w.weather === "dust" ? 0.55 : 0.45;
    const t = target();
    if (sun.current) {
      sun.current.position.copy(t).addScaledVector(sunPos.current, 120);
      sun.current.target.position.copy(t); sun.current.target.updateMatrixWorld();
      sun.current.intensity = 2.2 * day * over;
      sun.current.color.setHSL(0.09, 0.6, 0.6 + 0.3 * Math.min(1, elev * 2));
    }
    if (hemi.current) hemi.current.intensity = 0.12 + 0.55 * day * (0.6 + 0.4 * over);
    const fogCol = new THREE.Color(w.weather === "dust" ? "#b98a5a" : w.weather === "clear" ? "#d9b48f" : "#8d9298").multiplyScalar(0.12 + 0.88 * day);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) { fog.color.copy(fogCol); fog.near = w.weather === "dust" ? 10 : 60; fog.far = w.weather === "dust" ? 120 : w.weather === "clear" ? 650 : 280; }
    if (scene.background instanceof THREE.Color) scene.background.copy(fogCol);
    const mat = skyRef.current?.material as THREE.ShaderMaterial | undefined;
    const sunU = mat?.uniforms?.["sunPosition"];
    if (sunU) sunU.value.copy(sunPos.current);
    rain.visible = w.weather === "rain";
    if (rain.visible) {
      const p = rain.geometry.attributes["position"] as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        let y = p.getY(i) - dt * 22;
        if (y < -10) y += 40;
        p.setY(i, y);
      }
      p.needsUpdate = true;
      rain.position.copy(camera.position);
    }
  });
  return (
    <>
      <Sky ref={skyRef as never} distance={4000} sunPosition={[1, 0.5, 0.3]} turbidity={6} rayleigh={1.2} />
      <Stars radius={600} depth={50} count={2500} factor={6} fade />
      <hemisphereLight ref={hemi} args={["#ffe9cc", "#6b4a33", 0.5]} />
      <directionalLight ref={sun} castShadow shadow-mapSize={[1024, 1024]} shadow-camera-left={-50} shadow-camera-right={50} shadow-camera-top={50} shadow-camera-bottom={-50} shadow-camera-far={300} />
      <primitive object={rain} />
    </>
  );
}

export function World({ discovered }: { discovered: string[] }) {
  return (<><Terrain /><Boulders /><Shrubs /><Water /><Landmarks discovered={discovered} /></>);
}
