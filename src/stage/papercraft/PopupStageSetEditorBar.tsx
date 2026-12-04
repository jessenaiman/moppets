/**
 * Local-Only Desktop Studio 404 Pop-Up Stage & Set Editor (`PopupStageSetEditorBar.tsx`, `S-22`).
 *
 * Mounted strictly behind `import.meta.env.DEV` (lazy-loaded so production/reader builds tree-shake
 * 100% of this module). Targets the canonical single-room Studio 404 soundstage (`Zones 01–05`):
 *  - Raycast `[x, z]` floor mark readout, `±15°` `rotY` yaw nudges, `onRiser` toggle, and `foldLayer` (`0..4`)
 *  - Zone 01 `PullTabRail` stop slider + canonical Studio 404 Zone 01–05 rail presets
 *  - GSAP `PopupHinge` Pop-Up Take & Squash/Stretch Impulse preview triggers
 *  - Selected character 2D Masking-Point inspector (`screenMaskRect`, HDR `lightPoints`, `cuffUv`)
 *  - Instant `#FF00FF` / `#00FF00` / `.svg` / `4×2` stop-motion cutout hot-drop via `/__songs/hotdrop-cutout`
 */
import React, { useRef, useState } from "react";
import { canonicalCastId } from "../../choir/castManifest.ts";
import { getSongCastSpec } from "../../choir/songCasting.ts";
import { useLocalStageBlocking } from "../localStageBlockingStore.ts";
import { useStageView } from "../stageViewStore.ts";
import { getCastMaskPoints } from "./castCutoutSpecs.ts";
import { invalidateCastCutoutCache } from "./comicCutoutPainter.ts";

export interface PopupStageSetEditorBarProps {
  readonly songTitle: string;
  readonly castIds: readonly string[];
}

const CANONICAL_STUDIO_404_ZONES: readonly {
  readonly id: string;
  readonly label: string;
  readonly railX: number;
}[] = [
  { id: "zone-01", label: "Z01 Deck/Rail", railX: 0 },
  { id: "zone-02", label: "Z02 Booth", railX: -2.15 },
  { id: "zone-03", label: "Z03 Riser/CRT", railX: -0.35 },
  { id: "zone-04", label: "Z04 Workbench", railX: 2.05 },
  { id: "zone-05", label: "Z05 Wings", railX: 1.35 },
];

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result ?? ""));
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file"));
    reader.readAsDataURL(file);
  });
}

export const PopupStageSetEditorBar: React.FC<PopupStageSetEditorBarProps> = ({
  songTitle,
  castIds,
}) => {
  const selectedStageItem = useStageView((s) => s.selectedStageItem);
  const setSelectedStageItem = useStageView((s) => s.setSelectedStageItem);
  const bySong = useLocalStageBlocking((s) => s.bySong);
  const saveStatus = useLocalStageBlocking((s) => s.saveStatus);
  const previewPullTabX = useLocalStageBlocking((s) => s.previewPullTabX);

  const [hotdropMode, setHotdropMode] = useState<"single" | "sheet-4x2">("single");
  const [hotdropStatus, setHotdropStatus] = useState<string>("");
  const [hotdropBusy, setHotdropBusy] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const uniqueCast = Array.from(new Set(castIds.map((c) => canonicalCastId(c))));
  const activeCastId =
    selectedStageItem && selectedStageItem !== "broadcastMic"
      ? canonicalCastId(selectedStageItem)
      : uniqueCast[0] ?? "chip";

  const baseSpec = getSongCastSpec(songTitle);
  const localSong = bySong[songTitle];
  const mergedMarks = {
    ...(baseSpec?.performerMarks ?? {}),
    ...(localSong?.performerMarks ?? {}),
  };
  const selectedMark =
    selectedStageItem && selectedStageItem !== "broadcastMic"
      ? mergedMarks[selectedStageItem] ?? mergedMarks[activeCastId]
      : undefined;
  const micMark = localSong?.broadcastMic ?? baseSpec?.broadcastMic;
  const effectiveRailX =
    previewPullTabX ?? localSong?.pullTabStopX ?? baseSpec?.pullTabStopX ?? 0;

  const maskPts = getCastMaskPoints(activeCastId);

  const nudgeSelectedActor = (patch: {
    rotYDelta?: number;
    rotYAbs?: number;
    onRiser?: boolean;
    foldLayer?: number;
  }) => {
    const targetId =
      selectedStageItem && selectedStageItem !== "broadcastMic" ? selectedStageItem : activeCastId;
    if (!selectedStageItem) setSelectedStageItem(targetId);
    const cur = mergedMarks[targetId] ?? { baseX: 0, baseZ: 0.35, onRiser: false };
    const prevRot = (cur as { rotY?: number }).rotY ?? 0;
    const nextRot =
      patch.rotYAbs !== undefined
        ? patch.rotYAbs
        : patch.rotYDelta !== undefined
          ? Math.max(-0.48, Math.min(0.48, prevRot + patch.rotYDelta))
          : prevRot;
    useLocalStageBlocking.getState().setPerformerMark(
      songTitle,
      targetId,
      {
        rotY: nextRot,
        ...(patch.onRiser !== undefined ? { onRiser: patch.onRiser } : {}),
        ...(patch.foldLayer !== undefined ? { foldLayer: patch.foldLayer } : {}),
      },
      { baseX: cur.baseX, baseZ: cur.baseZ, onRiser: cur.onRiser },
    );
  };

  const handleHotdropFile = async (file: File) => {
    setHotdropBusy(true);
    setHotdropStatus(`Flattening ${file.name} → ${activeCastId}…`);
    try {
      const dataBase64 = await fileToBase64(file);
      const effectiveMode = file.name.toLowerCase().includes("4x2") ? "sheet-4x2" : hotdropMode;
      const res = await fetch("/__songs/hotdrop-cutout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          castId: activeCastId,
          filename: file.name,
          dataBase64,
          mode: effectiveMode,
        }),
      });
      const json = (await res.json()) as {
        ok?: boolean;
        error?: string;
        rev?: number;
        mode?: "single" | "sheet-4x2";
      };
      if (!res.ok || !json.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      const rev = json.rev ?? Date.now();
      invalidateCastCutoutCache(activeCastId, rev, json.mode ?? effectiveMode);
      useLocalStageBlocking.getState().notifyCutoutHotReload(activeCastId, rev);
      useLocalStageBlocking.getState().triggerGsapPreview("popup-take", activeCastId);
      setHotdropStatus(`Hot-loaded ${activeCastId} (${effectiveMode})`);
    } catch (err) {
      setHotdropStatus(`Hot-drop error: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setHotdropBusy(false);
    }
  };

  const handleRestoreCanon = async () => {
    setHotdropBusy(true);
    try {
      const res = await fetch("/__songs/hotdrop-cutout", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ castId: activeCastId, restoreCanon: true }),
      });
      const json = (await res.json()) as { ok?: boolean; restored?: boolean; rev?: number; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      const rev = json.rev ?? Date.now();
      invalidateCastCutoutCache(activeCastId, rev, "restore");
      useLocalStageBlocking.getState().notifyCutoutHotReload(activeCastId, rev);
      setHotdropStatus(json.restored ? `Restored canon ${activeCastId}` : `${activeCastId} already canon`);
    } catch (err) {
      setHotdropStatus(`Restore failed: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setHotdropBusy(false);
    }
  };

  return (
    <div
      data-testid="popup-stage-set-editor"
      onDragOver={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDrop={(e) => {
        e.preventDefault();
        e.stopPropagation();
        const f = e.dataTransfer.files?.[0];
        if (f) void handleHotdropFile(f);
      }}
      className="pointer-events-auto absolute bottom-2.5 left-2.5 right-2.5 z-30 flex flex-col gap-1.5 rounded-lg border border-[#6BFF9C]/50 bg-[#12100E]/92 p-2.5 font-mono text-[11px] text-[#F4EFE6] shadow-2xl backdrop-blur-sm"
    >
      {/* Row 1: Selection, [x,z,rotY,foldLayer] Mark Controls, Save/Reset, GSAP Preview */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="rounded bg-[#153022] px-1.5 py-0.5 text-[10px] font-bold text-[#6BFF9C]">
          STUDIO 404 SET EDITOR (LOCAL DEV)
        </span>
        <select
          aria-label="Select stage item"
          value={selectedStageItem ?? activeCastId}
          onChange={(e) => setSelectedStageItem(e.target.value)}
          className="rounded border border-[#3B362E] bg-[#1B1714] px-1.5 py-0.5 text-[11px] text-[#FFE099]"
        >
          {uniqueCast.map((cid) => (
            <option key={cid} value={cid}>
              Moppet: {cid}
            </option>
          ))}
          <option value="broadcastMic">Prop: broadcastMic</option>
        </select>

        {selectedStageItem === "broadcastMic" ? (
          <span className="rounded bg-[#1B1714] px-2 py-0.5 text-[10px] text-[#D8CFC2]">
            Mic x:{(micMark?.x ?? -1.95).toFixed(2)} z:{(micMark?.z ?? 0.48).toFixed(2)} (drag floor)
          </span>
        ) : (
          <>
            <span className="rounded bg-[#1B1714] px-2 py-0.5 text-[10px] text-[#D8CFC2]">
              x:{(selectedMark?.baseX ?? 0).toFixed(2)} z:{(selectedMark?.baseZ ?? 0.35).toFixed(2)} yaw:
              {Math.round((((selectedMark as { rotY?: number } | undefined)?.rotY ?? 0) * 180) / Math.PI)}°
            </span>
            <button
              type="button"
              onClick={() => nudgeSelectedActor({ rotYDelta: -Math.PI / 12 })}
              className="rounded border border-[#3B362E] bg-[#1D1915] px-1.5 py-0.5 hover:border-[#D9A75C]"
              title="Rotate -15° yaw"
            >
              -15°
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedActor({ rotYAbs: 0 })}
              className="rounded border border-[#3B362E] bg-[#1D1915] px-1.5 py-0.5 hover:border-[#D9A75C]"
              title="Zero yaw"
            >
              0°
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedActor({ rotYDelta: Math.PI / 12 })}
              className="rounded border border-[#3B362E] bg-[#1D1915] px-1.5 py-0.5 hover:border-[#D9A75C]"
              title="Rotate +15° yaw"
            >
              +15°
            </button>
            <button
              type="button"
              onClick={() => nudgeSelectedActor({ onRiser: !selectedMark?.onRiser })}
              className={`rounded border px-1.5 py-0.5 ${
                selectedMark?.onRiser
                  ? "border-[#D9A75C] bg-[#2D2214] text-[#FFE099]"
                  : "border-[#3B362E] bg-[#1D1915] text-[#B8AFA0]"
              }`}
            >
              Riser:{selectedMark?.onRiser ? "ON" : "OFF"}
            </button>
            <label className="flex items-center gap-1 rounded bg-[#1B1714] px-1.5 py-0.5 text-[10px] text-[#D8CFC2]">
              foldLayer
              <select
                aria-label="Fold layer"
                value={(selectedMark as { foldLayer?: number } | undefined)?.foldLayer ?? 0}
                onChange={(e) => nudgeSelectedActor({ foldLayer: Number(e.target.value) })}
                className="rounded bg-[#120F0D] px-1 text-[#FFE099]"
              >
                {[0, 1, 2, 3, 4].map((fl) => (
                  <option key={fl} value={fl}>
                    {fl}
                  </option>
                ))}
              </select>
            </label>
          </>
        )}

        <button
          type="button"
          onClick={() =>
            useLocalStageBlocking
              .getState()
              .triggerGsapPreview("popup-take", selectedStageItem === "broadcastMic" ? null : activeCastId)
          }
          className="rounded border border-[#62F7FF]/60 bg-[#102632] px-2 py-0.5 text-[#62F7FF] hover:bg-[#173647]"
        >
          GSAP Pop-Up
        </button>
        <button
          type="button"
          onClick={() =>
            useLocalStageBlocking
              .getState()
              .triggerGsapPreview("impulse", selectedStageItem === "broadcastMic" ? null : activeCastId)
          }
          className="rounded border border-[#FF9E64]/60 bg-[#2A1B12] px-2 py-0.5 text-[#FFBE88] hover:bg-[#3A2519]"
        >
          GSAP Impulse
        </button>

        <div className="ml-auto flex items-center gap-1.5">
          {saveStatus && <span className="text-[10px] text-[#9EE6B8]">{saveStatus}</span>}
          <button
            type="button"
            onClick={() => void useLocalStageBlocking.getState().saveSongToDisk(songTitle)}
            className="rounded border border-[#D9A75C] bg-[#2A2115] px-2 py-0.5 font-semibold text-[#FFE099] hover:bg-[#3A2D1C]"
          >
            Save Marks
          </button>
          <button
            type="button"
            onClick={() => void useLocalStageBlocking.getState().resetSongMarks(songTitle)}
            className="rounded border border-[#3B362E] bg-[#1B1714] px-2 py-0.5 text-[#C8BFB2] hover:border-[#E06D53]"
          >
            Reset
          </button>
        </div>
      </div>

      {/* Row 2: Canonical Studio 404 Zones 01–05 PullTabRail Stop Tuning + 2D Masking Inspector + Cutout Hot-Drop */}
      <div className="flex flex-wrap items-center gap-1.5 border-t border-[#2B2620] pt-1.5">
        <span className="text-[10px] text-[#B8AFA0]">PullTabRail:</span>
        {CANONICAL_STUDIO_404_ZONES.map((z) => (
          <button
            key={z.id}
            type="button"
            onClick={() => {
              useLocalStageBlocking.getState().setPreviewPullTabX(z.railX);
              useLocalStageBlocking.getState().setPullTabStopX(songTitle, z.railX);
            }}
            className={`rounded border px-1.5 py-0.5 text-[10px] ${
              Math.abs(effectiveRailX - z.railX) < 0.08 &&
              (previewPullTabX !== null || localSong?.pullTabStopX !== undefined)
                ? "border-[#6BFF9C] bg-[#142D1E] text-[#6BFF9C]"
                : "border-[#3B362E] bg-[#1B1714] text-[#D8CFC2] hover:border-[#D9A75C]"
            }`}
          >
            {z.label}
          </button>
        ))}
        <input
          type="range"
          aria-label="PullTabRail stop X"
          min={-2.4}
          max={2.4}
          step={0.05}
          value={effectiveRailX}
          onChange={(e) => {
            const v = Number(e.target.value);
            useLocalStageBlocking.getState().setPreviewPullTabX(v);
            useLocalStageBlocking.getState().setPullTabStopX(songTitle, v);
          }}
          className="w-24 accent-[#6BFF9C]"
        />
        <button
          type="button"
          onClick={() => {
            useLocalStageBlocking.getState().setPreviewPullTabX(null);
            useLocalStageBlocking.getState().setPullTabStopX(songTitle, undefined);
          }}
          className="rounded border border-[#3B362E] bg-[#1B1714] px-1.5 py-0.5 text-[10px] text-[#B8AFA0] hover:border-[#D9A75C]"
          title="Return PullTabRail to automatic lead-singer tracking"
        >
          Auto Rail
        </button>

        <span
          data-testid="mask-points-badge"
          className="rounded border border-[#2F3B42] bg-[#11191E] px-2 py-0.5 text-[10px] text-[#8CE8FF]"
          title="2D Alpha Screen Aperture & HDR Emissive Light Masking Points"
        >
          Masks({activeCastId}):{" "}
          {maskPts.screenMaskRect
            ? `screen[${maskPts.screenMaskRect.map((n) => n.toFixed(2)).join(",")}]`
            : "matte-face"}{" "}
          · LEDs:{maskPts.lightPoints.length}
          {maskPts.lightPoints.length > 0 ? `(${maskPts.lightPoints.map((l) => l.id).join(",")})` : ""}
        </span>

        <div className="ml-auto flex items-center gap-1">
          <select
            aria-label="Cutout hot-drop mode"
            value={hotdropMode}
            onChange={(e) => setHotdropMode(e.target.value as "single" | "sheet-4x2")}
            className="rounded border border-[#3B362E] bg-[#1B1714] px-1 py-0.5 text-[10px] text-[#F4EFE6]"
          >
            <option value="single">Single Cutout (#FF00FF/#00FF00/SVG)</option>
            <option value="sheet-4x2">4×2 Cel Sheet (12fps)</option>
          </select>
          <input
            ref={fileInputRef}
            type="file"
            accept=".png,.webp,.jpg,.jpeg,.svg"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleHotdropFile(f);
              e.currentTarget.value = "";
            }}
          />
          <button
            type="button"
            disabled={hotdropBusy}
            onClick={() => fileInputRef.current?.click()}
            className="rounded border border-[#FF6AD5]/70 bg-[#2B1426] px-2 py-0.5 text-[10px] font-semibold text-[#FF9CE3] hover:bg-[#3B1B34] disabled:opacity-50"
            title="Drop or pick a #FF00FF / #00FF00 / alpha / .svg sketch or 4x2 sheet to VectorCraft-flatten in seconds"
          >
            {hotdropBusy ? "Tracing…" : `Hot-Drop → ${activeCastId}`}
          </button>
          <button
            type="button"
            disabled={hotdropBusy}
            onClick={() => void handleRestoreCanon()}
            className="rounded border border-[#3B362E] bg-[#1B1714] px-1.5 py-0.5 text-[10px] text-[#B8AFA0] hover:border-[#D9A75C]"
            title="Restore backed-up canon cutout"
          >
            Canon
          </button>
          {hotdropStatus && <span className="text-[10px] text-[#FFD580]">{hotdropStatus}</span>}
        </div>
      </div>
    </div>
  );
};

export default PopupStageSetEditorBar;
