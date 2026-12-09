/**
 * Studio 404 Tools & Diagnostics Drawer (`[L]`).
 * Houses Walk/Place mode, 2.5x/1x Scale toggle, Captions mode, Still 16:9 / 9:16,
 * WAV export, CHIMERA workbench link, and gated Clay/Diagnostics foldout.
 */
import { useState } from "react";
import type { CastScaleMode } from "../../core/scale.ts";
import type {
  CameraPreset,
  CaptionDisplayMode,
  InteractionMode,
  LightingPreset,
  StageDiagnosticsSnapshot,
} from "../../core/stageState.ts";

export interface StudioToolsDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly mode: InteractionMode;
  readonly onModeChange: (m: InteractionMode) => void;
  readonly scaleMode: CastScaleMode;
  readonly onScaleChange: (s: CastScaleMode) => void;
  readonly captionMode: CaptionDisplayMode;
  readonly onCaptionModeChange: (c: CaptionDisplayMode) => void;
  readonly lightingPreset: LightingPreset;
  readonly onLightingChange: (l: LightingPreset) => void;
  readonly cameraPreset: CameraPreset;
  readonly onCameraChange: (c: CameraPreset) => void;
  readonly onCaptureStill: (aspect: "16:9" | "9:16") => void;
  readonly onExportWav: () => void;
  readonly exportingWav: boolean;
}

export function StudioToolsDrawer(props: StudioToolsDrawerProps) {
  const [showDiag, setShowDiag] = useState(false);
  if (!props.open) return null;

  const diag = (window as unknown as { __THREE_GAME_DIAGNOSTICS__?: StageDiagnosticsSnapshot })
    .__THREE_GAME_DIAGNOSTICS__;

  return (
    <aside
      data-testid="studio-tools-drawer"
      className="pointer-events-auto absolute right-3 bottom-16 z-30 w-72 rounded-xl border border-[#5B4D38]/80 bg-[#15120F]/95 p-3 text-xs text-[#F4EFE6] shadow-2xl backdrop-blur-md"
    >
      <div className="mb-2.5 flex items-center justify-between border-b border-white/10 pb-2">
        <span className="font-mono text-[11px] font-bold tracking-wider text-[#F6D38E] uppercase">
          Studio Tools [L]
        </span>
        <button
          type="button"
          onClick={props.onClose}
          className="rounded px-1.5 py-0.5 text-white/60 hover:bg-white/10 hover:text-white"
        >
          ✕
        </button>
      </div>

      <div className="space-y-3">
        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            Floor Click Action
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/40 p-0.5">
            {(["walk", "place"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => props.onModeChange(m)}
                className={`rounded-md py-1 font-medium capitalize transition ${
                  props.mode === m ? "bg-[#D9A75C] text-[#14100C]" : "text-white/70 hover:text-white"
                }`}
              >
                {m === "walk" ? "Walk Target" : "Place Instant"}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            Canonical Scale (100 DU)
          </div>
          <div className="grid grid-cols-2 gap-1 rounded-lg bg-black/40 p-0.5">
            {(["2.5x", "1x"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => props.onScaleChange(s)}
                className={`rounded-md py-1 font-medium transition ${
                  props.scaleMode === s ? "bg-[#62F7FF] text-[#0D1317]" : "text-white/70 hover:text-white"
                }`}
              >
                {s === "2.5x" ? "2.5× (0.635m)" : "1× (0.254m)"}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            Extra Lenses
          </div>
          <div className="grid grid-cols-2 gap-1">
            <button
              type="button"
              onClick={() => props.onCameraChange("eye-1x")}
              className={`rounded border px-2 py-1 text-[11px] transition ${
                props.cameraPreset === "eye-1x"
                  ? "border-[#D9A75C] bg-[#D9A75C]/20 text-[#F6D38E]"
                  : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10"
              }`}
            >
              1× Eye Level
            </button>
            <button
              type="button"
              onClick={() => props.onCameraChange("riser")}
              className={`rounded border px-2 py-1 text-[11px] transition ${
                props.cameraPreset === "riser"
                  ? "border-[#D9A75C] bg-[#D9A75C]/20 text-[#F6D38E]"
                  : "border-white/15 bg-white/5 text-white/75 hover:bg-white/10"
              }`}
            >
              Close / Riser
            </button>
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            Lyrics & Speech Captions
          </div>
          <div className="grid grid-cols-3 gap-1 rounded-lg bg-black/40 p-0.5">
            {(["bubbles", "chin", "off"] as const).map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => props.onCaptionModeChange(c)}
                className={`rounded-md py-1 capitalize transition ${
                  props.captionMode === c ? "bg-white/20 font-semibold text-white" : "text-white/65 hover:text-white"
                }`}
              >
                {c}
              </button>
            ))}
          </div>
        </div>

        <div>
          <div className="mb-1 text-[10px] font-semibold tracking-wider text-[#B6ACA0] uppercase">
            Capture & Audio Export
          </div>
          <div className="grid grid-cols-3 gap-1">
            <button
              type="button"
              onClick={() => props.onCaptureStill("16:9")}
              className="rounded border border-white/15 bg-white/5 py-1 text-[11px] hover:bg-white/15"
            >
              Still 16:9
            </button>
            <button
              type="button"
              onClick={() => props.onCaptureStill("9:16")}
              className="rounded border border-white/15 bg-white/5 py-1 text-[11px] hover:bg-white/15"
            >
              Still 9:16
            </button>
            <button
              type="button"
              disabled={props.exportingWav}
              onClick={props.onExportWav}
              className="rounded border border-emerald-400/30 bg-emerald-500/15 py-1 text-[11px] text-emerald-200 hover:bg-emerald-500/25 disabled:opacity-50"
            >
              {props.exportingWav ? "WAV…" : "WAV"}
            </button>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/10 pt-2">
          <a
            href="/?chimera"
            className="rounded border border-amber-400/30 bg-amber-400/10 px-2.5 py-1 text-[11px] font-medium text-amber-200 hover:bg-amber-400/20"
          >
            CHIMERA Workbench ↗
          </a>
          <button
            type="button"
            onClick={() => setShowDiag((v) => !v)}
            className="text-[11px] text-white/55 hover:text-white"
          >
            {showDiag ? "Hide Debug" : "Diagnostics"}
          </button>
        </div>

        {showDiag && (
          <div className="space-y-1.5 rounded-lg border border-white/10 bg-black/45 p-2 font-mono text-[10px] text-white/80">
            <div className="flex items-center justify-between">
              <span>Single-Sided Clay</span>
              <button
                type="button"
                onClick={() =>
                  props.onLightingChange(props.lightingPreset === "clay" ? "arena-lit" : "clay")
                }
                className={`rounded px-2 py-0.5 ${
                  props.lightingPreset === "clay"
                    ? "bg-sky-400 font-bold text-black"
                    : "bg-white/10 text-white"
                }`}
              >
                {props.lightingPreset === "clay" ? "Clay ON" : "Clay OFF"}
              </button>
            </div>
            {diag && (
              <div className="flex justify-between text-white/60">
                <span>{diag.fps} FPS</span>
                <span>{diag.drawCalls} draws</span>
                <span>{(diag.triangles / 1000).toFixed(1)}k tris</span>
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
