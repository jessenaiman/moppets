/**
 * Studio 404 Cue-Box Hardware Strip (`moppet-choir-6rf` · Option B + `[H]`/`[Tab]` collapse).
 * Replaces 3 stacked top pill rows with one calm, tactile 6-bay bottom strip (~88% pure stage).
 */
import { useState } from "react";
import { Select, SelectContent, SelectGroup, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAudio } from "../../audio/audio.ts";
import { playPaperFoldRustle } from "../../audio/paperFoldSfx.ts";
import { exportWav, loadPiece } from "../../choir/ensemble.ts";
import { isEnsembleSong } from "../../choir/songCasting.ts";
import { moppetStore, resolveValidLesson } from "../../choir/store.ts";
import { playStudioController } from "../../play/playStudioController.ts";
import { useEnsemble } from "../choirStores.ts";
import { triggerSakugaDownbeat } from "../sakuga/sakugaCore.ts";
import { BrassFlipToggle, DualBarVuMeter, DymoRoomPlate, KnurledLensTurret, TierSwitchBar, TungstenDimmerStrip } from "./tactileControls.tsx";
import type { PlayStudioSession } from "./usePlayStudioSession.ts";

function resolveZoneDisplay(session: PlayStudioSession): { readonly code: string; readonly label: string } {
  const { hud, isStudio404Family, activeFarmZone, loc } = session;
  if (isStudio404Family && hud.locationId !== "s404-habitat-map" && hud.activeSpaceId) {
    return { code: hud.activeSpaceId, label: hud.activeSpaceName ?? loc.world.shortLabel };
  }
  if (activeFarmZone) return { code: activeFarmZone.id, label: activeFarmZone.name };
  return { code: loc.zoneCode, label: loc.world.shortLabel };
}

function CollapsedViewfinderOverlay({
  zone, rehearsing, onTogglePlay, onExpand,
}: {
  readonly zone: { readonly code: string; readonly label: string };
  readonly rehearsing: boolean;
  readonly onTogglePlay: (el: HTMLElement) => void;
  readonly onExpand: () => void;
}) {
  return (
    <>
      <div className="pointer-events-none fixed inset-4 z-20">
        <span className="absolute top-0 left-0 h-5 w-5 border-t border-l border-[#D9A75C]/45" />
        <span className="absolute top-0 right-0 h-5 w-5 border-t border-r border-[#D9A75C]/45" />
        <span className="absolute bottom-0 left-0 h-5 w-5 border-b border-l border-[#D9A75C]/45" />
        <span className="absolute right-0 bottom-0 h-5 w-5 border-b border-r border-[#D9A75C]/45" />
      </div>
      <div
        data-testid="hud-collapsed-pill"
        className="pointer-events-auto fixed bottom-3 left-1/2 z-30 flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#473E32] bg-[#141210]/90 px-2.5 py-1.5 shadow-2xl backdrop-blur-md"
      >
        <DymoRoomPlate code={zone.code} label={zone.label} />
        <button
          type="button" data-testid="btn-top-perform-toggle" aria-pressed={rehearsing}
          onClick={(e) => onTogglePlay(e.currentTarget)}
          className={`cursor-pointer rounded-full border px-3 py-1 text-xs font-bold ${
            rehearsing ? "border-[#FF9B42] bg-[#301D10] text-[#FFBE78]" : "border-[#6BFF9C]/80 bg-[#122D1E] text-[#6BFF9C]"
          }`}
        >
          {rehearsing ? "Stop" : "Play"}
        </button>
        <button
          type="button" data-testid="btn-expand-hud" onClick={onExpand} title="Restore Cue-Box Strip (H / Tab)"
          className="cursor-pointer rounded-full border border-[#3B362E] bg-[#1C1916] px-2.5 py-1 font-mono text-[11px] font-semibold text-[#FFE099] hover:border-[#D9A75C]"
        >
          HUD (H)
        </button>
      </div>
    </>
  );
}

export function CueBoxConsoleBar({ session }: { readonly session: PlayStudioSession }) {
  const { hud } = session;
  const zone = resolveZoneDisplay(session);
  const ensStatus = useEnsemble((s) => s.status);
  const ensTime = useEnsemble((s) => s.time);
  const ensDuration = useEnsemble((s) => s.duration);
  const ensMessage = useEnsemble((s) => s.message);
  const fmtSec = (sec: number) => `${Math.floor(sec / 60)}:${String(Math.floor(sec % 60)).padStart(2, "0")}`;
  const [wavBusy, setWavBusy] = useState(false);
  const handleSaveWav = async () => {
    if (wavBusy) return;
    setWavBusy(true);
    try {
      const lesson = resolveValidLesson(hud.activeSongId);
      const st = moppetStore.getState();
      if (st.lesson !== lesson) st.setLesson(lesson);
      loadPiece(moppetStore.getState().piece);
      const out = await exportWav(() => useAudio.getState().start());
      const blob = new Blob([out.bytes], { type: "audio/wav" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${hud.activeSongId}.wav`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
    } finally {
      setWavBusy(false);
    }
  };
  const togglePlay = (el: HTMLElement) => {
    triggerSakugaDownbeat(el, "#62F7FF");
    playStudioController.dispatch({ type: hud.rehearsingSong ? "stopStagePerformance" : "startStagePerformance" });
  };
  if (session.hudCollapsed) {
    return <CollapsedViewfinderOverlay zone={zone} rehearsing={hud.rehearsingSong} onTogglePlay={togglePlay} onExpand={() => session.setHudCollapsed(false)} />;
  }
  return (
    <div className="pointer-events-none fixed right-2 bottom-2 left-2 z-30 flex flex-col items-center gap-1.5 pb-[env(safe-area-inset-bottom)]">
      {session.storyboardNotice && (
        <div data-testid="storyboard-capture-status" className="pointer-events-auto rounded-lg border border-[#6BFF9C]/55 bg-[#112A1C]/95 px-2.5 py-1 text-[11px] font-semibold text-[#6BFF9C] shadow-lg">
          {session.storyboardNotice}
        </div>
      )}
      <div data-testid="cue-box-console-bar" className="pointer-events-auto flex max-w-full items-center gap-1.5 overflow-x-auto rounded-xl border border-[#463C2E] bg-[#141210]/92 px-2 py-1.5 shadow-2xl backdrop-blur-md">
        <DymoRoomPlate code={zone.code} label={zone.label} />
        <Select value={hud.activeSongId} onValueChange={(songId) => playStudioController.dispatch({ type: "setActiveSong", songId })}>
          <SelectTrigger data-testid="top-song-selector" aria-label="Select Active Show Song" size="sm" className="w-[7.2rem] shrink-0 sm:w-[9rem]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectGroup>
              {session.showSongs.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.song.title}{isEnsembleSong({ id: s.id, title: s.song.title, tab: s.tab, stage: s.song.stage }) ? " · Ensemble" : ""}
                </SelectItem>
              ))}
            </SelectGroup>
          </SelectContent>
        </Select>
        <button
          type="button" data-testid="btn-top-perform-toggle" aria-pressed={hud.rehearsingSong}
          onClick={(e) => togglePlay(e.currentTarget)} title="Play / Stop Song (Space)"
          className={`min-h-8 shrink-0 cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold ${
            hud.rehearsingSong ? "border-[#FF9B42] bg-[#301D10] text-[#FFBE78]" : "border-[#6BFF9C]/80 bg-[#122D1E] text-[#6BFF9C] hover:border-[#6BFF9C]"
          }`}
        >
          {hud.rehearsingSong ? "Stop" : "Play"}
        </button>
        <DualBarVuMeter rehearsing={hud.rehearsingSong} />
        {(hud.rehearsingSong || ensStatus !== "idle" || ensMessage) && (
          <span
            data-testid="chimera-playback-status"
            className="hidden shrink-0 rounded border border-[#3B362E] bg-[#1C1916] px-1.5 py-0.5 font-mono text-[10px] text-[#6BFF9C] sm:inline"
            title={ensMessage || ensStatus}
          >
            {ensStatus === "playing"
              ? `${fmtSec(ensTime)} / ${fmtSec(ensDuration)}`
              : ensStatus === "preparing" || ensStatus === "buffering" || ensStatus === "rendering"
                ? `${ensStatus}…`
                : ensMessage || ensStatus}
          </span>
        )}
        <button
          type="button" data-testid="btn-save-wav" disabled={wavBusy}
          onClick={() => void handleSaveWav()} title="Render & Download CHIMERA Audio (.wav)"
          className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-[#3B362E] bg-[#1C1916] px-2 py-1 text-xs font-semibold text-[#7EF0B1] hover:border-[#7EF0B1] disabled:opacity-50"
        >
          {wavBusy ? "WAV…" : "WAV"}
        </button>
        <button
          type="button" data-testid="btn-fold-flat"
          onClick={() => { playPaperFoldRustle(); playStudioController.dispatch({ type: "triggerPopUpFold" }); }}
          title="Fold / Pop-Up Studio 404 Paper Set (F)"
          className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-[#3B362E] bg-[#1C1916] px-2 py-1 text-xs font-semibold text-[#FFE099] hover:border-[#D9A75C]"
        >
          Fold (F)
        </button>
        <KnurledLensTurret activeStop={session.activeLensStop} onSelect={session.selectLensStop} />
        <TierSwitchBar mode={hud.rigMode} />
        <TungstenDimmerStrip preset={hud.cinemaLightingPreset} onSelect={(preset) => playStudioController.dispatch({ type: "setCinemaLightingPreset", preset })} />
        <div className="hidden items-center gap-1 sm:flex">
          <Select value={hud.leaderCastId} onValueChange={(castId) => playStudioController.dispatch({ type: "selectLeader", castId })}>
            <SelectTrigger data-testid="select-leader-cast" aria-label="Select Director Character" size="sm" className="w-[6.5rem]">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectGroup>
                {session.directorChoices.map((cid) => (
                  <SelectItem key={cid} value={cid} className="capitalize">{cid}</SelectItem>
                ))}
              </SelectGroup>
            </SelectContent>
          </Select>
          <BrassFlipToggle solo={hud.soloSubject} onToggle={() => playStudioController.dispatch({ type: "toggleSoloSubject" })} />
        </div>
        <button
          type="button" data-testid="btn-flow-previs-shutter" disabled={session.storyboardBusy}
          onClick={(e) => { triggerSakugaDownbeat(e.currentTarget, "#62F7FF"); session.runPrevisShutter(); }}
          title="Capture HUD-free 16:9 & 9:16 Pre-Vis PNGs + Flow 0e7f077e JSON (P)"
          className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-[#62F7FF]/70 bg-[#102630] px-2 py-1 text-xs font-semibold text-[#62F7FF] hover:border-[#62F7FF] disabled:opacity-50"
        >
          {session.storyboardBusy ? "…" : "Pre-Vis"}
        </button>
        <button
          type="button" data-testid="btn-cue-actors"
          onClick={(e) => { triggerSakugaDownbeat(e.currentTarget, "#7EF0B1"); playStudioController.dispatch({ type: "triggerActorCue" }); }}
          title="Cue Cast Pose (G)"
          className="hidden min-h-8 shrink-0 cursor-pointer rounded-lg border border-[#3B362E] bg-[#1C1916] px-2 py-1 text-xs font-semibold text-[#7EF0B1] hover:border-[#7EF0B1] sm:inline-flex sm:items-center"
        >
          Cue
        </button>
        <button
          type="button" data-testid="btn-map-overview"
          onClick={() => playStudioController.dispatch({ type: "toggleMapOverview" })} title="Zone Map (M)"
          className={`min-h-8 shrink-0 cursor-pointer rounded-lg border px-2 py-1 text-xs font-semibold ${
            hud.phase === "MapOverview" ? "border-[#62F7FF] bg-[#102833] text-[#62F7FF]" : "border-[#3B362E] bg-[#1C1916] text-[#F4EFE6] hover:border-[#D9A75C]"
          }`}
        >
          Map
        </button>
        <button
          type="button" data-testid="btn-toggle-learning-drawer" aria-expanded={session.engineerOpen}
          onClick={() => {
            if (hud.phase === "MapOverview") playStudioController.dispatch({ type: "toggleMapOverview" });
            session.setEngineerOpen((v) => !v);
          }}
          title="Engineer Drawer (L)"
          className={`min-h-8 shrink-0 cursor-pointer rounded-lg border px-2 py-1 text-xs font-semibold ${
            session.engineerOpen ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]" : "border-[#3B362E] bg-[#1C1916] text-[#FFE099] hover:border-[#D9A75C]"
          }`}
        >
          ⚙
        </button>
        <button
          type="button" data-testid="btn-collapse-hud" onClick={() => session.setHudCollapsed(true)} title="Clean Stage View (H / Tab)"
          className="min-h-8 shrink-0 cursor-pointer rounded-lg border border-[#3B362E] bg-[#1A1714] px-2 py-1 font-mono text-[11px] font-semibold text-[#B8AFA0] hover:border-[#D9A75C] hover:text-[#FFE099]"
        >
          H
        </button>
      </div>
    </div>
  );
}
