/** Shared controls for the stage, score and MIDI keyboard. */
import { useEffect, useState } from "react";
import { ChevronDown, ExternalLink, Film, MessageSquareHeart, Plus, Subtitles, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAudio } from "../../audio/audio.ts";
import { useMoppet } from "../choirStores.ts";
import {
  useStageView,
  type StageCameraPreset,
  type StageCaptionMode,
} from "../../stage/stageViewStore.ts";
import { STAGE_WORLD_LIST, type StageWorldId } from "../../stage/stageWorlds.ts";
import { useStageWorld } from "../../stage/stageWorldStore.ts";
import { MidiConnectButton } from "../ChimeraMidiKeys.tsx";
import { NewRehearsal } from "../NewRehearsal.tsx";
import { SongCommandPicker } from "../SongCommandPicker.tsx";
import { VintageToggleSwitch } from "./VintageKnobs.tsx";

const CAMERA_OPTIONS: readonly { id: StageCameraPreset; label: string }[] = [
  { id: "authored", label: "Auto" },
  { id: "wide", label: "Wide" },
  { id: "medium", label: "Medium" },
  { id: "closeup", label: "Close" },
  { id: "low-angle", label: "Low" },
];

const CAPTION_OPTIONS: readonly { id: StageCaptionMode; label: string }[] = [
  { id: "bubbles", label: "Bubbles" },
  { id: "subtitles", label: "Subtitles" },
  { id: "off", label: "Off" },
];

export function VintageConsoleHeader({
  keyboardOpen,
  onToggleKeyboard,
  onOpenBibleAudit,
  onOpenSongReview,
  hasSongReview = false,
  recordingClip,
  onToggleRecordClip,
  onDownloadSrt,
  scoreOpen,
  onToggleScore,
  canRecord,
  readerMode = false,
}: {
  readonly keyboardOpen: boolean;
  readonly onToggleKeyboard: (next: boolean) => void;
  readonly onOpenBibleAudit: () => void;
  readonly onOpenSongReview?: () => void;
  readonly hasSongReview?: boolean;
  readonly recordingClip?: boolean;
  readonly onToggleRecordClip?: () => void;
  readonly onDownloadSrt?: () => void;
  readonly scoreOpen: boolean;
  readonly onToggleScore: (next: boolean) => void;
  readonly canRecord?: boolean;
  readonly readerMode?: boolean;
}) {
  const lesson = useMoppet((s) => s.lesson);
  const world = useStageWorld((s) => s.world);
  const setWorld = useStageWorld((s) => s.setWorld);
  const cameraMode = useStageView((s) => s.cameraMode);
  const setCameraMode = useStageView((s) => s.setCameraMode);
  const captionMode = useStageView((s) => s.captionMode);
  const setCaptionMode = useStageView((s) => s.setCaptionMode);
  const capturedStage = useStageView((s) => s.capturedStage);
  const setCapturedStage = useStageView((s) => s.setCapturedStage);

  const titleCards = useStageView(s => s.titleCardsEnabled);
  const [newOpen, setNewOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);

  useEffect(() => {
    setNewOpen(false);
  }, [lesson]);

  return (
    <header className="border-b border-[#2E2B26] bg-[#181614] px-3 py-2">
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {readerMode ? (
            <>
              <a
                href={`?act=${encodeURIComponent(lesson)}`}
                className="flex items-center gap-2 rounded-lg border border-[#443C30] bg-[#121110] px-2.5 py-1.5 text-[#F4EFE6] no-underline hover:border-[#D9A75C]"
              >
                <span className="size-2 rounded-full bg-[#D9A75C]" aria-hidden="true" />
                <span className="text-sm font-bold tracking-[0.14em] text-[#F4EFE6]">STUDIO 404</span>
                <span className="rounded bg-[#26211A] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#D9A75C]">
                  READER
                </span>
              </a>
              <a
                href="?review"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#3B362E] bg-[#1E1C19] px-2.5 py-1.5 text-xs font-semibold text-[#D9A75C] no-underline hover:border-[#D9A75C] hover:bg-[#26231E]"
              >
                <Film className="size-3.5" />
                Review Cuts
              </a>
            </>
          ) : (
            <>
              <div
                data-testid="stage-editor-badge"
                className="flex items-center gap-1.5 rounded-lg border border-[#3B362E] bg-[#121110] px-2.5 py-1.5"
              >
                <span className="size-2 rounded-full bg-[#D9A75C]" aria-hidden="true" />
                <span className="text-xs font-bold tracking-[0.12em] text-[#F4EFE6]">STUDIO 404</span>
                <span className="rounded bg-[#26211A] px-1.5 py-0.5 font-mono text-[10px] font-semibold tracking-wider text-[#D9A75C]">
                  STAGE EDITOR
                </span>
              </div>
              <a
                href={`?play&world=${encodeURIComponent(world)}${capturedStage && capturedStage.locationId === world ? `&stage=${encodeURIComponent(capturedStage.id)}` : ""}`}
                data-testid="open-play-map-scout"
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#2C473C] bg-[#12211B] px-2.5 py-1.5 text-xs font-semibold text-[#6BFF9C] no-underline hover:border-[#6BFF9C] hover:bg-[#172B23]"
              >
                3D Map Scout
              </a>
              {capturedStage && capturedStage.locationId === world && (
                <button
                  type="button"
                  data-testid="captured-stage-pill"
                  onClick={() => setCapturedStage(null)}
                  title="Custom map stage spot active — click to reset to default stage origin"
                  className="inline-flex items-center gap-1 rounded-lg border border-[#D9A75C]/60 bg-[#261E14] px-2 py-1 font-mono text-[11px] font-semibold text-[#FFE099] cursor-pointer hover:bg-[#332718]"
                >
                  {capturedStage.label} ×
                </button>
              )}
            </>
          )}

          <SongCommandPicker live compact variant="console" />

          <Dialog open={newOpen} onOpenChange={setNewOpen}>
            <DialogTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-9 border-[#3B362E] bg-[#1E1C19] text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] hover:bg-[#26231E] hover:text-[#F4EFE6]"
              >
                <Plus data-icon="inline-start" />
                New Song
              </Button>
            </DialogTrigger>
            <DialogContent className="border-[#3B362E] bg-[#181614] text-[#F4EFE6]">
              <DialogHeader>
                <DialogTitle className="text-[#F4EFE6]">Create New Song or Skit Draft</DialogTitle>
              </DialogHeader>
              <NewRehearsal />
            </DialogContent>
          </Dialog>
        </div>

        {/* Right: Lyrics Mode, World, Camera, MIDI, Keys Switch, Views */}
        <div className="flex flex-wrap items-center gap-2">
          {!readerMode && (
            <>
              <Select
                value={captionMode}
                onValueChange={(v) => setCaptionMode(v as StageCaptionMode)}
              >
                <SelectTrigger
                  aria-label="Lyrics display mode"
                  size="sm"
                  className="h-9 border-[#3B362E] bg-[#121110] text-xs font-semibold text-[#F4EFE6]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[#3B362E] bg-[#191714] text-[#F4EFE6]">
                  <SelectGroup>
                    {CAPTION_OPTIONS.map((opt) => (
                      <SelectItem key={opt.id} value={opt.id}>
                        Lyrics: {opt.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select value={world} onValueChange={(v) => setWorld(v as StageWorldId)}>
                <SelectTrigger
                  aria-label="Stage world"
                  size="sm"
                  className="h-9 border-[#3B362E] bg-[#121110] text-xs font-semibold text-[#F4EFE6]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[#3B362E] bg-[#191714] text-[#F4EFE6]">
                  <SelectGroup>
                    {STAGE_WORLD_LIST.map((w) => (
                      <SelectItem key={w.id} value={w.id}>
                        {w.shortLabel}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>

              <Select
                value={cameraMode}
                onValueChange={(v) => setCameraMode(v as StageCameraPreset)}
              >
                <SelectTrigger
                  aria-label="Stage camera"
                  size="sm"
                  className="h-9 border-[#3B362E] bg-[#121110] text-xs font-semibold text-[#F4EFE6]"
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="border-[#3B362E] bg-[#191714] text-[#F4EFE6]">
                  <SelectGroup>
                    {CAMERA_OPTIONS.map((cam) => (
                      <SelectItem key={cam.id} value={cam.id}>
                        Cam: {cam.label}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </>
          )}

          <MidiConnectButton onConnect={() => onToggleKeyboard(true)} />

          {!readerMode && <VintageToggleSwitch label="Score" checked={scoreOpen} onCheckedChange={onToggleScore} />}
          <VintageToggleSwitch
            label="Keys"
            checked={keyboardOpen}
            onCheckedChange={onToggleKeyboard}
            testId="toggle-keys-button"
          />

          {onOpenSongReview && (
            <Tooltip>
              <TooltipTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon-sm"
                  data-testid="open-song-review"
                  aria-label="Open song review and feedback"
                  onClick={onOpenSongReview}
                  className="relative h-9 w-9 border-[#3B362E] bg-[#1E1C19] text-[#D9A75C] hover:border-[#D9A75C] hover:bg-[#26231E] hover:text-[#F5C56B] cursor-pointer"
                >
                  <MessageSquareHeart className="size-4" />
                  {hasSongReview ? (
                    <span
                      aria-hidden="true"
                      className="absolute top-1.5 right-1.5 size-1.5 rounded-full bg-[#34D399] shadow-[0_0_6px_#34D399]"
                    />
                  ) : null}
                </Button>
              </TooltipTrigger>
              <TooltipContent>Song review &amp; feedback</TooltipContent>
            </Tooltip>
          )}

          <Popover open={viewsOpen} onOpenChange={setViewsOpen}>
            <PopoverTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="studio-menu-trigger"
                className="h-9 border-[#3B362E] bg-[#1E1C19] text-xs font-semibold text-[#F4EFE6] hover:border-[#D9A75C] hover:bg-[#26231E] hover:text-[#F4EFE6]"
              >
                Views
                <ChevronDown data-icon="inline-end" />
              </Button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              className="w-60 border-[#3B362E] bg-[#181614] p-1.5 text-[#F4EFE6] shadow-xl"
            >
              <div className="flex flex-col gap-0.5 text-xs">
                {!readerMode && (
                  <>
                    <a
                      href={`?play&world=${encodeURIComponent(world)}`}
                      className="flex items-center justify-between rounded-md px-2.5 py-2 font-semibold text-[#6BFF9C] no-underline hover:bg-[#24211D]"
                    >
                      <span>3D Map Scout (?play)</span>
                      <ExternalLink className="size-3.5 text-[#6BFF9C]" />
                    </a>
                    <a
                      href="?cast"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>Cast Bibles</span>
                      <ExternalLink className="size-3.5 text-[#B7AEA0]" />
                    </a>
                    <a
                      href="?inspector"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>3D Inspector</span>
                      <ExternalLink className="size-3.5 text-[#D9A75C]" />
                    </a>
                    <a
                      href="?scale"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>Size Chart</span>
                      <ExternalLink className="size-3.5 text-[#B7AEA0]" />
                    </a>
                    <a
                      href="?kids"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>Kids Farm</span>
                      <ExternalLink className="size-3.5 text-[#B7AEA0]" />
                    </a>
                  </>
                )}
                <a
                  href="?chimera"
                  className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                >
                  <span>CHIMERA Synth</span>
                  <ExternalLink className="size-3.5 text-[#B7AEA0]" />
                </a>
                {!readerMode ? (
                  <>
                    <a
                      href="/rig.html"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>3D Rig</span>
                      <ExternalLink className="size-3.5 text-[#B7AEA0]" />
                    </a>
                    <a
                      href={`/reader.html?act=${encodeURIComponent(lesson)}`}
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#D9A75C] no-underline hover:bg-[#24211D]"
                    >
                      <span>YouTube Score Reader</span>
                      <ExternalLink className="size-3.5 text-[#D9A75C]" />
                    </a>
                  </>
                ) : (
                  <>
                    <a
                      href="?review"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#D9A75C] no-underline hover:bg-[#24211D]"
                    >
                      <span>Review Screening</span>
                      <ExternalLink className="size-3.5 text-[#D9A75C]" />
                    </a>
                    <a
                      href="https://www.youtube.com/channel/UChJbuXeY6rdxaq4UfllTeKg"
                      target="_blank"
                      rel="noreferrer"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#D9A75C] no-underline hover:bg-[#24211D]"
                    >
                      <span>Studio 404 YouTube</span>
                      <ExternalLink className="size-3.5 text-[#D9A75C]" />
                    </a>
                  </>
                )}
                <div className="my-1 border-t border-[#2E2B26]" />
                {!readerMode && (
                  <button
                    type="button"
                    data-testid="menu-sheet-only"
                    onClick={() => {
                      const s = useStageView.getState();
                      s.setSheetOnly(!s.sheetOnly);
                      setViewsOpen(false);
                    }}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-left text-[#34D399] hover:bg-[#24211D] cursor-pointer"
                  >
                    <span>{useStageView.getState().sheetOnly ? "Exit Sheet-Only Mode" : "Sheet-Only Mode (No 3D)"}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="toggle-bible-audit"
                  onClick={() => {
                    setViewsOpen(false);
                    onOpenBibleAudit();
                  }}
                  className="flex items-center justify-between rounded-md px-2.5 py-2 text-left text-[#F4EFE6] hover:bg-[#24211D] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="size-3.5 text-[#34D399]" />
                    Cast Bible Audit
                  </span>
                </button>
                {!readerMode && canRecord && (
                  <button type="button" aria-pressed={titleCards} disabled={recordingClip}
                    onClick={() => useStageView.getState().setTitleCardsEnabled(!titleCards)}
                    className="rounded-md px-2.5 py-2 text-left text-[#F4EFE6] hover:bg-[#24211D]">
                    Title cards {titleCards ? "on" : "off"}
                  </button>
                )}
                {canRecord && onToggleRecordClip && (
                  <button
                    type="button"
                    data-testid="record-clip-button"
                    onClick={() => {
                      setViewsOpen(false);
                      onToggleRecordClip();
                    }}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-left font-semibold text-[#F4EFE6] hover:bg-[#24211D] cursor-pointer"
                  >
                    <span>{recordingClip ? "Save Video Clip" : "Record Video Clip"}</span>
                  </button>
                )}
                {!readerMode && onDownloadSrt && (
                  <button
                    type="button"
                    data-testid="download-srt-button"
                    onClick={() => {
                      setViewsOpen(false);
                      onDownloadSrt();
                    }}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-left text-[#F4EFE6] hover:bg-[#24211D] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Subtitles className="size-3.5 text-[#38CFFF]" />
                      Download .SRT Captions
                    </span>
                  </button>
                )}
              </div>
            </PopoverContent>
          </Popover>
        </div>
      </div>
    </header>
  );
}
