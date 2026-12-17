/**
 * 1979 Studio 404 11-Zone T-Shaped Soundstage Blueprint Radar (`[M]` toggle · `moppet-choir-e9b.60`).
 * Strictly driven by `world.json` room entries (`ui.rooms`) and Studio 404 CAD zone topology (`Z-01`..`Z-11`).
 */
import { useEffect, useState } from "react";
import { Compass, X } from "lucide-react";

export interface RadarRoomItem {
  readonly id: string;
  readonly label: string;
  readonly zoneCode: string;
}

interface ZoneBlueprintLayout {
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly level: "L1" | "L2" | "B1";
  readonly cxM: number;
  readonly czM: number;
  readonly shortLabel: string;
}

// Canonical T-shaped 4-level CAD warehouse layout (`Studio-404-World-Bible.md` Z-01..Z-11).
const ZONE_BLUEPRINT: Readonly<Record<string, ZoneBlueprintLayout>> = {
  "Z-11": { x: 112, y: 12, w: 76, h: 32, level: "L1", cxM: 0, czM: -14.45, shortLabel: "Archive" },
  "Z-03": { x: 108, y: 52, w: 84, h: 28, level: "L1", cxM: 0, czM: -3.45, shortLabel: "CRT Riser" },
  "Z-01": { x: 104, y: 86, w: 92, h: 52, level: "L1", cxM: 0, czM: 0, shortLabel: "Stage" },
  "Z-09": { x: 16, y: 52, w: 74, h: 30, level: "L1", cxM: -8.8, czM: -3.65, shortLabel: "Exp. Room" },
  "Z-02": { x: 16, y: 88, w: 74, h: 36, level: "L1", cxM: -7.8, czM: 0.6, shortLabel: "Booth" },
  "Z-10": { x: 16, y: 130, w: 74, h: 28, level: "L2", cxM: -8.2, czM: 0.85, shortLabel: "Bridge L2" },
  "Z-04": { x: 210, y: 68, w: 74, h: 38, level: "L1", cxM: 8.3, czM: -1.2, shortLabel: "Bench" },
  "Z-07": { x: 210, y: 112, w: 74, h: 28, level: "L2", cxM: 8.0, czM: 0.85, shortLabel: "Club L2" },
  "Z-08": { x: 210, y: 146, w: 74, h: 28, level: "B1", cxM: 7.8, czM: -0.45, shortLabel: "Spark B1" },
  "Z-05": { x: 100, y: 148, w: 100, h: 48, level: "L1", cxM: 0, czM: 9.85, shortLabel: "Auditorium" },
  "Z-06": { x: 104, y: 204, w: 92, h: 34, level: "L1", cxM: 0, czM: 26.55, shortLabel: "Lobby" },
};

const LEVEL_COLORS: Record<"L1" | "L2" | "B1", { stroke: string; badge: string }> = {
  L1: { stroke: "#d97706", badge: "bg-amber-500/20 text-amber-200 border-amber-400/40" },
  L2: { stroke: "#38bdf8", badge: "bg-sky-500/20 text-sky-200 border-sky-400/40" },
  B1: { stroke: "#fb7185", badge: "bg-rose-500/20 text-rose-200 border-rose-400/40" },
};

function readHeroDiagnostics(): [number, number, number] | null {
  const diag = (window as unknown as {
    __THREE_GAME_DIAGNOSTICS__?: { state?: { heroPos?: [number, number, number] | null } };
  }).__THREE_GAME_DIAGNOSTICS__;
  return diag?.state?.heroPos ?? null;
}

export function StudioMapRadar({
  rooms,
  activeRoomId,
  activeZoneCode,
  heroName,
  onSelectRoom,
  onClose,
}: {
  rooms: readonly RadarRoomItem[];
  activeRoomId: string;
  activeZoneCode: string;
  heroName: string;
  onSelectRoom: (roomId: string) => void;
  onClose: () => void;
}) {
  const [heroPos, setHeroPos] = useState<[number, number, number] | null>(() => readHeroDiagnostics());

  useEffect(() => {
    setHeroPos(readHeroDiagnostics());
    const id = window.setInterval(() => setHeroPos(readHeroDiagnostics()), 250);
    return () => window.clearInterval(id);
  }, [activeRoomId]);

  const activeLayout = ZONE_BLUEPRINT[activeZoneCode];
  const [previewId, setPreviewId] = useState<string | null>(null);
  const preview = rooms.find(room => room.id === (previewId ?? activeRoomId));
  const previewUrl = (code: string) => "/worlds/studio-404/map/" + code + ".webp";

  return (
    <aside
      data-testid="studio-map-radar"
      style={{ bottom: "var(--dock-offset, 68px)" }}
      className="absolute left-3 z-30 flex max-h-[min(86vh,calc(100%-var(--dock-offset,68px)-56px))] w-[356px] max-w-[calc(100%-24px)] flex-col overflow-hidden rounded-lg border border-amber-300/30 bg-[#161a1b]/95 shadow-2xl backdrop-blur-md"
    >
      <div className="flex items-center justify-between border-b border-stone-800 px-3 py-2">
        <div className="flex min-w-0 items-center gap-2">
          <Compass className="h-4 w-4 shrink-0 text-amber-300" />
          <span className="truncate text-xs font-semibold uppercase tracking-wider text-amber-100">
            Studio 404 · Set map
          </span>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="rounded p-1 text-stone-400 hover:bg-stone-800 hover:text-stone-100"
          aria-label="Close studio map radar"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto p-2.5 text-xs" onMouseLeave={() => setPreviewId(null)}>
        {preview && ZONE_BLUEPRINT[preview.zoneCode] && (
          <button type="button" className="relative block w-full overflow-hidden rounded-md border border-amber-100/20 text-left"
            onClick={() => onSelectRoom(preview.id)} title={"Go to " + preview.label}>
            <img className="h-[clamp(84px,15vh,146px)] w-full object-cover" alt="" src={previewUrl(preview.zoneCode)} />
            <span className="absolute inset-x-0 bottom-0 flex items-baseline gap-2 bg-gradient-to-t from-black/95 to-transparent px-3 pt-6 pb-2">
              <span className="font-mono text-[11px] text-amber-300">{preview.zoneCode}</span>
              <span className="text-base font-semibold text-amber-50">{preview.label}</span>
            </span>
          </button>
        )}
        <div className="flex items-center justify-between gap-2 rounded border border-stone-800 bg-[#110f0d] px-2.5 py-1.5 text-[11px]">
          <span className="truncate font-semibold text-emerald-300">
            {heroName} @ {activeZoneCode}
          </span>
          <span className="shrink-0 font-mono text-[10px] text-stone-400">
            {heroPos ? `(${heroPos[0]}, ${heroPos[1]}, ${heroPos[2]})m` : "live"}
          </span>
        </div>

        {/* T-Shaped 4-Level Architectural Floorplan Schematic */}
        <div className="rounded border border-stone-700 bg-[#101516] p-1">
          <svg
            viewBox="0 0 300 248"
            className="h-auto w-full select-none"
            role="img"
            aria-label="Studio 404 11-Zone Schematic Map"
          >
            {/* Sightline / Portal Corridor Links */}
            <g stroke="#3f362d" strokeWidth="2" strokeDasharray="3 3">
              <line x1="150" y1="44" x2="150" y2="52" />
              <line x1="150" y1="80" x2="150" y2="86" />
              <line x1="90" y1="67" x2="108" y2="67" />
              <line x1="90" y1="106" x2="104" y2="106" />
              <line x1="196" y1="90" x2="210" y2="90" />
              <line x1="150" y1="138" x2="150" y2="148" />
              <line x1="150" y1="196" x2="150" y2="204" />
            </g>

            {rooms.map((room) => {
              const box = ZONE_BLUEPRINT[room.zoneCode];
              if (!box) return null;
              const isActive = room.id === activeRoomId;
              const palette = LEVEL_COLORS[box.level];
              return (
                <g
                  key={room.id}
                  onClick={() => onSelectRoom(room.id)}
                  className="cursor-pointer"
                  onMouseEnter={() => setPreviewId(room.id)}
                >
                  <title>{`${room.zoneCode} · ${room.label} (${box.level}) — click to warp`}</title>
                  <rect
                    x={box.x}
                    y={box.y}
                    width={box.w}
                    height={box.h}
                    rx={4}
                    fill={isActive ? "#164638" : "#272a29"}
                    stroke={isActive ? "#34d399" : palette.stroke}
                    strokeWidth={isActive ? 2.2 : 1.1}
                    strokeOpacity={isActive ? 1 : 0.65}
                  />
                  <text
                    x={box.x + box.w / 2}
                    y={box.y + box.h / 2 - 2}
                    textAnchor="middle"
                    fill={isActive ? "#a7f3d0" : "#f5e8d0"}
                    fontSize="9"
                    fontWeight="700"
                    fontFamily="ui-monospace, SFMono-Regular, monospace"
                  >
                    {room.zoneCode}
                  </text>
                  <text
                    x={box.x + box.w / 2}
                    y={box.y + box.h / 2 + 8}
                    textAnchor="middle"
                    fill={isActive ? "#fde68a" : "#e3d5c1"}
                    fontSize="8"
                  >
                    {box.shortLabel}
                  </text>
                </g>
              );
            })}

            {/* Live Hero Marker inside Active Zone */}
            {activeLayout && (
              <g pointerEvents="none">
                <circle
                  cx={activeLayout.x + 8}
                  cy={activeLayout.y + 8}
                  r={4.5}
                  fill="#34d399"
                  fillOpacity="0.28"
                />
                <circle
                  cx={activeLayout.x + 8}
                  cy={activeLayout.y + 8}
                  r={2.4}
                  fill="#34d399"
                />
              </g>
            )}
          </svg>

          <div className="mt-1 flex items-center justify-between px-1 text-[10px] text-stone-400">
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm border border-amber-500/80 bg-amber-500/20" />
              L1 Stage
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm border border-sky-400/80 bg-sky-500/20" />
              L2 +4.3m
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2 w-2 rounded-sm border border-rose-400/80 bg-rose-500/20" />
              B1 -3.2m
            </span>
          </div>
        </div>

        {/* Clickable 11-Zone Directory */}
        <div className="grid grid-cols-2 gap-1" onBlur={() => setPreviewId(null)}>
          {rooms.map((room) => {
            const box = ZONE_BLUEPRINT[room.zoneCode];
            const isActive = room.id === activeRoomId;
            return (
              <button
                key={room.id}
                type="button"
                data-testid={`radar-zone-${room.zoneCode}`}
                onClick={() => onSelectRoom(room.id)}
                onMouseEnter={() => setPreviewId(room.id)}
                onFocus={() => setPreviewId(room.id)}
                aria-current={isActive ? "location" : undefined}
                title={room.label}
                className={`flex items-center justify-between gap-1 rounded border px-1.5 py-1 text-left text-[11px] transition ${
                  isActive
                    ? "border-emerald-400/70 bg-emerald-950/50 text-emerald-100"
                    : "border-stone-800 bg-stone-900/70 text-stone-300 hover:border-amber-400/50 hover:text-amber-100"
                }`}
              >
                <span className="min-w-0 font-medium leading-tight">
                  <span className="font-mono text-[10px] text-amber-300">{room.zoneCode}</span>{" "}
                  {box?.shortLabel ?? room.label}
                </span>
                {box && (
                  <span className={`shrink-0 rounded border px-1 text-[9px] font-bold ${LEVEL_COLORS[box.level].badge}`}>
                    {box.level}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
