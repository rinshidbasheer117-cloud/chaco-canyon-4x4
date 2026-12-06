// Open world rendering: chunked LOD terrain, instanced boulders & shrubs, water, sky, weather.
import { useFrame, useThree } from "@react-three/fiber";
import { Sky, Stars } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import {
  BOULDERS,
  canyonTerrain,
  fbm,
  PONDS,
  POIS,
  RIVER_ZONE,
  SURFACES,
  WORLD_SIZE,
} from "@/sim/terrain";
import { bakedCanyonTerrain } from "@/sim/terrain-grid";
import type { QualityConfig } from "./quality";
import { Birds, Clouds, Grass, surfaceTexture, terrainMaterial } from "./WorldDetail";

export interface WorldState {
  time: number;
  weather: "clear" | "overcast" | "rain" | "dust";
  wetness: number;
}

// Pre-allocated scratch colors so Atmosphere.useFrame allocates nothing per frame.
const FOG_DUST = new THREE.Color("#b98a5a");
const FOG_CLEAR = new THREE.Color("#d9b48f");
const FOG_OVERCAST = new THREE.Color("#8d9298");
const FOG_SCRATCH = new THREE.Color();

const CHUNK = 150;
const GRID_N = Math.ceil(WORLD_SIZE / CHUNK);
export const TOTAL_TERRAIN_CHUNKS = GRID_N * GRID_N;

// Build order sorted closest-to-spawn first so the playable pad is ready immediately.
const CHUNK_COORDS: readonly [number, number][] = (() => {
  const list: [number, number][] = [];
  for (let i = 0; i < GRID_N; i++) {
    for (let j = 0; j < GRID_N; j++) {
      const cx = -WORLD_SIZE / 2 + CHUNK / 2 + i * CHUNK;
      const cz = -WORLD_SIZE / 2 + CHUNK / 2 + j * CHUNK;
      list.push([cx, cz]);
    }
  }
  list.sort((a, b) => Math.hypot(a[0], a[1]) - Math.hypot(b[0], b[1]));
  return list;
})();

function chunkGeo(cx: number, cz: number, seg: number) {
  const g = new THREE.PlaneGeometry(CHUNK, CHUNK, seg, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(cx, 0, cz);
  const p = g.attributes["position"];
  if (!p) return g;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i),
      z = p.getZ(i);
    const h = bakedCanyonTerrain.baseHeight(x, z);
    p.setY(i, h);
    const c = SURFACES[bakedCanyonTerrain.surface(x, z)].color;
    const strata = 0.9 + 0.1 * Math.sin(h * 1.3) + (fbm(x / 6, z / 6) - 0.5) * 0.18;
    col[i * 3] = c[0] * strata;
    col[i * 3 + 1] = c[1] * strata;
    col[i * 3 + 2] = c[2] * strata;
  }
  g.setAttribute("color", new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const normals = g.attributes["normal"];
  const rock = SURFACES.rock.color;
  if (normals)
    for (let i = 0; i < p.count; i++) {
      const mix = THREE.MathUtils.smoothstep(1 - normals.getY(i), 0.1, 0.55);
      for (let axis = 0; axis < 3; axis++) {
        const k = i * 3 + axis;
        col[k] = (col[k] ?? 0) * (1 - mix) + (rock[axis] ?? 0) * mix;
      }
    }
  g.translate(-cx, 0, -cz);
  return g;
}

function buildChunkLod(
  cx: number,
  cz: number,
  segHigh: number,
  segLow: number,
  lodDist: number,
  mat: THREE.MeshStandardMaterial,
) {
  const lod = new THREE.LOD();
  lod.position.set(cx, 0, cz);
  const mHigh = new THREE.Mesh(chunkGeo(cx, cz, segHigh), mat);
  mHigh.receiveShadow = true;
  lod.addLevel(mHigh, 0);
  const mLow = new THREE.Mesh(chunkGeo(cx, cz, segLow), mat);
  mLow.receiveShadow = true;
  lod.addLevel(mLow, lodDist);
  return lod;
}

function disposeGroupGeometries(group: THREE.Group) {
  for (const child of [...group.children]) {
    child.traverse((obj) => {
      if (obj instanceof THREE.Mesh) obj.geometry.dispose();
    });
    group.remove(child);
  }
}

function Terrain({
  segHigh,
  segLow,
  lodDist,
  onProgress,
  world,
}: {
  segHigh: number;
  segLow: number;
  lodDist: number;
  onProgress?: (ready: number, total: number) => void;
  world: React.MutableRefObject<WorldState>;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const mat = useMemo(terrainMaterial, []);
  const nextIdx = useRef(0);
  const progressCb = useRef(onProgress);
  progressCb.current = onProgress;

  useEffect(
    () => () => {
      mat.dispose();
      mat.map?.dispose();
    },
    [mat],
  );

  useEffect(() => {
    const grp = groupRef.current;
    if (!grp) return;
    disposeGroupGeometries(grp);
    // Build the 4 chunks surrounding spawn synchronously so the pad is solid on frame 1.
    const initial = Math.min(4, CHUNK_COORDS.length);
    for (let i = 0; i < initial; i++) {
      const pair = CHUNK_COORDS[i];
      if (!pair) continue;
      grp.add(buildChunkLod(pair[0], pair[1], segHigh, segLow, lodDist, mat));
    }
    nextIdx.current = initial;
    progressCb.current?.(initial, CHUNK_COORDS.length);
    return () => {
      disposeGroupGeometries(grp);
    };
  }, [segHigh, segLow, lodDist, mat]);

  // Stream remaining chunks across frames (2 chunks per frame) to avoid a main-thread load freeze.
  useFrame(() => {
    mat.color.setScalar(1 - world.current.wetness * 0.28);
    mat.roughness = 0.96 - world.current.wetness * 0.34;
    const grp = groupRef.current;
    if (!grp || nextIdx.current >= CHUNK_COORDS.length) return;
    const end = Math.min(CHUNK_COORDS.length, nextIdx.current + 2);
    for (let i = nextIdx.current; i < end; i++) {
      const pair = CHUNK_COORDS[i];
      if (!pair) continue;
      grp.add(buildChunkLod(pair[0], pair[1], segHigh, segLow, lodDist, mat));
    }
    nextIdx.current = end;
    progressCb.current?.(end, CHUNK_COORDS.length);
  });

  return <group ref={groupRef} />;
}

function Boulders() {
  const mesh = useMemo(() => {
    const g = new THREE.IcosahedronGeometry(1, 2);
    const detail = surfaceTexture();
    const m = new THREE.InstancedMesh(
      g,
      new THREE.MeshStandardMaterial({
        color: "#9a5a3c",
        roughness: 0.9,
        bumpMap: detail,
        bumpScale: 0.12,
      }),
      BOULDERS.length,
    );
    const o = new THREE.Object3D();
    BOULDERS.forEach((b, i) => {
      o.position.set(b.x, b.cy, b.z);
      o.scale.set(b.r, b.r * b.sy, b.r);
      o.rotation.y = i;
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = true;
    m.receiveShadow = true;
    return m;
  }, []);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      const material = mesh.material as THREE.MeshStandardMaterial;
      material.bumpMap?.dispose();
      material.dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}

function Shrubs({ maxCount }: { maxCount: number }) {
  const mesh = useMemo(() => {
    const pts: [number, number, number, number][] = [];
    for (let i = 0; i < 3600 && pts.length < maxCount; i++) {
      const x = ((Math.sin(i * 12.9898) * 43758.5453) % 1) * 400,
        z = ((Math.sin(i * 78.233) * 12345.678) % 1) * 400;
      if (Math.hypot(x, z) < 100) continue;
      const s = bakedCanyonTerrain.surface(x, z);
      if (s !== "dirt" && s !== "gravel") continue;
      const h = bakedCanyonTerrain.baseHeight(x, z);
      if ((canyonTerrain.water?.(x, z) ?? -Infinity) > h - 0.3) continue;
      pts.push([x, h, z, 0.6 + ((i * 7) % 10) / 8]);
    }
    const m = new THREE.InstancedMesh(
      new THREE.IcosahedronGeometry(1, 0),
      new THREE.MeshStandardMaterial({ color: "#5f6b3a", roughness: 1, flatShading: true }),
      pts.length,
    );
    const o = new THREE.Object3D();
    pts.forEach(([x, y, z, s], i) => {
      o.position.set(x, y + s * 0.4, z);
      o.scale.set(s, s * 0.7, s);
      o.updateMatrix();
      m.setMatrixAt(i, o.matrix);
    });
    m.castShadow = true;
    return m;
  }, [maxCount]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}

function Water({ world }: { world: React.MutableRefObject<WorldState> }) {
  const time = useMemo(() => ({ value: 0 }), []);
  const mat = useMemo(() => {
    const material = new THREE.MeshStandardMaterial({
      color: "#3d6f73",
      transparent: true,
      opacity: 0.72,
      roughness: 0.08,
      metalness: 0.2,
      depthWrite: false,
    });
    material.onBeforeCompile = (shader) => {
      shader.uniforms["uRippleTime"] = time;
      shader.vertexShader =
        "uniform float uRippleTime;\n" +
        shader.vertexShader
          .replace(
            "#include <beginnormal_vertex>",
            `#include <beginnormal_vertex>
            objectNormal = normalize(vec3(-0.0275 * cos(position.x * 0.55 + uRippleTime * 1.3), 0.032 * sin(position.y * 0.8 + uRippleTime * 0.8), 1.0));`,
          )
          .replace(
            "#include <begin_vertex>",
            `#include <begin_vertex>
            transformed.z += sin(position.x * 0.55 + uRippleTime * 1.3) * 0.05 + cos(position.y * 0.8 + uRippleTime * 0.8) * 0.04;`,
          );
    };
    material.customProgramCacheKey = () => "water-ripples-v1";
    return material;
  }, [time]);
  useFrame((_, dt) => {
    time.value += Math.min(dt, 0.05);
    mat.roughness = world.current.weather === "rain" ? 0.25 : 0.12;
  });
  useEffect(() => () => mat.dispose(), [mat]);
  return (
    <>
      <mesh
        position={[0, RIVER_ZONE.level, (RIVER_ZONE.z0 + RIVER_ZONE.z1) / 2]}
        rotation={[-Math.PI / 2, 0, 0]}
        material={mat}
      >
        <planeGeometry args={[280, RIVER_ZONE.z1 - RIVER_ZONE.z0, 100, 20]} />
      </mesh>
      {PONDS.map((p, i) => (
        <mesh
          key={i}
          position={[p.x, canyonTerrain.water?.(p.x, p.z) ?? 0, p.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          material={mat}
        >
          <ringGeometry args={[0, p.r, 64, 12]} />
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
        <mesh position={[0, 3, 0]} castShadow receiveShadow>
          <boxGeometry args={[16, 6, 12]} />
          <meshStandardMaterial color="#4b4f55" metalness={0.6} roughness={0.5} />
        </mesh>
        <mesh position={[0, 2.4, 6.01]}>
          <boxGeometry args={[10, 4.8, 0.05]} />
          <meshStandardMaterial color="#1a1c1f" />
        </mesh>
        <mesh position={[0, 5.3, 6.05]}>
          <boxGeometry args={[8, 0.6, 0.05]} />
          <meshStandardMaterial color="#b6f03c" emissive="#b6f03c" emissiveIntensity={0.6} />
        </mesh>
      </group>
      {POIS.filter((p) => !discovered.includes(p.id)).map((p) => (
        <mesh key={p.id} position={[p.x, canyonTerrain.height(p.x, p.z) + 20, p.z]}>
          <cylinderGeometry args={[0.4, 0.4, 40, 8]} />
          <meshBasicMaterial color="#e8711c" transparent opacity={0.45} />
        </mesh>
      ))}
      {/* kiva ruins */}
      <group position={[255, bakedCanyonTerrain.baseHeight(255, -300), -300]}>
        {Array.from({ length: 18 }).map((_, i) => (
          <mesh
            key={i}
            position={[
              Math.cos((i / 18) * Math.PI * 2) * 7,
              0.8,
              Math.sin((i / 18) * Math.PI * 2) * 7,
            ]}
            castShadow
          >
            <boxGeometry args={[2.2, 1.6 + (i % 3) * 0.5, 0.8]} />
            <meshStandardMaterial color="#b98a62" roughness={1} />
          </mesh>
        ))}
      </group>
    </>
  );
}

export function Atmosphere({
  world,
  target,
  quality,
}: {
  world: React.MutableRefObject<WorldState>;
  target: () => THREE.Vector3;
  quality: QualityConfig;
}) {
  const sun = useRef<THREE.DirectionalLight>(null);
  const hemi = useRef<THREE.HemisphereLight>(null);
  const { scene, camera } = useThree();
  const sunPos = useRef(new THREE.Vector3(1, 1, 0));
  const shadowAnchor = useMemo(() => new THREE.Vector3(), []);
  const skyRef = useRef<THREE.Mesh>(null);
  const rain = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const n = 1500;
    const a = new Float32Array(n * 3);
    for (let i = 0; i < n * 3; i++) a[i] = (Math.random() - 0.5) * 60;
    g.setAttribute("position", new THREE.BufferAttribute(a, 3));
    return new THREE.Points(
      g,
      new THREE.PointsMaterial({ color: "#c9d4dc", size: 0.08, transparent: true, opacity: 0.7 }),
    );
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
      const texel = 100 / quality.shadowMapSize;
      shadowAnchor.copy(t).divideScalar(texel).round().multiplyScalar(texel);
      sun.current.position.copy(shadowAnchor).addScaledVector(sunPos.current, 120);
      sun.current.target.position.copy(shadowAnchor);
      sun.current.target.updateMatrixWorld();
      sun.current.intensity = 2.2 * day * over;
      sun.current.color.setHSL(0.09, 0.6, 0.6 + 0.3 * Math.min(1, elev * 2));
    }
    if (hemi.current) hemi.current.intensity = 0.3 + 0.55 * day * (0.6 + 0.4 * over);
    const baseFog =
      w.weather === "dust" ? FOG_DUST : w.weather === "clear" ? FOG_CLEAR : FOG_OVERCAST;
    FOG_SCRATCH.copy(baseFog).multiplyScalar(0.12 + 0.88 * day);
    const fog = scene.fog as THREE.Fog | null;
    if (fog) {
      fog.color.copy(FOG_SCRATCH);
      fog.near = w.weather === "dust" ? 10 : 60;
      fog.far =
        w.weather === "dust"
          ? 120
          : w.weather === "clear"
            ? quality.viewDistance
            : Math.min(280, quality.viewDistance);
    }
    if (scene.background instanceof THREE.Color) scene.background.copy(FOG_SCRATCH);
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
      <Sky
        ref={skyRef as never}
        distance={4000}
        sunPosition={[1, 0.5, 0.3]}
        turbidity={6}
        rayleigh={1.2}
      />
      <Stars radius={600} depth={50} count={2500} factor={6} fade />
      <hemisphereLight ref={hemi} args={["#ffe9cc", "#6b4a33", 0.5]} />
      <directionalLight
        key={`sun-${quality.shadows}-${quality.shadowMapSize}`}
        ref={sun}
        castShadow={quality.shadows}
        shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
        shadow-camera-left={-50}
        shadow-camera-right={50}
        shadow-camera-top={50}
        shadow-camera-bottom={-50}
        shadow-camera-far={300}
        shadow-normalBias={0.035}
        shadow-bias={-0.0002}
      />
      <primitive object={rain} />
    </>
  );
}

export function World({
  discovered,
  quality,
  onTerrainProgress,
  world,
  target,
}: {
  discovered: string[];
  quality: QualityConfig;
  onTerrainProgress?: (ready: number, total: number) => void;
  world: React.MutableRefObject<WorldState>;
  target: () => THREE.Vector3;
}) {
  return (
    <>
      <Terrain
        world={world}
        segHigh={quality.terrainSegHigh}
        segLow={quality.terrainSegLow}
        lodDist={quality.terrainLodDist}
        {...(onTerrainProgress ? { onProgress: onTerrainProgress } : {})}
      />
      <Boulders />
      <Shrubs maxCount={quality.vegetationCount} />
      <Grass count={quality.vegetationCount * 2} />
      <Water world={world} />
      <Clouds world={world} />
      <Birds world={world} target={target} />
      <Landmarks discovered={discovered} />
    </>
  );
}
