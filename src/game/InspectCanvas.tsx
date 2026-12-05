import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { Environment, Lightformer, OrbitControls } from "@react-three/drei";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { VehicleSpec } from "@/sim/build";
import type { Slot } from "@/sim/parts";
import { VehicleModel, type WheelPose } from "./VehicleModel";
import { useGame } from "./store";
import { QUALITY_PRESETS, computeTargetDpr } from "./quality";

export type InspectView = "exterior" | "engine" | "underside" | "frontWheel" | "rearAxle";

const VIEW_PRESETS: Record<
  InspectView,
  { pos: [number, number, number]; target: [number, number, number] }
> = {
  exterior: { pos: [4.8, 2.2, 5.2], target: [0, 0.9, 0] },
  engine: { pos: [1.8, 2.4, 3.2], target: [0, 1.15, 1.25] },
  underside: { pos: [3.2, 0.45, 2.2], target: [0, 0.65, 0] },
  frontWheel: { pos: [2.8, 0.85, 2.1], target: [0.6, 0.55, 1.3] },
  rearAxle: { pos: [-2.8, 0.75, -2.5], target: [0, 0.55, -1.2] },
};

function CameraRig({ view, liftY }: { view: InspectView; liftY: number }) {
  const ctrl = useRef<OrbitControlsImpl>(null);
  const { camera } = useThree();
  const goalPos = useRef(new THREE.Vector3(...VIEW_PRESETS.exterior.pos));
  const goalTgt = useRef(new THREE.Vector3(...VIEW_PRESETS.exterior.target));
  const animating = useRef(false);

  useEffect(() => {
    const p = VIEW_PRESETS[view];
    goalPos.current.set(
      p.pos[0],
      p.pos[1] + (view === "underside" ? liftY * 0.4 : liftY * 0.7),
      p.pos[2],
    );
    goalTgt.current.set(p.target[0], p.target[1] + liftY, p.target[2]);
    animating.current = true;
  }, [view, liftY]);

  useFrame((_, dt) => {
    if (!animating.current || !ctrl.current) return;
    const k = 1 - Math.exp(-7 * Math.min(dt, 0.05));
    camera.position.lerp(goalPos.current, k);
    ctrl.current.target.lerp(goalTgt.current, k);
    ctrl.current.update();
    if (camera.position.distanceTo(goalPos.current) < 0.03) animating.current = false;
  });

  return (
    <OrbitControls
      ref={ctrl}
      enablePan
      minDistance={1.6}
      maxDistance={14}
      maxPolarAngle={Math.PI * 0.62}
      onStart={() => {
        animating.current = false;
      }}
    />
  );
}

function WorkshopFloor({ liftY }: { liftY: number }) {
  return (
    <group>
      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[40, 40]} />
        <meshStandardMaterial color="#23262b" roughness={0.85} metalness={0.1} />
      </mesh>
      <gridHelper args={[24, 24, "#3b4048", "#2d3138"]} position={[0, 0.005, 0]} />
      {liftY > 0.05 && (
        <group>
          {[-1.55, 1.55].map((x) => (
            <group key={x} position={[x, 0, 0]}>
              <mesh position={[0, 1.6, 0]} castShadow>
                <boxGeometry args={[0.18, 3.2, 0.22]} />
                <meshStandardMaterial color="#3c4148" metalness={0.7} roughness={0.35} />
              </mesh>
              <mesh position={[x > 0 ? -0.55 : 0.55, liftY + 0.35, 0]}>
                <boxGeometry args={[1.1, 0.1, 1.6]} />
                <meshStandardMaterial color="#e8711c" metalness={0.5} roughness={0.4} />
              </mesh>
            </group>
          ))}
        </group>
      )}
    </group>
  );
}

export function InspectCanvas({
  spec,
  view,
  hoodOpen,
  onLift,
  highlight,
  onSelect,
  installAnim,
}: {
  spec: VehicleSpec;
  view: InspectView;
  hoodOpen: boolean;
  onLift: boolean;
  highlight: Slot | null;
  onSelect: (s: Slot) => void;
  installAnim: { slot: Slot; t0: number } | null;
}) {
  const { settings } = useGame();
  const quality = QUALITY_PRESETS[settings.graphicsPreset];
  const liftY = onLift ? 1.15 : 0;
  // Static settled suspension pose: when on hoist wheels droop fully; on floor they sit at static sag
  const poses = useMemo<WheelPose[]>(() => {
    const g = 9.81;
    const fLoad = (spec.mass * g * spec.frontShare) / 2;
    const rLoad = (spec.mass * g * (1 - spec.frontShare)) / 2;
    const compF = onLift
      ? 0
      : Math.min(spec.travel * 0.85, Math.max(0, fLoad / spec.kF - spec.preloadF));
    const compR = onLift
      ? 0
      : Math.min(spec.travel * 0.85, Math.max(0, rLoad / spec.kR - spec.preloadR));
    return [compF, compF, compR, compR].map((compression) => ({
      compression,
      spin: 0,
      steer: 0,
      deflection: onLift ? 0 : 0.015,
      flat: false,
    }));
  }, [spec, onLift]);

  const staticComp = poses[0]?.compression ?? 0;
  const cogY = spec.cog[1] + spec.restLength - staticComp + spec.tyre.radius + liftY;

  return (
    <Canvas
      shadows={quality.shadows ? "percentage" : false}
      dpr={computeTargetDpr(settings.graphicsPreset, settings.resolutionScale, 1)}
      camera={{ fov: 42, near: 0.1, far: 100, position: [4.8, 2.2, 5.2] }}
    >
      <color attach="background" args={["#1a1d21"]} />
      <fog attach="fog" args={["#1a1d21", 12, 30]} />
      <hemisphereLight args={["#dfe6f0", "#2a2c30", 0.55]} />
      <directionalLight
        position={[6, 10, 6]}
        intensity={1.8}
        castShadow={quality.shadows}
        shadow-mapSize={[quality.shadowMapSize, quality.shadowMapSize]}
      />
      <directionalLight position={[-6, 4, -5]} intensity={0.7} color="#c8dcff" />
      <pointLight
        position={[0, 0.35, 0]}
        intensity={onLift ? 3.5 : 0.6}
        distance={8}
        color="#fff4dc"
      />
      <Environment>
        <Lightformer intensity={1.6} position={[0, 6, 0]} scale={[12, 12, 1]} />
        <Lightformer
          intensity={0.9}
          color="#cfe0ff"
          position={[-6, 2, 0]}
          rotation-y={Math.PI / 2}
          scale={[14, 2, 1]}
        />
        <Lightformer
          intensity={0.8}
          color="#ffdfb8"
          position={[6, 2, 2]}
          rotation-y={-Math.PI / 2}
          scale={[14, 2, 1]}
        />
      </Environment>
      <WorkshopFloor liftY={liftY} />
      <group position={[0, cogY, 0]}>
        <VehicleModel
          spec={spec}
          wheels={() => poses}
          hoodOpen={hoodOpen}
          highlight={highlight}
          onSelect={onSelect}
          installAnim={installAnim}
        />
      </group>
      <CameraRig view={view} liftY={liftY} />
    </Canvas>
  );
}
