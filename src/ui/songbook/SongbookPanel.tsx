/**
 * Lightweight Storyboard Drawer Panel (`SongbookPanel`) decoupled from `LiveStage3D` / `three`
 * so both the full 3D Studio and the lightweight Vercel Reader can open Storyboard sheets cleanly.
 */
import { useMemo } from "react";
import { BookOpen, ExternalLink, Printer } from "lucide-react";
import { useAudio } from "../../audio/audio.ts";
import type { CinemaShotPreset, Piece } from "../../choir/music.ts";
import { compileIllustratedSongbook } from "../../choir/songbookStoryboard.ts";
import { LEAD_IN } from "../../choir/timeline.ts";
import {
  defaultMoodForSection,
  useStageDirector,
  type StageLightingMood,
} from "../../stage/stageDirectorStore.ts";
import type { StageWorldId } from "../../stage/stageWorlds.ts";
import {
  captureStageSnapshot,
  CopyPromptButton,
  fmtTime,
  sanitizeDisplayPath,
  SceneVariableStageControls,
  StoryboardImg,
} from "./StoryboardSceneCard.tsx";

export function SongbookPanel({
  lessonId,
  piece,
  onSeekStageSec,
  readerMode = false,
}: {
  lessonId: string;
  piece: Piece;
  onSeekStageSec: (stageSec: number) => void;
  readerMode?: boolean;
}) {
  const spec = useMemo(() => compileIllustratedSongbook(lessonId), [lessonId, piece.title, piece.beats]);
  const captures = useStageDirector((s) => s.captures);

  return (
    <div className="songbook-reader min-h-0 h-full overflow-y-auto bg-[#f7f2e8] text-[#1c1410] [scrollbar-width:thin]">
      <div className="flex flex-col gap-3 p-3 pb-6">
        <div className="rounded-xl border border-[#d5c6af] bg-[#faf7f1] p-3 flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <BookOpen className="size-3.5 text-[#8c6438]" />
                <span className="text-[10px] font-mono uppercase tracking-wider text-[#7a6148]">
                  {spec.isPilot ? `Pilot ${spec.pilotArchetype} Storyboard` : "Songbook + Storyboard"}
                </span>
              </div>
              <h3 className="m-0 font-serif text-base font-bold text-[#1c1410]">{spec.title}</h3>
            </div>
            {!readerMode && (
              <a
                data-sb-tone="dark"
                href={spec.songbookUrl}
                className="inline-flex items-center gap-1 rounded-lg bg-[#1c1410] px-2.5 py-1 text-[11px] font-semibold text-[#faf7f1] hover:bg-[#33241c]"
              >
                Full Reader
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>
          <p className="m-0 text-xs text-[#544232]">{spec.about}</p>
          <div className="flex flex-wrap gap-1 font-mono text-[10px]">
            <span className="rounded bg-[#efe6d6] px-1.5 py-0.5 text-[#493728]">{spec.keyLabel}</span>
            <span className="rounded bg-[#efe6d6] px-1.5 py-0.5 text-[#493728]">{spec.bpm} BPM</span>
            <span className="rounded bg-[#efe6d6] px-1.5 py-0.5 text-[#493728]">{spec.meterLabel}</span>
            <span className="rounded bg-[#efe6d6] px-1.5 py-0.5 text-[#493728]">{fmtTime(spec.durationSec)}</span>
          </div>
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <button
              type="button"
              data-sb-tone="light"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1 rounded border border-[#8c6438] bg-[#fffaf0] px-2 py-1 text-[11px] font-semibold text-[#613f1a] hover:bg-[#f2e6d0] cursor-pointer"
            >
              <Printer className="size-3" />
              Print / Save PDF
            </button>
            {spec.designcraftPath && (
              <CopyPromptButton text={sanitizeDisplayPath(spec.designcraftPath)} label="Copy .designcraft" />
            )}
          </div>
        </div>

        <div className="rounded-xl border border-[#d5c6af] bg-[#faf7f1] p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold uppercase tracking-wider text-[#6e5641]">
              Connected Bibles ({spec.castRefs.length} Cast + Set)
            </span>
            <CopyPromptButton text={spec.masterLookPrompt} label="Copy Look Prompt" />
          </div>
          <div className="grid grid-cols-1 gap-1.5">
            {spec.castRefs.map((c) => (
              <div key={c.castId} className="flex items-center gap-2 rounded-lg border border-[#dfd2be] bg-white p-1.5">
                <StoryboardImg
                  src={c.bibleHeroUrl}
                  alt={c.displayName}
                  fallbackText={c.displayName.slice(0, 2).toUpperCase()}
                  className="size-10 shrink-0 rounded bg-[#18110d] object-contain p-0.5"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-[#1c1410]">
                    <span>{c.displayName}</span>
                    <span className="font-mono text-[10px] font-normal text-[#6f5a46]">{c.heightDu} DU</span>
                  </div>
                  <p className="m-0 truncate text-[10px] text-[#5e4b3a]">{c.usageInPiece}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {spec.scenes.map((sc) => {
          const cap = captures[`${spec.id}:${sc.index}`];
          const strip = cap?.frames.some(Boolean) ? cap.frames : sc.stripFrameUrls;
          return (
            <div key={sc.code} className="rounded-xl border border-[#d5c6af] bg-[#faf7f1] p-2.5 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <span className="rounded bg-[#1c1410] px-1.5 py-0.5 font-mono text-[10px] font-bold text-white">
                    {sc.code}
                  </span>
                  <span className="font-serif text-sm font-bold">{sc.title}</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {!readerMode && (
                    <button
                      type="button"
                      data-sb-tone="light"
                      onClick={() => {
                        const director = useStageDirector.getState();
                        const existing = director.overrides[`${spec.id}:${sc.index}`];
                        const targetWorld: StageWorldId = existing?.worldId ?? useAudio.getState().world;
                        const targetMood: StageLightingMood =
                          existing?.mood && existing.mood !== "auto"
                            ? existing.mood
                            : defaultMoodForSection(sc.title, spec.castRefs.length);
                        const targetCam: CinemaShotPreset = existing?.cameraPreset ?? sc.cameraPreset;
                        useAudio.getState().setWorld(targetWorld);
                        director.setVariableStageEnabled(true);
                        director.setSceneOverride(spec.id, sc.index, {
                          worldId: targetWorld,
                          mood: targetMood,
                          cameraPreset: targetCam,
                        });
                        director.setPreviewSceneKey(`${spec.id}:${sc.index}`);
                        onSeekStageSec(Math.max(0, sc.startSec - LEAD_IN));
                        window.setTimeout(() => {
                          const snap = captureStageSnapshot();
                          if (snap) {
                            useStageDirector.getState().setSceneCapture(spec.id, sc.index, {
                              heroUrl: snap,
                              frames: [snap, snap, snap, snap],
                              capturedAtMs: Date.now(),
                            });
                          }
                        }, 220);
                      }}
                      className="rounded border border-[#8c6438] bg-[#fffaf0] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#5a3d20] hover:bg-[#f2e5cf] cursor-pointer"
                    >
                      Snap 3D
                    </button>
                  )}
                  <button
                    type="button"
                    data-sb-tone="teal"
                    onClick={() => {
                      const director = useStageDirector.getState();
                      director.setVariableStageEnabled(true);
                      director.setPreviewSceneKey(`${spec.id}:${sc.index}`);
                      onSeekStageSec(Math.max(0, sc.startSec - LEAD_IN));
                    }}
                    className="rounded bg-[#203832] px-2 py-0.5 font-mono text-[10px] font-semibold text-white hover:bg-[#2c4f46] cursor-pointer"
                  >
                    Seek {fmtTime(sc.startSec)}
                  </button>
                </div>
              </div>
              {!readerMode && (
                <SceneVariableStageControls
                  songId={spec.id}
                  sceneIndex={sc.index}
                  compact
                  onChanged={() => onSeekStageSec(Math.max(0, sc.startSec - LEAD_IN))}
                />
              )}
              {strip && (
                <div className="grid grid-cols-4 gap-1">
                  {strip.map((u, idx) =>
                    u ? (
                      <button
                        key={`${sc.code}-${idx}`}
                        type="button"
                        onClick={() => onSeekStageSec(Math.max(0, sc.stripTimestampsSec[idx]! - LEAD_IN))}
                        className="overflow-hidden rounded border border-[#ccbda6] cursor-pointer"
                      >
                        <StoryboardImg
                          src={u}
                          alt={`${sc.code} f${idx + 1}`}
                          fallbackText={`F${idx + 1}`}
                          className="aspect-video w-full object-cover"
                        />
                      </button>
                    ) : null,
                  )}
                </div>
              )}
              <div className="rounded border border-[#e3d7c4] bg-white p-2 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-[#8c432b]">Image Prompt</span>
                  <CopyPromptButton text={sc.imagePrompt} />
                </div>
                <p className="m-0 text-[11px] leading-snug text-[#2d2119]">{sc.imagePrompt}</p>
              </div>
              <div className="rounded border border-[#e3d7c4] bg-white p-2 flex flex-col gap-1">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase text-[#097364]">I2V Motion Prompt</span>
                  <CopyPromptButton text={sc.motionPrompt} />
                </div>
                <p className="m-0 text-[11px] leading-snug text-[#2d2119]">{sc.motionPrompt}</p>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
