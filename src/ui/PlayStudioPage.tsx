/**
 * Full-Viewport `?play` 3D Film-Design Studio Surface (`moppet-choir-6rf`).
 * Composes the 3D stage canvas with the Studio 404 Cue-Box hardware strip,
 * collapsible Engineer drawer, and clean-stage viewfinder mode (`H` / `Tab`).
 */
import { PlayStageCanvas } from "../play/PlayStageCanvas.tsx";
import { CueBoxConsoleBar } from "./play/CueBoxConsoleBar.tsx";
import { EngineerDrawer } from "./play/EngineerDrawer.tsx";
import { LearningDrawerBridge } from "./play/LearningDrawerBridge.tsx";
import { MapOverviewPanel } from "./play/MapOverviewPanel.tsx";
import { MoveSetInspectorBar } from "./play/MoveSetInspectorBar.tsx";
import { ScoreStandDrawer } from "./play/ScoreStandDrawer.tsx";
import { StageBlockingBar } from "./play/StageBlockingBar.tsx";
import { usePlayStudioSession } from "./play/usePlayStudioSession.ts";
import { MobileVirtualThumbstick } from "./PlayMapRadarAndThumbstick.tsx";
import { LineArtDirectorOverlay } from "./studio/LineArtDirectorOverlay.tsx";

export function PlayStudioPage() {
  const session = usePlayStudioSession();
  const gpu = session.hud.gpuStatus;

  return (
    <div
      data-testid="play-studio-page"
      className="relative h-screen w-screen overflow-hidden bg-[#100b0e] text-[#F4EFE6] select-none touch-none"
    >
      <PlayStageCanvas />
      <LineArtDirectorOverlay
        hud={session.hud}
        visible={session.guidesVisible && !session.hideHudForCapture}
      />

      {gpu?.ok === false && (
        <div
          data-testid="renderer-error-banner"
          className="absolute inset-0 z-50 flex items-center justify-center bg-[#100b0e]/95 p-6"
        >
          <div className="max-w-lg rounded-xl border border-[#D9A75C]/60 bg-[#181412] p-6 shadow-2xl">
            <div className="text-xs font-bold tracking-wider text-[#F6D38E] uppercase">
              Studio 404 · Stage Renderer Error
            </div>
            <p className="mt-2 text-sm text-[#D8CFC2]">
              {gpu.reason ?? "Three.js WebGL2 renderer initialization failed."}
            </p>
          </div>
        </div>
      )}

      {!session.hideHudForCapture && (
        <>
          <CueBoxConsoleBar session={session} />
          <EngineerDrawer session={session} />
          <LearningDrawerBridge
            open={session.shaderInspectorOpen && session.hud.phase !== "MapOverview"}
            onClose={() => session.setShaderInspectorOpen(false)}
            hud={session.hud}
          />
          <ScoreStandDrawer
            open={session.sheetOpen}
            onClose={() => session.setSheetOpen(false)}
            hud={session.hud}
          />
          <StageBlockingBar hud={session.hud} />
          <MoveSetInspectorBar hud={session.hud} />
          <MapOverviewPanel session={session} />
          <MobileVirtualThumbstick />
        </>
      )}
    </div>
  );
}
