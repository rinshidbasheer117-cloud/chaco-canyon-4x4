// Procedural vehicle model drawn in the chassis frame from the derived spec.
// Ride height, wheel positions, tyre size, track and every exterior part come from the spec/sim state.
import { useFrame, type ThreeEvent } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type ReactNode } from "react";
import * as THREE from "three";
import { getPart, IN, type VehicleSpec } from "@/sim/build";
import type { Slot } from "@/sim/parts";

export interface WheelPose {
  compression: number;
  spin: number;
  steer: number;
  deflection: number;
  flat: boolean;
}
export interface ModelProps {
  spec: VehicleSpec;
  wheels: () => WheelPose[];
  heightOffset?: () => number;
  mud?: () => number;
  hoodOpen?: boolean;
  highlight?: Slot | null;
  onSelect?: (s: Slot) => void;
  installAnim?: { slot: Slot; t0: number } | null;
  lightsOn?: boolean;
  braking?: () => boolean;
}

const LIME = new THREE.Color("#b6f03c");
const MUD = new THREE.Color("#4a3523");
const UP_AXIS = new THREE.Vector3(0, 1, 0);
const BLACK = new THREE.Color("#000000");

// Shared material cache hoisted out of component render so highlight/prop updates
// never recreate Three.js materials or trigger shader recompiles.
const MAT_CACHE = new Map<string, THREE.MeshStandardMaterial>();

function getStdMat(
  c: string,
  m = 0.3,
  ro = 0.6,
  e?: string,
  highlighted = false,
): THREE.MeshStandardMaterial {
  const emKey = highlighted ? "LIME" : (e ?? "");
  const key = `${c}|${m}|${ro}|${emKey}`;
  let mat = MAT_CACHE.get(key);
  if (!mat) {
    mat = new THREE.MeshStandardMaterial({
      color: c,
      metalness: m,
      roughness: ro,
      emissive: highlighted ? LIME : e ? new THREE.Color(e) : BLACK,
      emissiveIntensity: highlighted ? 0.6 : e ? 2 : 0,
    });
    MAT_CACHE.set(key, mat);
  }
  return mat;
}

interface SelHandlers {
  onClick?: (e: ThreeEvent<MouseEvent>) => void;
  onPointerOver?: (e: ThreeEvent<PointerEvent>) => void;
  onPointerOut?: () => void;
}

function TubeSegment({
  a,
  b,
  rad,
  c,
  s,
  highlight,
  handlers,
}: {
  a: [number, number, number];
  b: [number, number, number];
  rad: number;
  c: string;
  s?: Slot | undefined;
  highlight?: Slot | null | undefined;
  handlers: SelHandlers;
}) {
  const ax = a[0],
    ay = a[1],
    az = a[2];
  const bx = b[0],
    by = b[1],
    bz = b[2];
  const { mid, len, q } = useMemo(() => {
    const va = new THREE.Vector3(ax, ay, az);
    const vb = new THREE.Vector3(bx, by, bz);
    const m = va.clone().add(vb).multiplyScalar(0.5);
    const length = va.distanceTo(vb);
    const dir = vb.clone().sub(va).normalize();
    const quat = new THREE.Quaternion().setFromUnitVectors(UP_AXIS, dir);
    return { mid: m, len: length, q: quat };
  }, [ax, ay, az, bx, by, bz]);
  const mat = getStdMat(c, 0.6, 0.4, undefined, Boolean(s && highlight === s));
  return (
    <mesh position={mid} quaternion={q} castShadow material={mat} {...handlers}>
      <cylinderGeometry args={[rad, rad, len, 8]} />
    </mesh>
  );
}

function Anim({
  slot,
  installAnim,
  children,
}: {
  slot: Slot;
  installAnim?: ModelProps["installAnim"];
  children: ReactNode;
}) {
  const g = useRef<THREE.Group>(null);
  useFrame(() => {
    if (!g.current) return;
    if (installAnim && installAnim.slot === slot) {
      const t = Math.min(1, (performance.now() - installAnim.t0) / 900);
      const e = 1 - (1 - t) ** 3;
      g.current.position.y = (1 - e) * 1.2;
      g.current.rotation.y = (1 - e) * 0.6;
    } else {
      g.current.position.y = 0;
      g.current.rotation.y = 0;
    }
  });
  return <group ref={g}>{children}</group>;
}

function HeadlightBeam({ x, y, z, power }: { x: number; y: number; z: number; power: number }) {
  const target = useMemo(() => new THREE.Object3D(), []);
  return (
    <>
      <spotLight
        position={[x, y, z]}
        angle={0.42}
        penumbra={0.55}
        intensity={450 + power * 380}
        distance={70 + power * 25}
        decay={2}
        color="#fff3d6"
        target={target}
      />
      <primitive object={target} position={[x * 1.2, y - 1.2, z + 30]} />
    </>
  );
}

// unit-height helical coil spring (scaled on y with shock length, so it visibly compresses)
const COIL = (() => {
  const turns = 7, pts: THREE.Vector3[] = [];
  for (let k = 0; k <= turns * 24; k++) {
    const a = (k / 24) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * 0.075, k / (turns * 24) - 0.5, Math.sin(a) * 0.075));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 24, 0.011, 6);
})();

export function VehicleModel({
  spec,
  wheels,
  heightOffset,
  mud,
  hoodOpen,
  highlight,
  onSelect,
  installAnim,
  lightsOn,
  braking,
}: ModelProps) {
  const v = spec.def;
  const { length: L, width: Wd, height: H, style } = v.body;
  const wb = v.wheelbase,
    zF = wb / 2,
    zR = -wb / 2;
  const fz = zF + v.body.overhangF,
    rz = zR - v.body.overhangR,
    zc = (fz + rz) / 2;
  const bot = 0.12;
  const W = Math.min(Wd, spec.track - spec.tyre.width * 0.3);
  const r = spec.tyre.radius;
  const P = <S extends Slot>(s: S) => getPart(spec.build, s);
  const has = (s: Slot) => !P(s).id.endsWith(":stock");
  const paint = useMemo(
    () =>
      new THREE.MeshPhysicalMaterial({
        color: v.body.color,
        metalness: 0.45,
        roughness: 0.32,
        clearcoat: 0.7,
        clearcoatRoughness: 0.22,
      }),
    [v.body.color],
  );
  const base = useMemo(() => new THREE.Color(v.body.color), [v.body.color]);
  const tailMaterial = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#7a1010",
        emissive: "#ff2010",
        emissiveIntensity: 0.35,
      }),
    [],
  );
  useEffect(() => () => tailMaterial.dispose(), [tailMaterial]);
  useEffect(
    () => () => {
      paint.dispose();
    },
    [paint],
  );
  const wheelRefs = useRef<(THREE.Group | null)[]>([]);
  const spinRefs = useRef<(THREE.Group | null)[]>([]);
  const shockRefs = useRef<(THREE.Group | null)[]>([]);
  const axleRefs = useRef<(THREE.Mesh | null)[]>([]);
  const hood = useRef<THREE.Group>(null);
  const root = useRef<THREE.Group>(null);

  const sel = (s: Slot): SelHandlers =>
    onSelect
      ? {
          onClick: (e: ThreeEvent<MouseEvent>) => {
            e.stopPropagation();
            onSelect(s);
          },
          onPointerOver: (e: ThreeEvent<PointerEvent>) => {
            e.stopPropagation();
            document.body.style.cursor = "pointer";
          },
          onPointerOut: () => {
            document.body.style.cursor = "";
          },
        }
      : {};
  const mat = (c: string, s?: Slot, m = 0.3, ro = 0.6, e?: string) =>
    getStdMat(c, m, ro, e, Boolean(s && highlight === s));
  const tube = (
    a: [number, number, number],
    b: [number, number, number],
    rad: number,
    c: string,
    s?: Slot,
    key?: string | number,
  ) => (
    <TubeSegment
      {...(key !== undefined ? { key } : {})}
      a={a}
      b={b}
      rad={rad}
      c={c}
      s={s}
      highlight={highlight}
      handlers={s ? sel(s) : {}}
    />
  );

  useFrame(() => {
    tailMaterial.emissiveIntensity = braking?.() ? 3 : lightsOn ? 0.9 : 0.2;
    const ws = wheels();
    const ho = heightOffset?.() ?? 0;
    ws.forEach((w, i) => {
      const g = wheelRefs.current[i],
        sp = spinRefs.current[i];
      if (!g || !sp) return;
      const m = spec.mounts[i];
      if (!m) return;
      const yC = -(spec.restLength + ho - w.compression);
      g.position.set(m[0] + spec.cog[0], yC, m[2] + spec.cog[2]);
      g.rotation.y = i < 2 ? w.steer : 0;
      g.scale.y = 1 - Math.min(0.25, (w.deflection + (w.flat ? 0.04 : 0)) / r);
      sp.rotation.x = w.spin;
      const sh = shockRefs.current[i];
      if (sh) {
        const len = Math.max(0.05, -yC);
        sh.scale.y = len;
        sh.position.y = yC / 2;
      }
    });
    // solid axles follow wheel centres
    [0, 1].forEach((a) => {
      const ax = axleRefs.current[a];
      if (!ax) return;
      const l = wheelRefs.current[a * 2],
        rr = wheelRefs.current[a * 2 + 1];
      if (!l || !rr) return;
      ax.position.set(0, (l.position.y + rr.position.y) / 2, l.position.z);
      ax.rotation.z =
        Math.PI / 2 +
        Math.atan2(l.position.y - rr.position.y, l.position.x - rr.position.x) * 0 +
        Math.atan((l.position.y - rr.position.y) / (l.position.x - rr.position.x));
    });
    if (hood.current)
      hood.current.rotation.x += ((hoodOpen ? -1.1 : 0) - hood.current.rotation.x) * 0.15;
    if (mud) paint.color.copy(base).lerp(MUD, mud() * 0.8);
  });

  const cabinLen =
    {
      pickup: 0.36,
      suv: 0.62,
      compact: 0.6,
      crawler: 0.45,
      buggy: 0.45,
      expedition: 0.26,
      classic: 0.42,
    }[style] * L;
  const cabinZ = {
    pickup: zc + L * 0.05,
    suv: zc - L * 0.06,
    compact: zc - L * 0.08,
    crawler: zc - 0.1,
    buggy: zc - 0.1,
    expedition: fz - v.body.overhangF - 0.3 - cabinLen / 2 + 0.6,
    classic: zc - L * 0.04,
  }[style];
  const lowerH = style === "buggy" || style === "crawler" ? H * 0.25 : H * 0.45;
  const cabinH = H - lowerH;
  const hoodLen = Math.max(0.6, fz - (cabinZ + cabinLen / 2));
  const open = style === "buggy" || style === "crawler";
  const e = spec.engine.def;
  const engineZ = spec.anchors.engine[2];
  const engSize = 0.35 + e.displacement * 0.06;
  const glass = "#1d2a33";

  return (
    <group ref={root} position={[-spec.cog[0], -spec.cog[1], -spec.cog[2]]}>
      {/* frame */}
      <group {...sel("skidPlates")}>
        {[-1, 1].map((sx) => (
          <mesh
            key={sx}
            position={[
              sx * W * 0.3,
              0.04,
              (zF + v.body.overhangF * 0.8 + zR - v.body.overhangR * 0.8) / 2,
            ]}
            castShadow
            material={mat("#1b1c1e")}
          >
            <boxGeometry args={[0.09, 0.16, L * 0.92]} />
          </mesh>
        ))}
      </group>
      {/* lower body / tub */}
      {!open && style !== "expedition" && (
        <group>
          {/* rear & cabin lower tub (behind engine bay) */}
          <mesh
            position={[0, bot + lowerH / 2, (rz + (fz - hoodLen)) / 2]}
            castShadow
            material={paint}
          >
            <boxGeometry args={[W, lowerH, Math.max(0.5, fz - hoodLen - rz)]} />
          </mesh>
          {/* left & right front fenders framing an open engine bay */}
          {[-1, 1].map((sx) => (
            <mesh
              key={sx}
              position={[sx * (W * 0.5 - 0.12), bot + lowerH / 2, fz - hoodLen / 2]}
              castShadow
              material={paint}
            >
              <boxGeometry args={[0.24, lowerH, hoodLen]} />
            </mesh>
          ))}
          {/* front radiator core & grille */}
          <mesh position={[0, bot + lowerH / 2, fz - 0.05]} castShadow material={paint}>
            <boxGeometry args={[W - 0.44, lowerH, 0.1]} />
          </mesh>
          <mesh
            position={[0, bot + lowerH * 0.55, fz + 0.005]}
            material={mat("#16181b", undefined, 0.5, 0.6)}
          >
            <boxGeometry args={[W * 0.52, lowerH * 0.5, 0.02]} />
          </mesh>
        </group>
      )}
      {!open && style === "expedition" && (
        <mesh position={[0, bot + lowerH / 2, zc]} castShadow material={paint}>
          <boxGeometry args={[W, lowerH, L]} />
        </mesh>
      )}
      {open && (
        <mesh position={[0, bot + lowerH / 2, zc - 0.1]} castShadow material={paint}>
          <boxGeometry args={[W * 0.85, lowerH, L * 0.7]} />
        </mesh>
      )}
      {/* cabin */}
      {!open && (
        <group position={[0, bot + lowerH, cabinZ]}>
          <mesh position={[0, cabinH / 2, 0]} castShadow material={paint}>
            <boxGeometry args={[W * 0.94, cabinH, cabinLen]} />
          </mesh>
          <mesh
            position={[0, cabinH * 0.55, cabinLen / 2 + 0.005]}
            material={mat(glass, undefined, 0.9, 0.1)}
          >
            <boxGeometry args={[W * 0.84, cabinH * 0.6, 0.02]} />
          </mesh>
          {[-1, 1].map((sx) => (
            <group key={sx}>
              <mesh
                position={[sx * (W * 0.47 + 0.005), cabinH * 0.58, 0]}
                material={mat(glass, undefined, 0.9, 0.1)}
              >
                <boxGeometry args={[0.02, cabinH * 0.5, cabinLen * 0.86]} />
              </mesh>
              <mesh
                position={[sx * (W * 0.5 + 0.12), cabinH * 0.22, cabinLen * 0.37]}
                castShadow
                material={mat("#202326", undefined, 0.65, 0.25)}
              >
                <boxGeometry args={[0.22, 0.18, 0.28]} />
              </mesh>
              <mesh
                position={[sx * (W * 0.5 + 0.025), -lowerH * 0.15, -cabinLen * 0.2]}
                material={mat("#303338", undefined, 0.8, 0.24)}
              >
                <boxGeometry args={[0.035, 0.04, 0.17]} />
              </mesh>
              <mesh
                position={[sx * (W * 0.5 + 0.006), -lowerH * 0.45, -cabinLen * 0.4]}
                material={mat("#202326")}
              >
                <boxGeometry args={[0.012, lowerH * 0.75, 0.008]} />
              </mesh>
            </group>
          ))}
        </group>
      )}
      {/* pickup bed */}
      {style === "pickup" && (
        <group position={[0, bot + lowerH, (cabinZ - cabinLen / 2 + rz) / 2]}>
          {[-1, 1].map((sx) => (
            <mesh key={sx} position={[sx * W * 0.47, 0.22, 0]} castShadow material={paint}>
              <boxGeometry args={[0.05, 0.44, cabinZ - cabinLen / 2 - rz]} />
            </mesh>
          ))}
          <mesh position={[0, 0.22, -(cabinZ - cabinLen / 2 - rz) / 2]} material={paint}>
            <boxGeometry args={[W * 0.94, 0.44, 0.05]} />
          </mesh>
        </group>
      )}
      {/* expedition habitat */}
      {style === "expedition" && (
        <mesh
          position={[0, bot + lowerH + H * 0.55, (cabinZ - cabinLen / 2 - 0.1 + rz) / 2]}
          castShadow
          material={mat("#e8e2d2", undefined, 0.3, 0.8)}
        >
          <boxGeometry args={[W * 1.02, H * 1.1, cabinZ - cabinLen / 2 - 0.1 - rz]} />
        </mesh>
      )}
      {/* tube cage for buggy / crawler */}
      {open && (
        <group>
          {[-1, 1].flatMap((sx) => [
            tube(
              [sx * W * 0.42, bot + lowerH, cabinZ + cabinLen / 2],
              [sx * W * 0.38, bot + H, cabinZ + cabinLen * 0.25],
              0.03,
              "#222",
              undefined,
              `a${sx}`,
            ),
            tube(
              [sx * W * 0.38, bot + H, cabinZ + cabinLen * 0.25],
              [sx * W * 0.38, bot + H, cabinZ - cabinLen / 2],
              0.03,
              "#222",
              undefined,
              `b${sx}`,
            ),
            tube(
              [sx * W * 0.38, bot + H, cabinZ - cabinLen / 2],
              [sx * W * 0.42, bot + lowerH, rz + 0.3],
              0.03,
              "#222",
              undefined,
              `c${sx}`,
            ),
            tube(
              [sx * W * 0.42, bot + lowerH, cabinZ + cabinLen / 2],
              [sx * W * 0.4, bot + lowerH * 0.6, fz - 0.1],
              0.03,
              "#222",
              undefined,
              `d${sx}`,
            ),
          ])}
          {tube(
            [-W * 0.38, bot + H, cabinZ - cabinLen / 2],
            [W * 0.38, bot + H, cabinZ - cabinLen / 2],
            0.03,
            "#222",
          )}
          {tube(
            [-W * 0.38, bot + H, cabinZ + cabinLen * 0.25],
            [W * 0.38, bot + H, cabinZ + cabinLen * 0.25],
            0.03,
            "#222",
          )}
          {/* seats */}
          {[-1, 1].map((sx) => (
            <mesh
              key={sx}
              position={[sx * W * 0.2, bot + lowerH + 0.3, cabinZ]}
              material={mat("#151515")}
            >
              <boxGeometry args={[0.45, 0.6, 0.15]} />
            </mesh>
          ))}
        </group>
      )}
      {/* hood (hinged at windscreen) */}
      {style !== "buggy" && (
        <group ref={hood} position={[0, bot + lowerH, fz - hoodLen]}>
          <mesh position={[0, 0.03, hoodLen / 2]} castShadow material={paint}>
            <boxGeometry args={[W * (open ? 0.7 : 0.96), 0.06, hoodLen]} />
          </mesh>
        </group>
      )}
      {/* engine bay */}
      <Anim slot="engine" installAnim={installAnim}>
        <group position={[0, bot + lowerH - engSize * 0.5, engineZ]} {...sel("engine")}>
          <mesh castShadow material={mat(e.diesel ? "#3a3f44" : "#7b7f86", "engine", 0.7, 0.35)}>
            <boxGeometry args={[engSize * 1.1, engSize, engSize * 1.4]} />
          </mesh>
          <mesh
            position={[0, engSize * 0.55, 0]}
            material={mat(e.displacement > 5 ? "#9b1f1f" : "#202326", "cylinderHead")}
          >
            <boxGeometry args={[engSize * 0.9, 0.08, engSize * 1.2]} />
          </mesh>
          {spec.engine.forced.kind === "turbo" && (
            <group position={[engSize * 0.7, 0, engSize * 0.2]} {...sel("turbo")}>
              <mesh rotation={[0, 0, Math.PI / 2]} material={mat("#b8b2a6", "turbo", 0.9, 0.3)}>
                <torusGeometry args={[0.07 + spec.engine.forced.maxBoost * 0.025, 0.04, 8, 16]} />
              </mesh>
            </group>
          )}
          {spec.engine.forced.kind === "super" && (
            <mesh
              position={[0, engSize * 0.7, 0]}
              material={mat("#c9c9c9", "supercharger", 0.9, 0.25)}
              {...sel("supercharger")}
            >
              <boxGeometry args={[engSize * 0.6, 0.18, engSize * 0.9]} />
            </mesh>
          )}
          <mesh
            position={[-engSize * 0.7, engSize * 0.3, 0]}
            material={mat(has("intake") ? "#c43" : "#222", "intake")}
            {...sel("intake")}
          >
            <cylinderGeometry args={[0.06, 0.06, 0.25, 10]} />
          </mesh>
          <mesh
            position={[0, engSize * 0.2, -engSize * 0.8]}
            material={mat(has("ecu") ? "#b6f03c" : "#444", "ecu")}
            {...sel("ecu")}
          >
            <boxGeometry args={[0.18, 0.06, 0.12]} />
          </mesh>
        </group>
      </Anim>
      {spec.engine.forced.kind !== "none" && (
        <mesh
          position={[0, bot + lowerH * 0.5, fz - 0.06]}
          material={mat("#9aa0a6", "intercooler", 0.8, 0.4)}
          {...sel("intercooler")}
        >
          <boxGeometry args={[W * 0.6, lowerH * 0.5, 0.06]} />
        </mesh>
      )}
      {/* lights */}
      {[-1, 1].map((sx) => (
        <group key={sx}>
          <mesh
            position={[sx * W * 0.36, bot + lowerH * 0.75, fz + 0.005]}
            material={mat("#fff6d8", undefined, 0.3, 0.6, lightsOn ? "#fff1c0" : undefined)}
          >
            <boxGeometry args={[0.22, 0.1, 0.02]} />
          </mesh>
          <mesh position={[sx * W * 0.42, bot + lowerH * 0.75, rz - 0.005]} material={tailMaterial}>
            <boxGeometry args={[0.14, 0.12, 0.02]} />
          </mesh>
        </group>
      ))}
      {/* exterior parts */}
      {has("frontBumper") && (
        <Anim slot="frontBumper" installAnim={installAnim}>
          <mesh
            position={[0, 0.25 + spec.ext.bumperBottomF + 0.1, fz + spec.ext.bumperExtF * 0.5]}
            castShadow
            material={mat("#1e1f21", "frontBumper", 0.6, 0.5)}
            {...sel("frontBumper")}
          >
            <boxGeometry
              args={[W * (P("frontBumper").id.includes("stubby") ? 0.7 : 1.02), 0.24, 0.22]}
            />
          </mesh>
        </Anim>
      )}
      {has("rearBumper") && (
        <Anim slot="rearBumper" installAnim={installAnim}>
          <mesh
            position={[0, 0.25 + spec.ext.bumperBottomR + 0.1, rz - 0.06]}
            castShadow
            material={mat("#1e1f21", "rearBumper", 0.6, 0.5)}
            {...sel("rearBumper")}
          >
            <boxGeometry args={[W * 1.02, 0.22, 0.2]} />
          </mesh>
        </Anim>
      )}
      {has("bullbar") && (
        <Anim slot="bullbar" installAnim={installAnim}>
          <group {...sel("bullbar")}>
            {[-1, 1].map((sx) =>
              tube(
                [sx * W * 0.35, 0.35, fz + 0.14],
                [sx * W * 0.3, bot + lowerH + 0.15, fz + 0.1],
                0.035,
                "#2a2b2d",
                "bullbar",
                sx,
              ),
            )}
            {tube(
              [-W * 0.3, bot + lowerH + 0.15, fz + 0.1],
              [W * 0.3, bot + lowerH + 0.15, fz + 0.1],
              0.035,
              "#2a2b2d",
              "bullbar",
            )}
          </group>
        </Anim>
      )}
      {has("winch") && (
        <Anim slot="winch" installAnim={installAnim}>
          <mesh
            position={[0, 0.42 + spec.ext.bumperBottomF, fz + 0.12]}
            rotation={[0, 0, Math.PI / 2]}
            material={mat("#333", "winch", 0.7)}
            {...sel("winch")}
          >
            <cylinderGeometry args={[0.09, 0.09, 0.5, 12]} />
          </mesh>
        </Anim>
      )}
      {has("snorkel") && (
        <Anim slot="snorkel" installAnim={installAnim}>
          <group {...sel("snorkel")}>
            {tube(
              [W * 0.5, bot + lowerH * 0.6, fz - hoodLen + 0.1],
              [W * 0.5, spec.ext.intakeY + 0.1, fz - hoodLen + 0.1],
              0.05,
              "#111",
              "snorkel",
            )}
          </group>
        </Anim>
      )}
      {has("roofRack") && (
        <Anim slot="roofRack" installAnim={installAnim}>
          <mesh
            position={[0, bot + H + 0.06 + (style === "expedition" ? H * 0.15 : 0), cabinZ - 0.1]}
            material={mat("#151515", "roofRack")}
            {...sel("roofRack")}
          >
            <boxGeometry args={[W * 0.9, 0.05, Math.max(cabinLen, 1.2)]} />
          </mesh>
        </Anim>
      )}
      {has("roofTent") && (
        <Anim slot="roofTent" installAnim={installAnim}>
          <mesh
            position={[0, bot + H + 0.25, cabinZ - 0.1]}
            castShadow
            material={mat("#d8d4c8", "roofTent", 0.3, 0.8)}
            {...sel("roofTent")}
          >
            <boxGeometry args={[W * 0.88, 0.3, 2.1]} />
          </mesh>
        </Anim>
      )}
      {has("lightBar") && (
        <Anim slot="lightBar" installAnim={installAnim}>
          <mesh
            position={[0, bot + H + 0.12, cabinZ + cabinLen / 2 - 0.05]}
            material={mat("#222", "lightBar", 0.3, 0.6, lightsOn ? "#f4f8ff" : undefined)}
            {...sel("lightBar")}
          >
            <boxGeometry args={[W * 0.8, 0.08, 0.08]} />
          </mesh>
        </Anim>
      )}
      {has("auxLights") && (
        <Anim slot="auxLights" installAnim={installAnim}>
          {[-1, 1].map((sx) => (
            <mesh
              key={sx}
              position={[sx * W * 0.25, 0.62 + spec.ext.bumperBottomF, fz + 0.18]}
              rotation={[Math.PI / 2, 0, 0]}
              material={mat("#222", "auxLights", 0.3, 0.6, lightsOn ? "#fff6dc" : undefined)}
              {...sel("auxLights")}
            >
              <cylinderGeometry args={[0.08, 0.08, 0.08, 12]} />
            </mesh>
          ))}
        </Anim>
      )}
      {has("sliders") && (
        <Anim slot="sliders" installAnim={installAnim}>
          <group {...sel("sliders")}>
            {[-1, 1].map((sx) =>
              tube(
                [sx * W * 0.5, 0.0, zF - 0.5],
                [sx * W * 0.5, 0.0, zR + 0.5],
                0.05,
                "#1a1a1a",
                "sliders",
                sx,
              ),
            )}
          </group>
        </Anim>
      )}
      {has("skidPlates") && (
        <Anim slot="skidPlates" installAnim={installAnim}>
          <mesh
            position={[0, -0.07, (engineZ + 0) / 2]}
            material={mat(
              P("skidPlates").id.includes("alu") ? "#c0c4c8" : "#3b3d40",
              "skidPlates",
              0.8,
            )}
            {...sel("skidPlates")}
          >
            <boxGeometry args={[W * 0.6, 0.02, Math.abs(engineZ) + 1.2]} />
          </mesh>
        </Anim>
      )}
      {has("spareCarrier") && (
        <Anim slot="spareCarrier" installAnim={installAnim}>
          <mesh
            position={[0, bot + lowerH + 0.15, rz - 0.25]}
            rotation={[Math.PI / 2, 0, 0]}
            material={mat("#151515", "spareCarrier", 0.3, 0.9)}
            {...sel("spareCarrier")}
          >
            <cylinderGeometry args={[r, r, spec.tyre.width, 20]} />
          </mesh>
        </Anim>
      )}
      {has("recovery") && (
        <Anim slot="recovery" installAnim={installAnim}>
          {[-1, 1].map((sx) => (
            <mesh
              key={sx}
              position={[sx * (W * 0.5 + 0.03), bot + lowerH + 0.3, rz + 0.8]}
              material={mat("#e86a1c", "recovery")}
              {...sel("recovery")}
            >
              <boxGeometry args={[0.04, 0.3, 1.1]} />
            </mesh>
          ))}
        </Anim>
      )}
      {/* driveline: transfer case, driveshafts, diffs, exhaust */}
      <mesh
        position={[0, -0.02, 0.2]}
        material={mat("#4a4d52", "transferCase", 0.7)}
        {...sel("transferCase")}
      >
        <boxGeometry args={[0.3, 0.22, 0.35]} />
      </mesh>
      <mesh
        position={[0, 0.0, 0.6]}
        material={mat("#55585d", "transmission", 0.7)}
        {...sel("transmission")}
      >
        <boxGeometry args={[0.35, 0.3, 0.6]} />
      </mesh>
      {tube([0, -0.04, 0.2], [0, -spec.restLength * 0.6, zF], 0.04, "#2b2b2b", "driveshaft")}
      {tube([0, -0.04, 0.2], [0, -spec.restLength * 0.6, zR], 0.04, "#2b2b2b", "driveshaft")}
      {tube(
        [W * 0.2, -0.05, engineZ - 0.3],
        [W * 0.25, -0.05, rz + 0.1],
        0.04,
        has("exhaust") ? "#c9c3b5" : "#59544c",
        "exhaust",
      )}
      {/* axles: solid tubes or IFS diff + CV shafts */}
      {[0, 1].map((a) => {
        const solid = a === 0 ? v.suspension.solidFront : v.suspension.solidRear;
        const z = a === 0 ? zF : zR;
        const slot: Slot = a === 0 ? "frontDiff" : "rearDiff";
        return solid ? (
          <mesh
            key={a}
            ref={(el) => {
              axleRefs.current[a] = el;
            }}
            position={[0, -spec.restLength * 0.6, z]}
            rotation={[0, 0, Math.PI / 2]}
            material={mat("#3a3c3f", "axles", 0.6)}
            {...sel("axles")}
          >
            <cylinderGeometry args={[0.055, 0.055, spec.track, 10]} />
          </mesh>
        ) : (
          <mesh
            key={a}
            position={[0, -spec.restLength * 0.35, z]}
            material={mat("#3a3c3f", slot, 0.6)}
            {...sel(slot)}
          >
            <sphereGeometry args={[0.14, 12, 10]} />
          </mesh>
        );
      })}
      {/* wheels + suspension */}
      {spec.mounts.map((mount, i) => {
        const left = i % 2 === 0;
        const susp = P("suspension").p.type;
        const shockColor =
          susp === "coilover" || susp === "longtravel"
            ? "#e8711c"
            : susp === "air"
              ? "#111"
              : susp === "adjshocks"
                ? "#c8a21c"
                : "#2f6fd6";
        const discR = Math.min(
          spec.tyre.rimRadius - 0.03,
          v.discRadius + 0.04 + getPart(spec.build, "brakeDiscs").p.radiusAdd,
        );
        return (
          <group key={i}>
            <group position={[(left ? 1 : -1) * (spec.track / 2 - 0.2), 0, mount[2] + spec.cog[2]]}>
              <group
                ref={(el) => {
                  shockRefs.current[i] = el;
                }}
                {...sel("suspension")}
              >
                <mesh material={mat(shockColor, "suspension", 0.5)}>
                  <cylinderGeometry
                    args={[susp === "air" ? 0.08 : 0.045, susp === "air" ? 0.08 : 0.045, 1, 16]}
                  />
                </mesh>
                {susp !== "air" && susp !== "leaf" && (
                  <mesh geometry={COIL} material={mat("#d8d8d8", "suspension", 0.3)} />
                )}
              </group>
            </group>
            <group
              ref={(el) => {
                wheelRefs.current[i] = el;
              }}
            >
              <group
                ref={(el) => {
                  spinRefs.current[i] = el;
                }}
              >
                <mesh
                  rotation={[0, 0, Math.PI / 2]}
                  castShadow
                  material={mat("#141414", "tyre", 0, 0.95)}
                  {...sel("tyre")}
                >
                  <cylinderGeometry args={[r, r, spec.tyre.width, 28]} />
                </mesh>
                {[0, 1, 2, 3, 4, 5].map((k) => (
                  <mesh
                    key={k}
                    rotation={[(k * Math.PI) / 6, 0, 0]}
                    material={mat("#1f1f1f", undefined, 0, 0.98)}
                  >
                    <boxGeometry args={[spec.tyre.width * 0.94, r * 2 + 0.028, 0.055]} />
                  </mesh>
                ))}
                <mesh
                  rotation={[0, 0, Math.PI / 2]}
                  position={[(left ? 1 : -1) * 0.01, 0, 0]}
                  material={mat(
                    { steel: "#2a2a2a", alloy: "#a8adb3", forged: "#3d3f44", beadlock: "#1a1a1a" }[
                      spec.tyre.material
                    ],
                    "wheel",
                    0.85,
                    0.3,
                  )}
                  {...sel("wheel")}
                >
                  <cylinderGeometry
                    args={[spec.tyre.rimRadius, spec.tyre.rimRadius, spec.tyre.width + 0.02, 8]}
                  />
                </mesh>
                {spec.tyre.beadlock && (
                  <mesh rotation={[0, 0, Math.PI / 2]} material={mat("#b6f03c")}>
                    <torusGeometry args={[spec.tyre.rimRadius, 0.02, 6, 24]} />
                  </mesh>
                )}
              </group>
              <mesh
                rotation={[0, 0, Math.PI / 2]}
                position={[(left ? -1 : 1) * (spec.tyre.width / 2 - 0.02), 0, 0]}
                material={mat("#8d8f92", "brakeDiscs", 0.9, 0.35)}
                {...sel("brakeDiscs")}
              >
                <cylinderGeometry args={[discR, discR, 0.03, 20]} />
              </mesh>
              {has("mudFlaps") && i >= 2 && (
                <mesh position={[0, -r * 0.4, -r - 0.05]} material={mat("#0f0f0f")}>
                  <boxGeometry args={[spec.tyre.width, r * 0.8, 0.01]} />
                </mesh>
              )}
            </group>
            {has("flares") && (
              <mesh
                position={[(left ? 1 : -1) * (W / 2 + 0.03), bot + 0.1, mount[2] + spec.cog[2]]}
                material={mat("#111", "flares")}
                {...sel("flares")}
              >
                <boxGeometry args={[0.1, 0.08, r * 2.1]} />
              </mesh>
            )}
          </group>
        );
      })}
      {lightsOn && (
        <>
          {[-1, 1].map((sx) => (
            <HeadlightBeam
              key={sx}
              x={sx * W * 0.36}
              y={bot + lowerH * 0.75}
              z={fz + 0.03}
              power={spec.ext.light}
            />
          ))}
        </>
      )}
    </group>
  );
}

export const inches = (m: number) => (m / IN).toFixed(1) + '"';
