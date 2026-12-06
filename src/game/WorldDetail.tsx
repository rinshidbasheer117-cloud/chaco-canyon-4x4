// Rendering-only surface detail and deterministic atmosphere; no external asset requests.
import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { canyonTerrain } from "@/sim/terrain";
import { bakedCanyonTerrain } from "@/sim/terrain-grid";
import type { WorldState } from "./World";

function mulberry(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Tileable micro relief shared by ground and rock PBR materials. */
export function surfaceTexture() {
  const n = 128,
    data = new Uint8Array(n * n * 4),
    rng = mulberry(6241);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = Math.round(
        175 + (rng() - 0.5) * 45 + Math.sin((x * Math.PI) / 8) * Math.sin((y * Math.PI) / 8) * 12,
      );
      const i = (y * n + x) * 4;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 255;
    }
  const texture = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}

/** World-space UVs keep microdetail seamless across streamed terrain chunks. */
export function terrainMaterial() {
  const texture = surfaceTexture();
  const material = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.96,
    map: texture,
    bumpMap: texture,
    bumpScale: 0.09,
  });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "#include <uv_vertex>",
      `#include <uv_vertex>
      vec4 terrainWorld = modelMatrix * vec4(position, 1.0);
      vMapUv = terrainWorld.xz * 0.6;
      vBumpMapUv = terrainWorld.xz * 0.6;`,
    );
  };
  material.customProgramCacheKey = () => "canyon-world-uv-v1";
  return material;
}

/** Fine grass is instanced and deliberately excluded from the driving pad and water. */
export function Grass({ count }: { count: number }) {
  const mesh = useMemo(() => {
    const rng = mulberry(4242),
      points: THREE.Matrix4[] = [],
      o = new THREE.Object3D();
    for (let i = 0; i < count * 5 && points.length < count; i++) {
      const x = (rng() - 0.5) * 860,
        z = (rng() - 0.5) * 860;
      if (Math.hypot(x, z) < 105) continue;
      const h = bakedCanyonTerrain.baseHeight(x, z),
        s = canyonTerrain.surface(x, z);
      if (s !== "dirt" && s !== "gravel" && s !== "sand") continue;
      if ((canyonTerrain.water?.(x, z) ?? -Infinity) > h - 0.3) continue;
      o.position.set(x, h + 0.22, z);
      o.rotation.set(0, rng() * Math.PI, 0);
      o.scale.setScalar(0.6 + rng() * 0.8);
      o.updateMatrix();
      points.push(o.matrix.clone());
    }
    const g = new THREE.ConeGeometry(0.23, 0.48, 3);
    const m = new THREE.InstancedMesh(
      g,
      new THREE.MeshStandardMaterial({ color: "#87905c", roughness: 1, side: THREE.DoubleSide }),
      points.length,
    );
    points.forEach((matrix, i) => m.setMatrixAt(i, matrix));
    m.receiveShadow = true;
    return m;
  }, [count]);
  useEffect(
    () => () => {
      mesh.geometry.dispose();
      (mesh.material as THREE.Material).dispose();
    },
    [mesh],
  );
  return <primitive object={mesh} />;
}

function makeCloudTexture() {
  const cnv = document.createElement("canvas");
  cnv.width = 128;
  cnv.height = 128;
  const ctx = cnv.getContext("2d");
  if (!ctx) return new THREE.CanvasTexture(cnv);
  const rng = mulberry(777);
  for (let i = 0; i < 26; i++) {
    const x = 24 + rng() * 80,
      y = 44 + rng() * 40,
      r = 10 + rng() * 22;
    const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, "rgba(255,255,255,0.55)");
    grad.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, 7);
    ctx.fill();
  }
  return new THREE.CanvasTexture(cnv);
}

export function Clouds({ world }: { world: React.MutableRefObject<WorldState> }) {
  const group = useRef<THREE.Group>(null);
  const tex = useMemo(makeCloudTexture, []);
  const sprites = useMemo(() => {
    const rng = mulberry(777);
    return Array.from({ length: 16 }, () => ({
      x: (rng() - 0.5) * 1100,
      y: 130 + rng() * 110,
      z: (rng() - 0.5) * 1100,
      s: 140 + rng() * 220,
      speed: 2.5 + rng() * 3,
      mat: new THREE.SpriteMaterial({
        map: tex,
        transparent: true,
        depthWrite: false,
        opacity: 0.5,
      }),
    }));
  }, [tex]);
  useEffect(
    () => () => {
      tex.dispose();
      sprites.forEach((s) => s.mat.dispose());
    },
    [tex, sprites],
  );
  useFrame((_, dt) => {
    const w = world.current;
    const day = THREE.MathUtils.smoothstep(Math.sin(((w.time - 6) / 24) * Math.PI * 2), -0.12, 0.2);
    const targetOp =
      w.weather === "rain"
        ? 0.92
        : w.weather === "overcast"
          ? 0.8
          : w.weather === "dust"
            ? 0.06
            : 0.5;
    const tint =
      w.weather === "rain" ? "#9aa2ab" : w.weather === "overcast" ? "#c9ced4" : "#ffffff";
    for (const s of sprites) {
      s.x += dt * s.speed;
      if (s.x > 580) s.x = -580;
      s.mat.opacity += (targetOp * (0.3 + 0.7 * day) - s.mat.opacity) * Math.min(1, dt * 0.6);
      s.mat.color.set(tint);
    }
    if (group.current)
      group.current.children.forEach((ch, i) => {
        const s = sprites[i];
        if (s) ch.position.set(s.x, s.y, s.z);
      });
  });
  return (
    <group ref={group}>
      {sprites.map((s, i) => (
        <sprite key={i} material={s.mat} scale={[s.s, s.s * 0.45, 1]} />
      ))}
    </group>
  );
}

export function Birds({
  world,
  target,
}: {
  world: React.MutableRefObject<WorldState>;
  target: () => THREE.Vector3;
}) {
  const refs = useRef<(THREE.Group | null)[]>([]);
  const t0 = useRef(0);
  const flock = useMemo(
    () =>
      Array.from({ length: 9 }, (_, i) => ({
        r: 14 + (i % 5) * 7,
        h: 12 + (i % 4) * 5,
        ph: i * 0.9,
        sp: 0.25 + (i % 3) * 0.06,
        ox: ((i % 3) - 1) * 30,
        oz: (((i * 7) % 5) - 2) * 24,
      })),
    [],
  );
  useFrame((_, dt) => {
    t0.current += dt;
    const w = world.current;
    const day = THREE.MathUtils.smoothstep(
      Math.sin(((w.time - 6) / 24) * Math.PI * 2),
      -0.05,
      0.15,
    );
    const tg = target();
    flock.forEach((b, i) => {
      const g = refs.current[i];
      if (!g) return;
      g.visible = day > 0.4 && w.weather !== "rain";
      const a = t0.current * b.sp + b.ph;
      const cx = tg.x + b.ox,
        cz = tg.z + b.oz;
      g.position.set(
        cx + Math.cos(a) * b.r,
        canyonTerrain.height(cx, cz) + b.h + Math.sin(a * 0.7) * 2,
        cz + Math.sin(a) * b.r,
      );
      g.rotation.y = -a; // tangent heading
      const flap = Math.sin(t0.current * 9 + b.ph * 3) * 0.55;
      const wl = g.children[0],
        wr = g.children[1];
      if (wl) wl.rotation.z = -flap;
      if (wr) wr.rotation.z = flap;
    });
  });
  return (
    <group>
      {flock.map((_, i) => (
        <group
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
        >
          <mesh position={[-0.28, 0, 0]}>
            <boxGeometry args={[0.55, 0.02, 0.16]} />
            <meshStandardMaterial color="#23262b" side={THREE.DoubleSide} />
          </mesh>
          <mesh position={[0.28, 0, 0]}>
            <boxGeometry args={[0.55, 0.02, 0.16]} />
            <meshStandardMaterial color="#23262b" side={THREE.DoubleSide} />
          </mesh>
        </group>
      ))}
    </group>
  );
}
