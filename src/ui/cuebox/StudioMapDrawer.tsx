/**
 * Canonical 11-Zone Studio 404 Map & Blueprint Radar Drawer (`[M]`).
 * Strictly lists `Z-01`..`Z-11` (backed by the 8 real `v8-rooms/*.glb` files) + Z-01 CAD Camera Presets.
 */
import {
  STUDIO_404_CAD_PRESETS,
  STUDIO_404_ROOMS,
  type CadCameraPresetSpec,
  type Studio404RoomId,
} from "../../core/roomRegistry.ts";

export function StudioMapDrawer({
  open,
  onClose,
  activeRoomId,
  onSelectRoom,
  onSelectCadPreset,
  performerPos,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly activeRoomId: Studio404RoomId;
  readonly onSelectRoom: (id: Studio404RoomId) => void;
  readonly onSelectCadPreset: (spec: CadCameraPresetSpec) => void;
  readonly performerPos: { readonly x: number; readonly z: number };
}) {
  if (!open) return null;

  // Map Three.js world XZ [-12..12, -20..33] to SVG [0..240, 0..160]
  const toSvgX = (x: number) => ((x + 12) / 24) * 240;
  const toSvgY = (z: number) => ((z + 20) / 53) * 160;

  return (
    <aside
      data-testid="studio-map-drawer"
      aria-label="Studio 404 Map"
      className="pointer-events-auto fixed top-3 right-3 bottom-16 z-30 flex w-72 flex-col overflow-hidden rounded-xl border border-[#5B4D38]/85 bg-[#15120F]/95 p-3 text-xs text-[#F4EFE6] shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2 flex items-center justify-between border-b border-white/10 pb-2">
        <span className="font-mono text-[11px] font-bold tracking-wider text-[#62F7FF] uppercase">
          Studio 404 Map [M]
        </span>
        <button
          type="button"
          onClick={onClose}
          className="rounded px-1.5 py-0.5 text-white/60 hover:bg-white/10 hover:text-white"
        >
          ✕
        </button>
      </div>

      {/* 2D Blueprint Radar */}
      <div className="mb-2.5 rounded-lg border border-white/10 bg-[#0D0E10] p-1.5">
        <svg viewBox="0 0 240 160" className="h-32 w-full">
          {STUDIO_404_ROOMS.map((r) => {
            const x = toSvgX(r.walkBounds.minX);
            const y = toSvgY(r.walkBounds.minZ);
            const w = Math.max(8, toSvgX(r.walkBounds.maxX) - x);
            const h = Math.max(8, toSvgY(r.walkBounds.maxZ) - y);
            const active = r.id === activeRoomId;
            return (
              <g
                key={r.id}
                onClick={() => onSelectRoom(r.id)}
                className="cursor-pointer"
              >
                <rect
                  x={x}
                  y={y}
                  width={w}
                  height={h}
                  rx={2}
                  fill={active ? "rgba(98, 247, 255, 0.22)" : "rgba(255, 255, 255, 0.05)"}
                  stroke={active ? "#62F7FF" : "#4A4338"}
                  strokeWidth={active ? 1.5 : 0.8}
                />
                <text
                  x={x + w * 0.5}
                  y={y + h * 0.5 + 3}
                  textAnchor="middle"
                  fontSize="7"
                  fill={active ? "#62F7FF" : "#9E9587"}
                  fontFamily="monospace"
                >
                  {r.zoneCode}
                </text>
              </g>
            );
          })}
          <circle
            cx={toSvgX(performerPos.x)}
            cy={toSvgY(performerPos.z)}
            r={3.5}
            fill="#F6D38E"
            stroke="#14100C"
            strokeWidth={1}
          />
        </svg>
      </div>

      {/* Scrollable 11-Zone List + Z-01 CAD Camera Presets */}
      <div className="min-h-0 flex-1 space-y-3 overflow-y-auto pr-1">
        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            11 Walkable Zones (Z-01..Z-11)
          </div>
          <div className="space-y-1">
            {STUDIO_404_ROOMS.map((r) => {
              const active = r.id === activeRoomId;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => onSelectRoom(r.id)}
                  className={`flex w-full items-center justify-between rounded-md border px-2 py-1 text-left transition ${
                    active
                      ? "border-[#62F7FF]/80 bg-[#62F7FF]/15 text-[#E8FBFF]"
                      : "border-white/10 bg-white/5 text-[#D8CFC2] hover:bg-white/10"
                  }`}
                >
                  <span className="truncate">
                    <span className="mr-1.5 font-mono text-[10px] font-bold text-[#F6D38E]">
                      {r.zoneCode}
                    </span>
                    {r.name}
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[10px] text-white/50">
                    {r.level}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            CAD Camera Presets
          </div>
          <div className="grid grid-cols-1 gap-1">
            {STUDIO_404_CAD_PRESETS.map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => onSelectCadPreset(c)}
                className="rounded border border-white/10 bg-white/5 px-2 py-1 text-left text-[11px] text-[#D8CFC2] hover:border-[#D9A75C]/60 hover:bg-white/10 hover:text-white"
              >
                {c.label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </aside>
  );
}
