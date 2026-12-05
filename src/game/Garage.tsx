// Garage & Workshop: 7 vehicles, 3D part inspection, before/after comparison, dyno curve, tuning, saved builds, settings.
import { useEffect, useMemo, useState } from "react";
import { buildStats, type Stats } from "@/sim/analysis";
import { checkPart, deriveSpec, getPart, type Build } from "@/sim/build";
import { steadyCurve } from "@/sim/engine";
import { ALL_SLOTS, CATEGORIES, PARTS, SLOT_LABEL, type Part, type Slot } from "@/sim/parts";
import { VEHICLES, vehicleById } from "@/sim/vehicles";
import type { VehicleSim } from "@/sim/vehicle";
import {
  buyVehicle,
  currentBuild,
  deleteBuild,
  installPart,
  loadBuild,
  renameBuild,
  resetProgress,
  revertToStock,
  saveBuildAs,
  selectVehicle,
  spend,
  updateSettings,
  useGame,
} from "./store";
import { InspectCanvas, type InspectView } from "./InspectCanvas";
import { TuningPanel } from "./TuningPanel";
import { PRESET_ORDER, QUALITY_PRESETS, detectGraphicsPreset } from "./quality";
import { Button } from "@/components/ui/button";

type Tab = "parts" | "tuning" | "vehicles" | "builds" | "settings";

function DynoChart({ current, compare }: { current: Build; compare?: Build | null }) {
  const c1 = useMemo(() => steadyCurve(deriveSpec(current).engine), [current]);
  const c2 = useMemo(() => (compare ? steadyCurve(deriveSpec(compare).engine) : null), [compare]);
  const all = c2 ? [...c1, ...c2] : c1;
  const maxRpm = Math.max(...all.map((p) => p.rpm), 4000);
  const minRpm = Math.min(...all.map((p) => p.rpm), 650);
  const maxVal = Math.max(...all.map((p) => Math.max(p.torque, p.powerW / 745.7)), 250) * 1.1;
  const W = 320,
    H = 92;
  const x = (rpm: number) => ((rpm - minRpm) / (maxRpm - minRpm || 1)) * (W - 12) + 6;
  const y = (v: number) => H - 14 - (v / maxVal) * (H - 22);
  const line = (pts: typeof c1, fn: (p: (typeof c1)[number]) => number) =>
    pts
      .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.rpm).toFixed(1)},${y(fn(p)).toFixed(1)}`)
      .join(" ");
  const lean = c1.some((p) => p.lean);

  return (
    <div className="rounded-sm border border-border bg-card/80 p-2">
      <div className="flex items-center justify-between">
        <span className="hud-label">Dyno curve · {deriveSpec(current).engine.def.name}</span>
        <div className="flex gap-2 hud-value text-[0.65rem]">
          <span className="text-primary">■ HP</span>
          <span className="text-accent">■ Nm</span>
          {lean && <span className="text-destructive">FUEL-LIMITED</span>}
        </div>
      </div>
      <svg viewBox={`0 0 ${W} ${H}`} className="mt-1 h-24 w-full">
        <line
          x1={6}
          y1={H - 14}
          x2={W - 6}
          y2={H - 14}
          stroke="currentColor"
          className="text-border"
          strokeWidth="1"
        />
        {c2 && (
          <>
            <path
              d={line(c2, (p) => p.powerW / 745.7)}
              fill="none"
              stroke="currentColor"
              className="text-primary/40"
              strokeDasharray="3 3"
              strokeWidth="1.5"
            />
            <path
              d={line(c2, (p) => p.torque)}
              fill="none"
              stroke="currentColor"
              className="text-accent/40"
              strokeDasharray="3 3"
              strokeWidth="1.5"
            />
          </>
        )}
        <path
          d={line(c1, (p) => p.powerW / 745.7)}
          fill="none"
          stroke="currentColor"
          className="text-primary"
          strokeWidth="2"
        />
        <path
          d={line(c1, (p) => p.torque)}
          fill="none"
          stroke="currentColor"
          className="text-accent"
          strokeWidth="2"
        />
        <text x={6} y={H - 2} className="fill-muted-foreground text-[9px]">
          {minRpm} rpm
        </text>
        <text x={W - 52} y={H - 2} className="fill-muted-foreground text-[9px]">
          {maxRpm} rpm
        </text>
      </svg>
    </div>
  );
}

function Delta({
  a,
  b,
  unit,
  invert,
  digits = 0,
}: {
  a: number;
  b?: number;
  unit: string;
  invert?: boolean;
  digits?: number;
}) {
  const fmt = (v: number) => (Number.isFinite(v) ? v.toFixed(digits) : "—");
  const diff = b !== undefined && Number.isFinite(a) && Number.isFinite(b) ? b - a : 0;
  const good = invert ? diff < -0.005 : diff > 0.005;
  const bad = invert ? diff > 0.005 : diff < -0.005;
  return (
    <span className="hud-value text-xs">
      {fmt(a)} {unit}
      {b !== undefined && Math.abs(diff) >= (digits === 0 ? 0.5 : 0.01) && (
        <span
          className={`ml-1 ${good ? "text-primary" : bad ? "text-destructive" : "text-muted-foreground"}`}
        >
          → {fmt(b)} ({diff > 0 ? "+" : ""}
          {diff.toFixed(digits)})
        </span>
      )}
    </span>
  );
}

function StatsBar({ cur, next }: { cur: Stats; next?: Stats | null }) {
  const rows: {
    label: string;
    a: number;
    b?: number;
    unit: string;
    invert?: boolean;
    digits?: number;
  }[] = [
    { label: "Power", a: cur.peakHp, ...(next ? { b: next.peakHp } : {}), unit: "hp" },
    { label: "Torque", a: cur.peakNm, ...(next ? { b: next.peakNm } : {}), unit: "Nm" },
    { label: "Mass", a: cur.massKg, ...(next ? { b: next.massKg } : {}), unit: "kg", invert: true },
    {
      label: "0–100",
      a: cur.zeroTo100,
      ...(next ? { b: next.zeroTo100 } : {}),
      unit: "s",
      invert: true,
      digits: 1,
    },
    { label: "Top", a: cur.topSpeed, ...(next ? { b: next.topSpeed } : {}), unit: "km/h" },
    {
      label: "Clearance",
      a: cur.clearance * 100,
      ...(next ? { b: next.clearance * 100 } : {}),
      unit: "cm",
      digits: 1,
    },
    {
      label: "CoG H",
      a: cur.cogHeight,
      ...(next ? { b: next.cogHeight } : {}),
      unit: "m",
      invert: true,
      digits: 2,
    },
    {
      label: "Crawl",
      a: cur.crawlRatio,
      ...(next ? { b: next.crawlRatio } : {}),
      unit: ":1",
      digits: 1,
    },
  ];
  return (
    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
      {rows.map((r) => (
        <div key={r.label} className="rounded-sm border border-border bg-card/80 px-2 py-1">
          <div className="hud-label">{r.label}</div>
          <Delta
            a={r.a}
            {...(r.b !== undefined ? { b: r.b } : {})}
            unit={r.unit}
            {...(r.invert ? { invert: true } : {})}
            {...(r.digits !== undefined ? { digits: r.digits } : {})}
          />
        </div>
      ))}
    </div>
  );
}

export function Garage({
  onClose,
  sim,
  onEvent,
}: {
  onClose: () => void;
  sim: VehicleSim;
  onEvent: (m: string) => void;
}) {
  const game = useGame();
  const build = currentBuild(game);
  const spec = useMemo(() => deriveSpec(build), [build]);
  const curStats = useMemo(() => buildStats(build), [build]);

  const [tab, setTab] = useState<Tab>("parts");
  const [catId, setCatId] = useState(CATEGORIES[0]!.id);
  const [slot, setSlot] = useState<Slot>("suspension");
  const [previewPart, setPreviewPart] = useState<Part | null>(null);
  const [view, setView] = useState<InspectView>("exterior");
  const [hoodOpen, setHoodOpen] = useState(false);
  const [onLift, setOnLift] = useState(false);
  const [installAnim, setInstallAnim] = useState<{ slot: Slot; t0: number } | null>(null);
  const [buildName, setBuildName] = useState("");
  const [compareId, setCompareId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editText, setEditText] = useState("");

  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      if (e.code === "Escape") onClose();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [onClose]);

  const previewBuild = useMemo<Build | null>(() => {
    if (!previewPart) return null;
    if (getPart(build, previewPart.slot).id === previewPart.id) return null;
    if (checkPart(build, previewPart)) return null;
    const parts = { ...build.parts, [previewPart.slot]: previewPart.id };
    if (previewPart.id.endsWith(":stock")) delete parts[previewPart.slot];
    return { ...build, parts };
  }, [build, previewPart]);

  const compareBuild = useMemo(() => {
    if (tab === "builds" && compareId)
      return game.builds.find((b) => b.id === compareId)?.build ?? null;
    return previewBuild;
  }, [tab, compareId, game.builds, previewBuild]);

  const compareStats = useMemo(
    () => (compareBuild ? buildStats(compareBuild) : null),
    [compareBuild],
  );
  const displaySpec = useMemo(
    () => (previewBuild ? deriveSpec(previewBuild) : spec),
    [previewBuild, spec],
  );

  const pickSlot = (s: Slot) => {
    setSlot(s);
    setPreviewPart(null);
    setTab("parts");
    const cat = CATEGORIES.find((c) => c.slots.includes(s));
    if (cat) setCatId(cat.id);
    if (cat?.id === "engine" || s === "ecu") {
      setHoodOpen(true);
      setView("engine");
    } else if (
      [
        "suspension",
        "frontDiff",
        "rearDiff",
        "driveshaft",
        "axles",
        "transmission",
        "transferCase",
        "skidPlates",
        "exhaust",
      ].includes(s)
    ) {
      setOnLift(true);
      setView("underside");
    } else if (s === "tyre" || s === "wheel" || s === "brakeDiscs") {
      setView("frontWheel");
    }
  };

  const doInstall = (p: Part) => {
    const res = installPart(p.slot, p.id);
    if (!res.ok) {
      onEvent(res.msg);
      return;
    }
    setPreviewPart(null);
    setInstallAnim({ slot: p.slot, t0: performance.now() });
    onEvent(res.msg ?? `Installed ${p.name}`);
  };

  const repairCost = Math.round(
    sim.engine.damage * 1500 +
      sim.engine.coolingDamage * 600 +
      (sim.shaftDamage[0]! + sim.shaftDamage[1]!) * 450 +
      sim.wheels.reduce(
        (a, w) => a + (w.flat ? 180 : 0) + w.suspDamage * 400 + w.axleDamage * 500,
        0,
      ),
  );
  const refuelCost = Math.round((1 - sim.engine.fuel) * spec.def.fuelTank * 1.8);

  const cat = CATEGORIES.find((c) => c.id === catId) ?? CATEGORIES[0]!;
  const curSlotPart = getPart(build, slot);

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-background text-foreground">
      {/* Header */}
      <header className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-card px-4 py-2">
        <div className="flex items-center gap-3">
          <span className="text-lg font-bold tracking-wider uppercase text-primary">
            4×4 Workshop
          </span>
          <span className="text-sm font-semibold">{spec.def.name}</span>
          <span className="hud-value text-xs text-muted-foreground">({spec.def.category})</span>
          <span className="hud-value rounded-sm border border-primary/40 bg-primary/10 px-2 py-0.5 text-xs text-primary">
            {game.credits.toLocaleString()} cr
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(repairCost > 0 || refuelCost > 5) && (
            <button
              className="hud-chip bg-secondary text-foreground"
              onClick={() => {
                const total = repairCost + refuelCost;
                if (!spend(total)) {
                  onEvent(`Need ${total} cr to service`);
                  return;
                }
                sim.repairAll();
                sim.engine.fuel = 1;
                sim.mud = 0;
                onEvent(`Repaired, refueled & washed (${total} cr)`);
              }}
            >
              SERVICE ({repairCost + refuelCost} cr)
            </button>
          )}
          <button
            className="hud-chip bg-secondary"
            onClick={() => {
              revertToStock();
              setPreviewPart(null);
              onEvent("Reverted to factory stock");
            }}
          >
            REVERT STOCK
          </button>
          <button className="hud-chip" data-on="true" onClick={onClose}>
            DRIVE (ESC)
          </button>
        </div>
      </header>

      {/* Main Split */}
      <div className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[1fr_27rem]">
        {/* Left: 3D Live Inspector + Dyno + Stats */}
        <div className="flex min-h-0 flex-col border-b border-border lg:border-b-0 lg:border-r">
          <div className="relative min-h-[260px] flex-1 bg-background">
            <InspectCanvas
              spec={displaySpec}
              view={view}
              hoodOpen={hoodOpen}
              onLift={onLift}
              highlight={slot}
              onSelect={pickSlot}
              installAnim={installAnim}
            />
            {/* Inspector controls */}
            <div className="absolute left-2 top-2 flex flex-wrap gap-1">
              {(["exterior", "engine", "underside", "frontWheel", "rearAxle"] as InspectView[]).map(
                (v) => (
                  <button
                    key={v}
                    className="hud-chip"
                    data-on={view === v}
                    onClick={() => {
                      setView(v);
                      if (v === "engine") setHoodOpen(true);
                      if (v === "underside") setOnLift(true);
                    }}
                  >
                    {v === "frontWheel"
                      ? "WHEEL"
                      : v === "rearAxle"
                        ? "REAR AXLE"
                        : v.toUpperCase()}
                  </button>
                ),
              )}
              <button
                className="hud-chip"
                data-on={hoodOpen}
                onClick={() => setHoodOpen(!hoodOpen)}
              >
                {hoodOpen ? "CLOSE HOOD" : "OPEN HOOD"}
              </button>
              <button className="hud-chip" data-on={onLift} onClick={() => setOnLift(!onLift)}>
                {onLift ? "LOWER LIFT" : "RAISE LIFT"}
              </button>
            </div>
            <div className="pointer-events-none absolute bottom-2 left-2 rounded-sm bg-card/80 px-2 py-1 hud-value text-[0.65rem] text-muted-foreground">
              Drag to orbit · scroll to zoom · click any part on the truck to inspect (
              {SLOT_LABEL[slot]})
            </div>
          </div>

          <div className="space-y-2 border-t border-border bg-card/50 p-3">
            <StatsBar cur={curStats} next={compareStats} />
            <DynoChart current={compareBuild ?? build} compare={compareBuild ? build : null} />
          </div>
        </div>

        {/* Right: Tabs & Controls */}
        <aside className="flex min-h-0 flex-col bg-background">
          <nav className="grid grid-cols-5 border-b border-border bg-card">
            {(
              [
                ["parts", "Parts"],
                ["tuning", "Tuning"],
                ["vehicles", "Vehicles"],
                ["builds", "Builds"],
                ["settings", "World"],
              ] as [Tab, string][]
            ).map(([id, label]) => (
              <button
                key={id}
                className={`py-2.5 text-xs font-semibold uppercase tracking-wider transition-colors ${
                  tab === id
                    ? "border-b-2 border-primary text-primary"
                    : "text-muted-foreground hover:text-foreground"
                }`}
                onClick={() => {
                  setTab(id);
                  setPreviewPart(null);
                }}
              >
                {label}
              </button>
            ))}
          </nav>

          <div className="min-h-0 flex-1 overflow-y-auto p-3">
            {/* PARTS TAB */}
            {tab === "parts" && (
              <div className="space-y-3">
                <div className="flex flex-wrap gap-1">
                  {CATEGORIES.map((c) => (
                    <button
                      key={c.id}
                      className="hud-chip"
                      data-on={catId === c.id}
                      onClick={() => {
                        setCatId(c.id);
                        const first = c.slots[0];
                        if (first) setSlot(first);
                        setPreviewPart(null);
                      }}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>

                {/* Slot selector within category */}
                <div className="flex flex-wrap gap-1 border-b border-border pb-2">
                  {cat.slots.map((s) => {
                    const fitted = getPart(build, s);
                    const modded = !fitted.id.endsWith(":stock");
                    return (
                      <button
                        key={s}
                        className={`rounded-sm border px-2 py-1 text-left text-xs ${
                          slot === s
                            ? "border-primary bg-primary/15 text-foreground"
                            : modded
                              ? "border-accent/50 bg-card text-foreground"
                              : "border-border bg-card/40 text-muted-foreground hover:text-foreground"
                        }`}
                        onClick={() => pickSlot(s)}
                      >
                        {SLOT_LABEL[s]}
                      </button>
                    );
                  })}
                </div>

                {/* Current component header */}
                <div className="rounded-sm border border-border bg-card/70 p-2.5">
                  <div className="hud-label">Installed · {SLOT_LABEL[slot]}</div>
                  <div className="mt-0.5 flex items-baseline justify-between">
                    <span className="text-sm font-semibold">{curSlotPart.name}</span>
                    <span className="hud-value text-xs text-muted-foreground">
                      {curSlotPart.mass >= 0 ? `+${curSlotPart.mass}` : curSlotPart.mass} kg
                    </span>
                  </div>
                  {curSlotPart.desc && (
                    <p className="mt-0.5 text-xs text-muted-foreground">{curSlotPart.desc}</p>
                  )}
                </div>

                {/* Available replacements */}
                <div className="space-y-2">
                  {PARTS[slot].map((p) => {
                    const installed = curSlotPart.id === p.id;
                    const reason = checkPart(build, p);
                    const isOwned = p.price === 0 || game.ownedParts.includes(p.id);
                    const cost = isOwned ? 0 : p.price;
                    const deltaKg = p.mass - curSlotPart.mass;
                    const isPrev = previewPart?.id === p.id;
                    return (
                      <div
                        key={p.id}
                        className={`rounded-sm border p-2.5 transition-colors ${
                          installed
                            ? "border-primary bg-primary/10"
                            : isPrev
                              ? "border-accent bg-card"
                              : "border-border bg-card/50 hover:border-muted-foreground/60"
                        }`}
                        onMouseEnter={() => setPreviewPart(installed ? null : p)}
                        onMouseLeave={() =>
                          setPreviewPart((cur) => (cur?.id === p.id ? null : cur))
                        }
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="text-sm font-semibold">{p.name}</div>
                            {p.desc && (
                              <div className="text-xs text-muted-foreground">{p.desc}</div>
                            )}
                          </div>
                          <div className="shrink-0 text-right">
                            <div className="hud-value text-xs text-primary">
                              {installed
                                ? "INSTALLED"
                                : isOwned
                                  ? "OWNED"
                                  : `${cost.toLocaleString()} cr`}
                            </div>
                            {deltaKg !== 0 && (
                              <div className="hud-value text-[0.65rem] text-muted-foreground">
                                {deltaKg > 0 ? `+${deltaKg}` : deltaKg} kg
                              </div>
                            )}
                          </div>
                        </div>
                        {reason && (
                          <div className="mt-1.5 text-xs text-destructive">
                            Incompatible: {reason}
                          </div>
                        )}
                        {!installed && (
                          <div className="mt-2 flex items-center justify-between gap-2">
                            <button
                              className="hud-chip"
                              data-on={isPrev}
                              onClick={() => setPreviewPart(isPrev ? null : p)}
                            >
                              {isPrev ? "PREVIEWING" : "COMPARE"}
                            </button>
                            <button
                              className="hud-chip disabled:opacity-40"
                              data-on={!reason}
                              disabled={!!reason || cost > game.credits}
                              onClick={() => doInstall(p)}
                            >
                              {p.id.endsWith(":stock")
                                ? "REVERT TO STOCK"
                                : cost > game.credits
                                  ? "INSUFFICIENT CR"
                                  : cost
                                    ? `BUY & INSTALL (${cost.toLocaleString()} cr)`
                                    : "INSTALL"}
                            </button>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TUNING TAB */}
            {tab === "tuning" && <TuningPanel build={build} spec={spec} />}

            {/* VEHICLES TAB */}
            {tab === "vehicles" && (
              <div className="space-y-2.5">
                {VEHICLES.map((v) => {
                  const isOwned = game.ownedVehicles.includes(v.id);
                  const active = game.active === v.id;
                  return (
                    <div
                      key={v.id}
                      className={`rounded-sm border p-3 ${active ? "border-primary bg-primary/10" : "border-border bg-card/60"}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="hud-label">{v.category}</div>
                          <div className="text-base font-bold">{v.name}</div>
                          <p className="mt-0.5 text-xs text-muted-foreground">{v.blurb}</p>
                        </div>
                        <div className="shrink-0 text-right hud-value text-xs">
                          {active ? (
                            <span className="text-primary">ACTIVE</span>
                          ) : isOwned ? (
                            "OWNED"
                          ) : (
                            `${v.price.toLocaleString()} cr`
                          )}
                        </div>
                      </div>
                      <div className="mt-2 grid grid-cols-3 gap-1 hud-value text-[0.68rem] text-muted-foreground">
                        <span>
                          {v.mass} kg ({Math.round(v.frontWeight * 100)}/
                          {Math.round((1 - v.frontWeight) * 100)})
                        </span>
                        <span>
                          WB {v.wheelbase} m · {v.tyre.diameterIn}"
                        </span>
                        <span>
                          {v.transmission} · {v.lowRange}:1 L
                        </span>
                      </div>
                      {!active && (
                        <div className="mt-2 flex justify-end">
                          <button
                            className="hud-chip"
                            data-on={isOwned || v.price <= game.credits}
                            disabled={!isOwned && v.price > game.credits}
                            onClick={() => {
                              const r = isOwned
                                ? (selectVehicle(v.id), { ok: true as const })
                                : buyVehicle(v.id);
                              if (!r.ok) onEvent(r.msg);
                              else onEvent(`Selected ${v.name}`);
                            }}
                          >
                            {isOwned
                              ? "SELECT VEHICLE"
                              : v.price > game.credits
                                ? "NEED MORE CR"
                                : `BUY (${v.price.toLocaleString()} cr)`}
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}

            {/* BUILDS TAB */}
            {tab === "builds" && (
              <div className="space-y-3">
                <div className="rounded-sm border border-border bg-card/70 p-3">
                  <div className="hud-label">Save current build ({spec.def.name})</div>
                  <div className="mt-1.5 flex gap-2">
                    <input
                      type="text"
                      value={buildName}
                      onChange={(e) => setBuildName(e.target.value)}
                      placeholder="e.g. Rock Crawler 37s"
                      className="flex-1 rounded-sm border border-input bg-background px-2 py-1 text-sm text-foreground"
                    />
                    <button
                      className="hud-chip"
                      data-on="true"
                      onClick={() => {
                        saveBuildAs(buildName.trim());
                        setBuildName("");
                        onEvent("Build saved");
                      }}
                    >
                      SAVE
                    </button>
                  </div>
                </div>

                {game.builds.length === 0 && (
                  <div className="rounded-sm border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                    No saved builds yet. Save your current setup above to switch or compare
                    configurations anytime.
                  </div>
                )}

                {game.builds.map((sb) => {
                  const comparing = compareId === sb.id;
                  const diffSlots = ALL_SLOTS.filter(
                    (s) => getPart(sb.build, s).id !== getPart(build, s).id,
                  );
                  return (
                    <div
                      key={sb.id}
                      className={`rounded-sm border p-3 ${comparing ? "border-accent bg-card" : "border-border bg-card/60"}`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        {editingId === sb.id ? (
                          <div className="flex flex-1 gap-1">
                            <input
                              type="text"
                              value={editText}
                              onChange={(e) => setEditText(e.target.value)}
                              className="flex-1 rounded-sm border border-input bg-background px-1.5 py-0.5 text-sm"
                            />
                            <button
                              className="hud-chip"
                              data-on="true"
                              onClick={() => {
                                if (editText.trim()) renameBuild(sb.id, editText.trim());
                                setEditingId(null);
                              }}
                            >
                              OK
                            </button>
                          </div>
                        ) : (
                          <div>
                            <div className="text-sm font-semibold">{sb.name}</div>
                            <div className="hud-value text-[0.65rem] text-muted-foreground">
                              {vehicleById(sb.build.vehicleId).name} · {diffSlots.length} part diffs
                              vs current
                            </div>
                          </div>
                        )}
                      </div>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <button
                          className="hud-chip"
                          data-on="true"
                          onClick={() => {
                            const r = loadBuild(sb.id);
                            onEvent(r.ok ? (r.msg ?? `Loaded ${sb.name}`) : r.msg);
                          }}
                        >
                          LOAD
                        </button>
                        <button
                          className="hud-chip"
                          data-on={comparing}
                          onClick={() => setCompareId(comparing ? null : sb.id)}
                        >
                          {comparing ? "STOP COMPARE" : "COMPARE"}
                        </button>
                        <button
                          className="hud-chip"
                          onClick={() => {
                            setEditingId(sb.id);
                            setEditText(sb.name);
                          }}
                        >
                          RENAME
                        </button>
                        <button
                          className="hud-chip text-destructive"
                          onClick={() => {
                            if (compareId === sb.id) setCompareId(null);
                            deleteBuild(sb.id);
                          }}
                        >
                          DELETE
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* WORLD & SETTINGS TAB */}
            {tab === "settings" && (
              <div className="space-y-4">
                <section className="space-y-2 rounded-sm border border-border bg-card/60 p-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">
                    Simulation Mode
                  </h3>
                  <div className="flex gap-2">
                    <button
                      className="hud-chip flex-1 py-1.5"
                      data-on={!game.settings.damage}
                      onClick={() => updateSettings({ damage: false })}
                    >
                      CASUAL (NO DAMAGE)
                    </button>
                    <button
                      className="hud-chip flex-1 py-1.5"
                      data-on={game.settings.damage}
                      onClick={() => updateSettings({ damage: true })}
                    >
                      SIMULATION (DAMAGE ON)
                    </button>
                  </div>
                  <div className="flex gap-2 pt-1">
                    <button
                      className="hud-chip flex-1 py-1.5"
                      data-on={game.settings.autoShift}
                      onClick={() => updateSettings({ autoShift: true })}
                    >
                      AUTO SHIFT ASSIST
                    </button>
                    <button
                      className="hud-chip flex-1 py-1.5"
                      data-on={!game.settings.autoShift}
                      onClick={() => updateSettings({ autoShift: false })}
                    >
                      MANUAL SHIFT (Q / E)
                    </button>
                  </div>
                </section>

                <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">
                    Environment
                  </h3>
                  <div>
                    <div className="flex justify-between">
                      <span className="hud-label">Time of day</span>
                      <span className="hud-value text-xs">
                        {String(Math.floor(game.settings.timeOfDay)).padStart(2, "0")}:00
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={23.5}
                      step={0.5}
                      value={game.settings.timeOfDay}
                      onChange={(e) => updateSettings({ timeOfDay: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full accent-primary"
                    />
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span className="hud-label">Day/night speed</span>
                      <span className="hud-value text-xs">{game.settings.timeSpeed}×</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={10}
                      step={0.5}
                      value={game.settings.timeSpeed}
                      onChange={(e) => updateSettings({ timeSpeed: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full accent-primary"
                    />
                  </div>
                  <div className="hud-label pt-1">Weather</div>
                  <div className="grid grid-cols-4 gap-1">
                    {(["clear", "overcast", "rain", "dust"] as const).map((w) => (
                      <button
                        key={w}
                        className="hud-chip py-1"
                        data-on={game.settings.weather === w}
                        onClick={() => updateSettings({ weather: w })}
                      >
                        {w.toUpperCase()}
                      </button>
                    ))}
                  </div>
                  <label className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={game.settings.autoWeather}
                      onChange={(e) => updateSettings({ autoWeather: e.target.checked })}
                    />
                    Dynamic weather changes
                  </label>
                </section>

                <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">
                      Graphics &amp; Performance
                    </h3>
                    <Button
                      variant="outline"
                      size="sm"
                      className="hud-chip py-0.5 text-[0.65rem]"
                      onClick={() => {
                        const detected = detectGraphicsPreset();
                        updateSettings({
                          graphicsPreset: detected,
                          resolutionScale: 1,
                          adaptiveResolution: true,
                        });
                        onEvent(`Auto-detected graphics: ${QUALITY_PRESETS[detected].label}`);
                      }}
                    >
                      AUTO-DETECT
                    </Button>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {PRESET_ORDER.map((p) => (
                      <Button
                        variant="outline"
                        size="sm"
                        key={p}
                        className="hud-chip py-1"
                        data-on={game.settings.graphicsPreset === p}
                        onClick={() => updateSettings({ graphicsPreset: p })}
                      >
                        {QUALITY_PRESETS[p].label.toUpperCase()}
                      </Button>
                    ))}
                  </div>
                  <div className="grid grid-cols-2 gap-x-3 gap-y-0.5 hud-value text-[0.65rem] text-muted-foreground">
                    <span>
                      Shadows:{" "}
                      {QUALITY_PRESETS[game.settings.graphicsPreset].shadows
                        ? `${QUALITY_PRESETS[game.settings.graphicsPreset].shadowMapSize}px`
                        : "Off"}
                    </span>
                    <span>
                      View dist: {QUALITY_PRESETS[game.settings.graphicsPreset].viewDistance}m
                    </span>
                    <span>
                      Vegetation: {QUALITY_PRESETS[game.settings.graphicsPreset].vegetationCount}
                    </span>
                    <span>
                      Particles: {QUALITY_PRESETS[game.settings.graphicsPreset].particleCount}
                    </span>
                  </div>
                  <div>
                    <div className="flex justify-between">
                      <span className="hud-label">Resolution scale</span>
                      <span className="hud-value text-xs">
                        {Math.round(game.settings.resolutionScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.5}
                      max={1.5}
                      step={0.05}
                      value={game.settings.resolutionScale}
                      onChange={(e) => updateSettings({ resolutionScale: Number(e.target.value) })}
                      className="mt-1 h-1.5 w-full accent-primary"
                    />
                  </div>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={game.settings.adaptiveResolution}
                      onChange={(e) => updateSettings({ adaptiveResolution: e.target.checked })}
                    />
                    Adaptive resolution (auto-scale on slow frames)
                  </label>
                  <label className="flex items-center gap-2 text-xs text-muted-foreground">
                    <input
                      type="checkbox"
                      checked={game.settings.showPerfOverlay}
                      onChange={(e) => updateSettings({ showPerfOverlay: e.target.checked })}
                    />
                    Show performance overlay (P)
                  </label>
                </section>

                <section className="space-y-2.5 rounded-sm border border-border bg-card/60 p-3">
                  <h3 className="text-sm font-semibold uppercase tracking-wider text-primary">
                    Camera
                  </h3>
                  {(
                    [
                      ["camDistance", "Camera distance", 0.6, 1.6, 0.05, "×"],
                      ["camHeight", "Camera height", 0.6, 1.6, 0.05, "×"],
                      ["fov", "Field of view", 45, 90, 1, "°"],
                      ["sensitivity", "Look sensitivity", 0.3, 2.5, 0.1, "×"],
                    ] as const
                  ).map(([k, label, min, max, step, unit]) => (
                    <div key={k}>
                      <div className="flex justify-between">
                        <span className="hud-label">{label}</span>
                        <span className="hud-value text-xs">
                          {game.settings[k].toFixed(step < 1 ? 2 : 0)} {unit}
                        </span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={game.settings[k]}
                        onChange={(e) => updateSettings({ [k]: Number(e.target.value) })}
                        className="mt-1 h-1.5 w-full accent-primary"
                      />
                    </div>
                  ))}
                </section>

                <button
                  className="hud-chip w-full py-1.5 text-destructive"
                  onClick={() => {
                    resetProgress();
                    onEvent("Progress reset");
                  }}
                >
                  RESET ALL SAVED PROGRESS
                </button>
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}
