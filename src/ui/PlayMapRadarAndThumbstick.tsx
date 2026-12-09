/**
 * Diegetic 2D Zone Blueprint Radar & Mobile Virtual Thumbstick (`S-30` / `ui-patterns.md`).
 */
import { useEffect, useRef, useState } from "react";
import { playStudioController } from "../play/playStudioController.ts";
import type { PlayHudSnapshot, Studio404FloorLevel } from "../play/playStudioTypes.ts";
import type { MapLocationSpec } from "../stage/mapLocations.ts";
import { FARM_16_ZONES, resolveFarmZoneAt } from "../stage/worlds/winterFarmWalkField.ts";

export function PlayZoneRadarSvg({
  loc,
  hud,
}: {
  readonly loc: MapLocationSpec;
  readonly hud: PlayHudSnapshot;
}) {
  const b = loc.walkBounds;
  const w = Math.max(4, b.maxX - b.minX);
  const h = Math.max(4, b.maxZ - b.minZ);
  const pad = 1.2;
  const vbMinX = b.minX - pad;
  const vbMinZ = b.minZ - pad;
  const vbW = w + pad * 2;
  const vbH = h + pad * 2;

  return (
    <svg
      data-testid="map-radar-svg"
      viewBox={`${vbMinX} ${vbMinZ} ${vbW} ${vbH}`}
      className="mb-2.5 h-40 w-full rounded-lg border border-[#2F2A24] bg-[#0F0D0B]"
    >
      {/* Walkable floor envelope */}
      <rect
        x={b.minX}
        y={b.minZ}
        width={w}
        height={h}
        rx={0.25}
        fill="#191613"
        stroke="#463E33"
        strokeWidth={0.08}
      />

      {/* 15-Space Z-01 Studio 404 CAD Footprints (only when viewing Z-01 Main Stage) */}
      {hud.showId === "studio-404" &&
        hud.locationId === "theater" &&
        hud.fullMapSpaces.map((sp) => {
          const isActive = sp.id === hud.activeSpaceId;
          const sx = sp.centerM[0] - sp.sizeM[0] * 0.5;
          const sz = sp.centerM[2] - sp.sizeM[2] * 0.5;
          return (
            <rect
              key={sp.id}
              x={sx}
              y={sz}
              width={sp.sizeM[0]}
              height={sp.sizeM[2]}
              rx={0.12}
              fill={isActive ? "rgba(98, 247, 255, 0.16)" : "rgba(217, 167, 92, 0.06)"}
              stroke={isActive ? "#62F7FF" : sp.kind === "action" ? "#7EF0B1" : "#6E5D49"}
              strokeWidth={isActive ? 0.14 : 0.06}
              className="cursor-pointer"
              onClick={() =>
                playStudioController.dispatch({
                  type: "jumpToMapSpace",
                  x: sp.spawnM[0],
                  y: sp.spawnM[1],
                  z: sp.spawnM[2],
                })
              }
            />
          );
        })}

      {/* 16-Zone Canonical Old MacDonald Farm Footprints (when in winter-farm) */}
      {hud.locationId === "winter-farm" &&
        FARM_16_ZONES.map((z) => {
          const activeFarm = resolveFarmZoneAt(hud.leaderX, hud.leaderZ);
          const isActive = z.id === activeFarm.id;
          return (
            <g
              key={z.id}
              className="cursor-pointer"
              onClick={() =>
                playStudioController.dispatch({
                  type: "jumpToMapSpace",
                  x: z.spawnM[0],
                  y: z.spawnM[1],
                  z: z.spawnM[2],
                })
              }
            >
              <circle
                cx={z.centerM[0]}
                cy={z.centerM[2]}
                r={Math.max(1.1, z.radiusM * 0.52)}
                fill={isActive ? "rgba(126, 240, 177, 0.22)" : "rgba(155, 193, 228, 0.10)"}
                stroke={isActive ? "#7EF0B1" : "#9BC1E4"}
                strokeWidth={isActive ? 0.24 : 0.12}
              />
              <text
                x={z.centerM[0]}
                y={z.centerM[2] + 0.35}
                textAnchor="middle"
                fontSize={1.0}
                fontWeight="bold"
                fill={isActive ? "#7EF0B1" : "#E6DDD0"}
              >
                {String(z.zoneNumber).padStart(2, "0")}
              </text>
            </g>
          );
        })}

      {/* Obstacles */}
      {loc.obstacles.map((obs) =>
        obs.kind === "circle" ? (
          <circle
            key={obs.id}
            cx={obs.x}
            cy={obs.z}
            r={obs.radius}
            fill="#2B241D"
            stroke="#6E5D49"
            strokeWidth={0.06}
          />
        ) : (
          <rect
            key={obs.id}
            x={obs.minX}
            y={obs.minZ}
            width={obs.maxX - obs.minX}
            height={obs.maxZ - obs.minZ}
            fill="#2B241D"
            stroke="#6E5D49"
            strokeWidth={0.06}
          />
        ),
      )}

      {/* Bookmarked / active performance stages */}
      {hud.savedStagesForLocation.map((stg) => {
        const isAct = hud.activeStage?.id === stg.id;
        return (
          <circle
            key={stg.id}
            cx={stg.centerX}
            cy={stg.centerZ}
            r={stg.radius}
            fill={isAct ? "rgba(107, 255, 156, 0.14)" : "rgba(217, 167, 92, 0.1)"}
            stroke={isAct ? "#6BFF9C" : "#D9A75C"}
            strokeWidth={0.09}
            strokeDasharray={isAct ? undefined : "0.25 0.18"}
          />
        );
      })}

      {/* Clickable wing landmarks / corridor portals */}
      {loc.portals.map((p) => {
        const stayOnMap404 = loc.id === "s404-habitat-map";
        return (
          <g
            key={p.id}
            data-testid={`radar-portal-${p.id}`}
            className="cursor-pointer"
            onClick={() => {
              if (stayOnMap404) {
                playStudioController.dispatch({ type: "setWaypoint", x: p.x, z: p.z });
                playStudioController.dispatch({ type: "toggleMapOverview" });
              } else {
                playStudioController.dispatch({
                  type: "travelToLocation",
                  locationId: p.targetWorldId,
                  spawn: p.targetSpawn,
                });
              }
            }}
          >
            <title>{p.label}</title>
            <circle
              cx={p.x}
              cy={p.z}
              r={0.36}
              fill="#112932"
              stroke={p.colorHex}
              strokeWidth={0.09}
            />
          </g>
        );
      })}

      {/* Live NPC Actors */}
      {hud.actorPositions.map((a) => (
        <circle
          key={a.castId}
          cx={a.x}
          cy={a.z}
          r={0.22}
          fill={a.state === "HoldMark" || a.state === "PerformScene" ? "#6BFF9C" : "#FFE099"}
        />
      ))}

      {/* Active Leader directional marker */}
      <g transform={`translate(${hud.leaderX}, ${hud.leaderZ}) rotate(${(-hud.leaderYaw * 180) / Math.PI})`}>
        <polygon points="0,0.42 -0.28,-0.28 0,-0.14 0.28,-0.28" fill="#62F7FF" />
      </g>
    </svg>
  );
}

export function Studio404MasterSpacesPanel({ hud }: { readonly hud: PlayHudSnapshot }) {
  if (hud.showId !== "studio-404" || hud.fullMapSpaces.length === 0) return null;
  const levels: readonly { readonly id: Studio404FloorLevel; readonly label: string }[] = [
    { id: "1F", label: "1F Main Stage & Lobby" },
    { id: "2F", label: "2F Catwalk & Club 404" },
    { id: "B1", label: "B1 Cable Subway & Pit" },
  ];

  return (
    <div data-testid="studio404-15-spaces-panel" className="mb-2.5 space-y-2">
      {levels.map((lvl) => {
        const spaces = hud.fullMapSpaces.filter((s) => s.level === lvl.id);
        if (spaces.length === 0) return null;
        return (
          <div key={lvl.id} data-testid={`map-floor-${lvl.id}`}>
            <div className="mb-1 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">
              {lvl.label}
            </div>
            <div className="grid grid-cols-2 gap-1">
              {spaces.map((sp) => {
                const active = sp.id === hud.activeSpaceId;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    data-testid={`map-space-jump-${sp.id}`}
                    onClick={() =>
                      playStudioController.dispatch({
                        type: "jumpToMapSpace",
                        x: sp.spawnM[0],
                        y: sp.spawnM[1],
                        z: sp.spawnM[2],
                      })
                    }
                    className={`flex items-center justify-between gap-1 rounded border px-2 py-1 text-left text-[10px] transition-colors cursor-pointer ${
                      active
                        ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                        : "border-[#2B2722] bg-[#1A1714] text-[#F4EFE6] hover:border-[#D9A75C]"
                    }`}
                  >
                    <span className="truncate">
                      <span className="mr-1 font-bold text-[#D9A75C]">{sp.id}</span>
                      {sp.name}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function Farm16ZonesPanel({ hud }: { readonly hud: PlayHudSnapshot }) {
  if (hud.locationId !== "winter-farm") return null;
  const activeZone = resolveFarmZoneAt(hud.leaderX, hud.leaderZ);
  return (
    <div data-testid="farm-16-zones-panel" className="mb-2.5">
      <div className="mb-1 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">
        16 Canonical Valley Zones
      </div>
      <div className="grid grid-cols-2 gap-1">
        {FARM_16_ZONES.map((z) => {
          const active = z.id === activeZone.id;
          return (
            <button
              key={z.id}
              type="button"
              data-testid={`map-farm-zone-${z.id}`}
              onClick={() =>
                playStudioController.dispatch({
                  type: "jumpToMapSpace",
                  x: z.spawnM[0],
                  y: z.spawnM[1],
                  z: z.spawnM[2],
                })
              }
              className={`flex items-center justify-between gap-1 rounded border px-2 py-1 text-left text-[10px] transition-colors cursor-pointer ${
                active
                  ? "border-[#7EF0B1] bg-[#133020] text-[#7EF0B1]"
                  : "border-[#2B2722] bg-[#1A1714] text-[#F4EFE6] hover:border-[#D9A75C]"
              }`}
            >
              <span className="truncate">
                <span className="mr-1 font-bold text-[#D9A75C]">
                  {String(z.zoneNumber).padStart(2, "0")}
                </span>
                {z.name}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function MobileVirtualThumbstick() {
  const padRef = useRef<HTMLDivElement | null>(null);
  const [knob, setKnob] = useState<{ x: number; y: number; active: boolean }>({
    x: 0,
    y: 0,
    active: false,
  });

  useEffect(() => {
    const release = () => {
      setKnob({ x: 0, y: 0, active: false });
      playStudioController.dispatch({ type: "setMoveInput", forward: 0, right: 0, sprint: false });
    };
    const onVis = () => {
      if (document.hidden) release();
    };
    window.addEventListener("blur", release);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      window.removeEventListener("blur", release);
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  const updateStick = (clientX: number, clientY: number) => {
    const el = padRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width * 0.5;
    const cy = rect.top + rect.height * 0.5;
    const maxR = Math.max(20, rect.width * 0.38);
    let dx = clientX - cx;
    let dy = clientY - cy;
    const dist = Math.hypot(dx, dy);
    if (dist > maxR) {
      dx = (dx / dist) * maxR;
      dy = (dy / dist) * maxR;
    }
    const normX = dx / maxR;
    const normY = dy / maxR;
    setKnob({ x: dx, y: dy, active: true });
    playStudioController.dispatch({
      type: "setMoveInput",
      forward: Math.abs(normY) < 0.14 ? 0 : -normY,
      right: Math.abs(normX) < 0.14 ? 0 : normX,
      sprint: dist / maxR > 0.85,
    });
  };

  const resetStick = () => {
    setKnob({ x: 0, y: 0, active: false });
    playStudioController.dispatch({ type: "setMoveInput", forward: 0, right: 0, sprint: false });
  };

  return (
    <div
      ref={padRef}
      data-testid="mobile-virtual-thumbstick"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        updateStick(e.clientX, e.clientY);
      }}
      onPointerMove={(e) => {
        if (!knob.active) return;
        updateStick(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        resetStick();
      }}
      onPointerCancel={resetStick}
      onLostPointerCapture={resetStick}
      className="pointer-events-auto absolute bottom-28 left-2.5 z-30 flex size-20 touch-none items-center justify-center rounded-full border border-[#3B362E] bg-[#141210]/82 shadow-lg backdrop-blur-sm md:hidden"
      aria-label="Move Director"
    >
      <div
        className={`size-9 rounded-full border transition-transform duration-75 ${
          knob.active
            ? "border-[#6BFF9C] bg-[#173826]"
            : "border-[#D9A75C]/70 bg-[#261E14]"
        }`}
        style={{ transform: `translate(${knob.x.toFixed(1)}px, ${knob.y.toFixed(1)}px)` }}
      />
    </div>
  );
}
