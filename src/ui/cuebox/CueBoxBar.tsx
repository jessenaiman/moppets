/**
 * 1979 Studio 404 Cue-Box Bottom Console Bar + `[H]` Clean Viewfinder Collapse.
 * 6 calm, non-wrapping bays engineered to fit cleanly inside 1024px–1280px with ZERO horizontal scroll.
 */
import { getStudio404Room, type Studio404RoomId } from "../../core/roomRegistry.ts";
import type { CameraPreset, LightingPreset, LineupMode } from "../../core/stageState.ts";
import { STUDIO_404_GLB_CAST } from "../../entities/studio404CastRegistry.ts";
import type { CatalogEntry } from "../SongNavigator.tsx";
import {
  BrassFlipToggle,
  DualBarVuMeter,
  DymoRoomPlate,
  KnurledLensTurret,
  TungstenDimmerStrip,
} from "./TactileHardware.tsx";

export interface CueBoxBarProps {
  readonly roomId: Studio404RoomId;
  readonly lesson: string;
  readonly catalog: readonly CatalogEntry[];
  readonly playing: boolean;
  readonly castId: string;
  readonly lineup: LineupMode;
  readonly cameraPreset: CameraPreset;
  readonly lightingPreset: LightingPreset;
  readonly hudHidden: boolean;
  readonly scoreOpen: boolean;
  readonly mapOpen: boolean;
  readonly blockingOpen: boolean;
  readonly toolsOpen: boolean;
  readonly onSelectSong: (songId: string) => void;
  readonly onTogglePlay: () => void;
  readonly onSelectCast: (castId: string) => void;
  readonly onToggleLineup: () => void;
  readonly onSelectCamera: (cam: CameraPreset) => void;
  readonly onSelectLighting: (light: LightingPreset) => void;
  readonly onToggleScore: () => void;
  readonly onToggleMap: () => void;
  readonly onToggleBlocking: () => void;
  readonly onToggleTools: () => void;
  readonly onToggleHud: () => void;
}

export function CueBoxBar(p: CueBoxBarProps) {
  const room = getStudio404Room(p.roomId);

  if (p.hudHidden) {
    return (
      <>
        {/* Subtle camera viewfinder corner brackets */}
        <div className="pointer-events-none fixed inset-4 z-10">
          <div className="absolute top-0 left-0 h-5 w-5 border-t-2 border-l-2 border-[#F6D38E]/40" />
          <div className="absolute top-0 right-0 h-5 w-5 border-t-2 border-r-2 border-[#F6D38E]/40" />
          <div className="absolute bottom-0 left-0 h-5 w-5 border-b-2 border-l-2 border-[#F6D38E]/40" />
          <div className="absolute right-0 bottom-0 h-5 w-5 border-r-2 border-b-2 border-[#F6D38E]/40" />
        </div>
        <div className="pointer-events-auto fixed right-3 bottom-3 z-30 flex items-center gap-1.5 rounded-lg border border-[#5B4D38]/75 bg-[#15120F]/90 px-2 py-1 shadow-xl backdrop-blur-md">
          <DymoRoomPlate code={room.zoneCode} label={room.shortName} />
          <button
            type="button"
            onClick={p.onTogglePlay}
            className={`rounded px-2 py-1 text-[11px] font-semibold ${
              p.playing ? "bg-rose-500/85 text-white" : "bg-emerald-600/90 text-white"
            }`}
          >
            {p.playing ? "Stop" : "Play"}
          </button>
          <button
            type="button"
            onClick={p.onToggleHud}
            className="rounded border border-white/15 bg-white/5 px-2 py-1 text-[11px] text-[#F4EFE6] hover:bg-white/15"
          >
            HUD [H]
          </button>
        </div>
      </>
    );
  }

  return (
    <div
      data-testid="cuebox-console-bar"
      className="pointer-events-auto fixed right-2 bottom-2.5 left-2 z-20 flex justify-center"
    >
      <div className="flex max-w-full flex-nowrap items-center gap-1.5 rounded-xl border border-[#5B4D38]/85 bg-gradient-to-b from-[#211C16]/95 to-[#14110D]/95 px-2 py-1.5 text-[11px] shadow-2xl backdrop-blur-md">
        {/* Bay 1: Dymo Room Plate */}
        <DymoRoomPlate code={room.zoneCode} label={room.shortName} onClick={p.onToggleMap} />

        {/* Bay 2: Transport + Honest VU */}
        <div className="flex items-center gap-1">
          <select
            aria-label="Select Song"
            value={p.lesson}
            onChange={(e) => p.onSelectSong(e.target.value)}
            className="max-w-[128px] truncate rounded border border-[#473E32] bg-[#161310] px-1.5 py-1 text-[11px] text-[#F4EFE6] outline-none"
          >
            {p.catalog.map((item) => (
              <option key={item.id} value={item.id}>
                {item.title}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={p.onTogglePlay}
            className={`rounded px-2.5 py-1 font-bold whitespace-nowrap transition ${
              p.playing
                ? "bg-rose-600/90 text-white hover:bg-rose-500"
                : "bg-emerald-600/90 text-white hover:bg-emerald-500"
            }`}
          >
            {p.playing ? "Stop" : "Play"}
          </button>

          <DualBarVuMeter active={p.playing} />
        </div>

        {/* Bay 3: Cast & Band/Solo */}
        <div className="flex items-center gap-1">
          <select
            aria-label="Select Cast"
            value={p.castId}
            onChange={(e) => p.onSelectCast(e.target.value)}
            className="max-w-[88px] truncate rounded border border-[#473E32] bg-[#161310] px-1.5 py-1 text-[11px] text-[#F4EFE6] outline-none"
          >
            {STUDIO_404_GLB_CAST.map((c) => (
              <option key={c.id} value={c.id}>
                {c.displayName}
              </option>
            ))}
          </select>

          <BrassFlipToggle
            labelOn="Band"
            labelOff="Solo"
            isOn={p.lineup === "band"}
            onToggle={p.onToggleLineup}
            title="Switch Band / Solo"
          />
        </div>

        {/* Bay 4: Rotary Lens Turret */}
        <KnurledLensTurret activeStop={p.cameraPreset} onSelect={p.onSelectCamera} />

        {/* Bay 5: 5-Stop Tungsten Dimmer */}
        <TungstenDimmerStrip activePreset={p.lightingPreset} onSelect={p.onSelectLighting} />

        {/* Bay 6: Action Cluster */}
        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={p.onToggleScore}
            title="Score Stand [N]"
            className={`rounded border px-2 py-1 whitespace-nowrap transition ${
              p.scoreOpen
                ? "border-[#D9A75C] bg-[#D9A75C]/25 text-[#F6D38E]"
                : "border-[#473E32] bg-[#161310] text-[#D8CFC2] hover:text-white"
            }`}
          >
            Score
          </button>
          <button
            type="button"
            onClick={p.onToggleMap}
            title="Studio 404 Map [M]"
            className={`rounded border px-2 py-1 whitespace-nowrap transition ${
              p.mapOpen
                ? "border-[#62F7FF] bg-[#62F7FF]/20 text-[#62F7FF]"
                : "border-[#473E32] bg-[#161310] text-[#D8CFC2] hover:text-white"
            }`}
          >
            Map
          </button>
          <button
            type="button"
            onClick={p.onToggleBlocking}
            title="Stage Blocking Marks [B]"
            className={`rounded border px-2 py-1 whitespace-nowrap transition ${
              p.blockingOpen
                ? "border-[#D9A75C] bg-[#D9A75C]/25 text-[#F6D38E]"
                : "border-[#473E32] bg-[#161310] text-[#D8CFC2] hover:text-white"
            }`}
          >
            Marks
          </button>
          <button
            type="button"
            onClick={p.onToggleTools}
            title="Studio Tools [L]"
            className={`rounded border px-2 py-1 whitespace-nowrap transition ${
              p.toolsOpen
                ? "border-[#D9A75C] bg-[#D9A75C]/25 text-[#F6D38E]"
                : "border-[#473E32] bg-[#161310] text-[#D8CFC2] hover:text-white"
            }`}
          >
            ⚙
          </button>
          <button
            type="button"
            onClick={p.onToggleHud}
            title="Hide HUD [H]"
            className="rounded border border-[#473E32] bg-[#161310] px-1.5 py-1 text-[#B6ACA0] hover:text-white"
          >
            H
          </button>
        </div>
      </div>
    </div>
  );
}
