// HUDController: every value comes from telemetry(sim).
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Telemetry } from "@/sim/vehicle";
import { DIFF_NAME } from "@/sim/vehicle";
import { SURFACES } from "@/sim/terrain";
import { vehicleById } from "@/sim/vehicles";
import { useGame, updateSettings } from "./store";
import type { WorldState } from "./World";

export interface TouchState {
  throttle: number;
  brake: number;
  steer: number;
  handbrake: boolean;
  reel: boolean;
}
type Actions = Record<string, (...a: never[]) => void> & {
  cam: () => void;
  range: (r: "2H" | "4H" | "4L") => void;
  lock: (w: "front" | "rear" | "center") => void;
  reset: () => void;
  winch: () => void;
  boards: () => void;
  spare: () => void;
  garage: () => void;
  home: () => void;
};

function Gauge({
  label,
  value,
  unit,
  pct,
  warn,
}: {
  label: string;
  value: string;
  unit?: string;
  pct?: number;
  warn?: boolean;
}) {
  return (
    <div className="min-w-0">
      <div className="flex items-baseline justify-between gap-1">
        <span className="hud-label truncate">{label}</span>
        <span className={`hud-value text-xs ${warn ? "text-destructive" : "text-foreground"}`}>
          {value}
          {unit && <span className="text-muted-foreground"> {unit}</span>}
        </span>
      </div>
      {pct !== undefined && (
        <div className="mt-0.5 h-1 w-full rounded-sm bg-muted">
          <div
            className={`h-full rounded-sm ${warn ? "bg-destructive" : "bg-primary"}`}
            style={{ width: `${Math.max(0, Math.min(100, pct))}%` }}
          />
        </div>
      )}
    </div>
  );
}

const ARC0 = 135, ARC = 270; // dial sweep in SVG degrees (0 = +x, clockwise): starts lower-left, ends lower-right
function pt(cx: number, r: number, deg: number) {
  const a = (deg * Math.PI) / 180;
  return [cx + r * Math.cos(a), cx + r * Math.sin(a)] as const;
}
function arc(cx: number, r: number, d0: number, d1: number) {
  const [x0, y0] = pt(cx, r, d0), [x1, y1] = pt(cx, r, d1);
  return `M${x0} ${y0} A${r} ${r} 0 ${d1 - d0 > 180 ? 1 : 0} 1 ${x1} ${y1}`;
}
/** Analog dial with needle, numbered major ticks and an optional red zone. */
function Dial({ value, max, major, label, red, children }: { value: number; max: number; major: number; label: string; red?: number; children?: ReactNode }) {
  const C = 60, ang = (x: number) => ARC0 + (ARC * Math.max(0, Math.min(max, x))) / max;
  const ticks: ReactNode[] = [];
  for (let x = 0; x <= max + 1e-6; x += major / 2) {
    const isMaj = Math.abs(x / major - Math.round(x / major)) < 1e-6;
    const [x0, y0] = pt(C, isMaj ? 44 : 48, ang(x)), [x1, y1] = pt(C, 53, ang(x));
    ticks.push(<line key={x} x1={x0} y1={y0} x2={x1} y2={y1} stroke={red !== undefined && x >= red ? "var(--color-destructive)" : "var(--color-foreground)"} strokeWidth={isMaj ? 2 : 1} />);
    if (isMaj) {
      const [tx, ty] = pt(C, 35, ang(x));
      ticks.push(<text key={`t${x}`} x={tx} y={ty + 3} textAnchor="middle" fontSize="9" fill="var(--color-muted-foreground)" className="hud-value">{Math.round(x / (max > 1000 ? 1000 : 1))}</text>);
    }
  }
  const [nx, ny] = pt(C, 50, ang(value));
  return (
    <svg viewBox="0 0 120 120" className="h-auto w-full" role="img" aria-label={`${label} ${Math.round(value)}`}>
      <circle cx={C} cy={C} r={58} fill="oklch(0.12 0.005 260)" stroke="var(--color-border)" strokeWidth={3} />
      <circle cx={C} cy={C} r={55} fill="none" stroke="oklch(0.3 0.01 260)" strokeWidth={1} />
      {red !== undefined && <path d={arc(C, 51, ang(red), ang(max))} stroke="var(--color-destructive)" strokeWidth={5} fill="none" opacity={0.8} />}
      {ticks}
      <text x={C} y={C + 22} textAnchor="middle" fontSize="7" fill="var(--color-muted-foreground)" className="hud-label">{label}</text>
      {children}
      <line x1={C} y1={C} x2={nx} y2={ny} stroke="var(--color-primary)" strokeWidth={2.5} strokeLinecap="round" />
      <circle cx={C} cy={C} r={5} fill="oklch(0.25 0.01 260)" stroke="var(--color-primary)" />
    </svg>
  );
}
/** Pitch/roll inclinometer: tilting vehicle silhouettes, amber past 25°, red past 35°. */
function Incline({ deg, kind }: { deg: number; kind: "pitch" | "roll" }) {
  const a = Math.abs(deg), col = a > 35 ? "var(--color-destructive)" : a > 25 ? "oklch(0.8 0.16 80)" : "var(--color-foreground)";
  return (
    <div className="flex flex-col items-center">
      <svg viewBox="0 0 60 40" className="h-9 w-14" role="img" aria-label={`${kind} ${deg.toFixed(0)} degrees`}>
        <line x1={4} y1={30} x2={56} y2={30} stroke="var(--color-border)" />
        <g transform={`rotate(${kind === "pitch" ? -deg : deg} 30 22)`} fill="none" stroke={col} strokeWidth={2}>
          {kind === "pitch" ? (
            <><path d="M12 24 h36 v-6 h-8 l-4 -6 h-12 l-2 6 h-10 z" /><circle cx={18} cy={26} r={4} /><circle cx={42} cy={26} r={4} /></>
          ) : (
            <><path d="M16 26 v-8 l4 -8 h20 l4 8 v8 z" /><rect x={12} y={24} width={6} height={6} /><rect x={42} y={24} width={6} height={6} /></>
          )}
        </g>
      </svg>
      <span className="hud-value text-xs" style={{ color: col }}>{kind === "pitch" ? "PITCH" : "ROLL"} {a.toFixed(0)}°</span>
    </div>
  );
}
function Cluster({ t, onRange }: { t: Telemetry; onRange: (r: "2H" | "4H" | "4L") => void }) {
  const rpmMax = Math.ceil((t.revLimit + 500) / 1000) * 1000;
  const kmh = Math.abs(t.indicatedKmh);
  const lock = (on: boolean) => (on ? "var(--color-primary)" : "var(--color-border)");
  const fourWd = t.range !== "2H" || t.fullTime;
  return (
    <div>
      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1">
        <Dial value={t.rpm} max={rpmMax} major={1000} label="x1000 r/min" red={t.revLimit}>
          <text x={60} y={88} textAnchor="middle" fontSize="20" fill="var(--color-primary)" className="hud-value">{t.gear === -1 ? "R" : t.gear === 0 ? "N" : t.gear}</text>
        </Dial>
        <div className="flex flex-col items-center gap-1">
          <Incline deg={t.pitchDeg} kind="pitch" />
          <Incline deg={t.rollDeg} kind="roll" />
          {/* drivetrain schematic: axles light up when driven, diff dots when locked */}
          <svg viewBox="0 0 40 56" className="h-12 w-9" role="img" aria-label="Drivetrain status">
            <line x1={6} y1={10} x2={34} y2={10} stroke={fourWd ? "var(--color-primary)" : "var(--color-border)"} strokeWidth={2} />
            <line x1={6} y1={46} x2={34} y2={46} stroke="var(--color-primary)" strokeWidth={2} />
            <line x1={20} y1={10} x2={20} y2={46} stroke={fourWd ? "var(--color-primary)" : "var(--color-border)"} strokeWidth={2} />
            {[6, 34].map((x) => [10, 46].map((y) => <rect key={`${x}${y}`} x={x - 3} y={y - 6} width={6} height={12} rx={1} fill="oklch(0.3 0.01 260)" />))}
            <circle cx={20} cy={10} r={3.5} fill={lock(t.frontLock)} />
            <circle cx={20} cy={28} r={3.5} fill={lock(t.centerLock)} />
            <circle cx={20} cy={46} r={3.5} fill={lock(t.rearLock)} />
          </svg>
        </div>
        <Dial value={kmh} max={kmh > 160 ? 240 : 160} major={20} label="km/h">
          <text x={60} y={88} textAnchor="middle" fontSize="14" fill="var(--color-foreground)" className="hud-value">{kmh.toFixed(0)}</text>
        </Dial>
      </div>
      <div className="mt-1 flex items-center justify-center gap-1">
        {(["2H", "4H", "4L"] as const).map((r) => (
          <button key={r} className="hud-chip" data-on={t.range === r} onClick={() => onRange(r)}>{r}</button>
        ))}
        <span className="hud-value ml-2 text-xs text-muted-foreground">
          {t.frontLock ? "F" : "-"}{t.centerLock ? "C" : "-"}{t.rearLock ? "R" : "-"} LOCK
        </span>
      </div>
    </div>
  );
}

export function Hud({
  tele: t,
  cam,
  actions,
  world,
}: {
  tele: Telemetry | null;
  cam: string;
  actions: Actions;
  world: React.MutableRefObject<WorldState>;
}) {
  const game = useGame();
  const v = vehicleById(game.active);
  const [open, setOpen] = useState(true);
  const [clock, setClock] = useState("");
  useEffect(() => {
    const id = setInterval(() => {
      const h = world.current.time;
      setClock(
        `${String(Math.floor(h)).padStart(2, "0")}:${String(Math.floor((h % 1) * 60)).padStart(2, "0")}`,
      );
    }, 1000);
    return () => clearInterval(id);
  }, [world]);
  const warns = t
    ? ([
        t.lean && "LEAN",
        t.knock && "KNOCK",
        t.knockRetard && "KNOCK RETARD",
        t.misfire && "MISFIRE",
        t.coolant > 112 && "OVERHEAT",
        t.stalled && "STALLED",
        t.engineDamage > 0.05 && `ENGINE ${Math.round(t.engineDamage * 100)}%`,
        (t.shaftDamage[0] ?? 0) >= 1 && "FRONT SHAFT BROKEN",
        (t.shaftDamage[1] ?? 0) >= 1 && "REAR SHAFT BROKEN",
        t.fuelPct < 10 && "LOW FUEL",
        t.transTemp > 120 && "TRANS HOT",
        t.winch && "WINCH ON",
      ].filter(Boolean) as string[])
    : [];
  return (
    <>
      {/* top bar */}
      <div className="pointer-events-none absolute inset-x-2 top-2 flex flex-wrap items-start justify-between gap-2">
        <div className="hud-panel pointer-events-auto flex items-center gap-2 px-3 py-1.5">
          <span className="hud-label hidden sm:inline">Chaco Canyon</span>
          <span className="text-sm font-semibold">{v.name}</span>
          <span className="hud-value text-xs text-primary">{game.credits.toLocaleString()} cr</span>
          <span className="hud-value text-xs text-muted-foreground">
            {clock} · {game.settings.weather}
          </span>
        </div>
        <div className="pointer-events-auto flex flex-wrap gap-1">
          <button className="hud-chip" data-on="true" onClick={actions.garage}>
            WORKSHOP (M)
          </button>
          <button className="hud-chip" onClick={actions.cam}>
            CAM: {cam.toUpperCase()} (C)
          </button>
          <button
            className="hud-chip"
            data-on={game.settings.damage}
            onClick={() => updateSettings({ damage: !game.settings.damage })}
          >
            {game.settings.damage ? "SIMULATION" : "CASUAL"}
          </button>
          <button className="hud-chip" onClick={actions.reset}>
            RECOVER (R)
          </button>
          <button className="hud-chip" onClick={actions.home}>
            TO WORKSHOP
          </button>
        </div>
      </div>
      {warns.length > 0 && (
        <div className="pointer-events-none absolute left-2 top-14 flex max-w-[60vw] flex-wrap gap-1">
          {warns.map((w) => (
            <span key={w} className="hud-chip border-destructive bg-card text-destructive">
              {w}
            </span>
          ))}
        </div>
      )}
      {t && (
        <div
          className={`hud-panel absolute bottom-2 right-2 w-[min(23rem,calc(100vw-1rem))] p-3 ${cam === "cockpit" ? "ring-1 ring-primary" : ""} max-sm:bottom-auto max-sm:top-24`}
        >
          <Cluster t={t} onRange={actions.range} />
          <button className="mt-2 hud-label w-full text-left" onClick={() => setOpen(!open)}>
            {open ? "▾" : "▸"} Engine · drivetrain · wheels
          </button>
          {open && (
            <>
              <div className="mt-1 grid grid-cols-3 gap-x-3 gap-y-1">
                <Gauge label="Power" value={t.hp.toFixed(0)} unit="hp" />
                <Gauge label="Torque" value={t.torqueNm.toFixed(0)} unit="Nm" />
                <Gauge label="Boost" value={t.boostBar.toFixed(2)} unit="bar" />
                <Gauge
                  label="Coolant"
                  value={t.coolant.toFixed(0)}
                  unit="°C"
                  pct={(t.coolant - 40) / 0.9}
                  warn={t.coolant > 110}
                />
                <Gauge
                  label="Oil"
                  value={t.oil.toFixed(0)}
                  unit="°C"
                  pct={(t.oil - 40) / 1.0}
                  warn={t.oil > 125}
                />
                <Gauge
                  label="Trans"
                  value={t.transTemp.toFixed(0)}
                  unit="°C"
                  pct={(t.transTemp - 40) / 1.0}
                  warn={t.transTemp > 120}
                />
                <Gauge
                  label="Fuel"
                  value={t.fuelL.toFixed(0)}
                  unit="L"
                  pct={t.fuelPct}
                  warn={t.fuelPct < 10}
                />
                <Gauge label="Intake air" value={t.iat.toFixed(0)} unit="°C" />
                <Gauge label="CoG" value={t.cgHeight.toFixed(2)} unit="m" />
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                <button
                  className="hud-chip"
                  data-on={t.frontLock || t.diffs.front === "spool" || t.diffs.front === "auto"}
                  onClick={() => actions.lock("front")}
                >
                  F: {DIFF_NAME[t.diffs.front]}
                  {t.diffs.front === "elocker" ? (t.frontLock ? " ON" : " OFF") : ""}
                </button>
                <button
                  className="hud-chip"
                  data-on={t.rearLock || t.diffs.rear === "spool" || t.diffs.rear === "auto"}
                  onClick={() => actions.lock("rear")}
                >
                  R: {DIFF_NAME[t.diffs.rear]}
                  {t.diffs.rear === "elocker" ? (t.rearLock ? " ON" : " OFF") : ""}
                </button>
                {t.fullTime && (
                  <button
                    className="hud-chip"
                    data-on={t.centerLock}
                    onClick={() => actions.lock("center")}
                  >
                    CTR {t.centerLock ? "LOCK" : "OPEN"}
                  </button>
                )}
                <span className="hud-chip">LIFT {(t.lift / 0.0254).toFixed(1)}"</span>
                {t.spares > 0 && <span className="hud-chip">SPARE ×{t.spares}</span>}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                {t.wheels.map((w, i) => (
                  <div key={i} className="rounded-sm border border-border px-2 py-1">
                    <div className="flex justify-between">
                      <span className="hud-label">{["FL", "FR", "RL", "RR"][i]}</span>
                      <span className="hud-value text-[0.6rem] text-muted-foreground">
                        {SURFACES[w.surface].name}
                      </span>
                    </div>
                    <div className="flex justify-between hud-value text-[0.65rem]">
                      <span className={Math.abs(w.slip) > 0.25 ? "text-accent" : ""}>
                        slip {w.contact ? `${(w.slip * 100).toFixed(0)}%` : "air"}
                      </span>
                      <span className={w.flat ? "text-destructive" : ""}>
                        {w.flat ? "FLAT" : `${w.psi.toFixed(0)} psi`}
                      </span>
                    </div>
                    <div className="mt-0.5 h-1 w-full rounded-sm bg-muted">
                      <div
                        className={`h-full rounded-sm ${w.suspDamage > 0.2 ? "bg-destructive" : "bg-accent"}`}
                        style={{ width: `${Math.min(100, w.comp * 100)}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
      <div className="pointer-events-none absolute bottom-2 left-2 hidden max-w-sm hud-value text-[0.65rem] leading-4 text-muted-foreground lg:block hud-panel p-2">
        W/S throttle·brake (hold S at stop = reverse) · A/D steer · Space handbrake · Q/E shift
        (manual)
        <br />
        1/2/3 2H·4H·4L · F/L/K lockers · G winch, H reel · B boards · T spare · [ ] air ride · C
        camera · P perf · drag to look · M workshop
      </div>
    </>
  );
}

function HoldBtn({
  label,
  onDown,
  onUp,
  className,
}: {
  label: string;
  onDown: () => void;
  onUp: () => void;
  className?: string;
}) {
  return (
    <button
      className={`hud-panel select-none touch-none font-semibold text-foreground active:bg-primary active:text-primary-foreground ${className}`}
      onPointerDown={(e) => {
        e.stopPropagation();
        (e.target as HTMLElement).setPointerCapture(e.pointerId);
        onDown();
      }}
      onPointerUp={(e) => {
        e.stopPropagation();
        onUp();
      }}
      onPointerCancel={onUp}
    >
      {label}
    </button>
  );
}

export function TouchControls({
  touch,
  actions,
}: {
  touch: React.MutableRefObject<TouchState>;
  actions: Actions;
}) {
  const [show, setShow] = useState(false);
  const ref = useRef(touch);
  useEffect(() => {
    setShow(window.matchMedia("(pointer: coarse)").matches);
  }, []);
  if (!show) return null;
  const t = ref.current.current;
  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-end justify-between p-3">
      <div className="pointer-events-auto flex gap-2">
        <HoldBtn
          label="◀"
          className="h-20 w-20 text-2xl"
          onDown={() => (t.steer = 1)}
          onUp={() => (t.steer = 0)}
        />
        <HoldBtn
          label="▶"
          className="h-20 w-20 text-2xl"
          onDown={() => (t.steer = -1)}
          onUp={() => (t.steer = 0)}
        />
      </div>
      <div className="pointer-events-auto flex flex-col items-center gap-2">
        <div className="flex gap-1">
          <button className="hud-chip bg-card" onClick={() => actions.winch()}>
            WINCH
          </button>
          <HoldBtn
            label="REEL"
            className="hud-chip"
            onDown={() => (t.reel = true)}
            onUp={() => (t.reel = false)}
          />
          <HoldBtn
            label="HB"
            className="hud-chip"
            onDown={() => (t.handbrake = true)}
            onUp={() => (t.handbrake = false)}
          />
        </div>
      </div>
      <div className="pointer-events-auto flex gap-2">
        <HoldBtn
          label="BRAKE"
          className="h-20 w-20 text-xs"
          onDown={() => (t.brake = 1)}
          onUp={() => (t.brake = 0)}
        />
        <HoldBtn
          label="GAS"
          className="h-24 w-20 text-xs"
          onDown={() => (t.throttle = 1)}
          onUp={() => (t.throttle = 0)}
        />
      </div>
    </div>
  );
}
