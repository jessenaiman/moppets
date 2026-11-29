/**
 * Single-Line Vintage Studio Header (Unified `Theater | Studio & MIDI` switcher + Song Picker +
 * New Song + Lyrics Mode + Stage World + Camera + MIDI + Keys Switch + Views Menu).
 */
import { useEffect, useState } from "react";
import { BookOpen, ChevronDown, ExternalLink, Film, Music2, Plus, Subtitles, Tv, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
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
import { useMoppet } from "../../choir/store.ts";
import {
  useStageView,
  type AppViewMode,
  type StageCameraPreset,
  type StageCaptionMode,
} from "../../stage/stageViewStore.ts";
import { STAGE_WORLD_LIST, type StageWorldId } from "../../stage/stageWorlds.ts";
import { MidiConnectButton } from "../ChimeraMidiKeys.tsx";
import { NewRehearsal } from "../NewRehearsal.tsx";
import { SongCommandPicker } from "../SongCommandPicker.tsx";
import { VintageToggleSwitch } from "./VintageKnobs.tsx";

const CAMERA_OPTIONS: readonly { id: StageCameraPreset; label: string }[] = [
  { id: "authored", label: "Auto" },
  { id: "wide", label: "Wide" },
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
  onOpenStoryboard,
  recordingClip,
  exportingFullSong,
  onToggleRecordClip,
  onExportFullSong,
  onDownloadSrt,
  onSwitchView,
  canRecord,
  readerMode = false,
}: {
  readonly keyboardOpen: boolean;
  readonly onToggleKeyboard: (next: boolean) => void;
  readonly onOpenBibleAudit: () => void;
  readonly onOpenStoryboard: () => void;
  readonly recordingClip?: boolean;
  readonly exportingFullSong?: boolean;
  readonly onToggleRecordClip?: () => void;
  readonly onExportFullSong?: () => void;
  readonly onDownloadSrt?: () => void;
  readonly onSwitchView?: (view: AppViewMode) => void;
  readonly canRecord?: boolean;
  readonly readerMode?: boolean;
}) {
  const lesson = useMoppet((s) => s.lesson);
  const world = useAudio((s) => s.world);
  const setWorld = useAudio((s) => s.setWorld);
  const cameraMode = useStageView((s) => s.cameraMode);
  const setCameraMode = useStageView((s) => s.setCameraMode);
  const captionMode = useStageView((s) => s.captionMode);
  const setCaptionMode = useStageView((s) => s.setCaptionMode);

  const [newOpen, setNewOpen] = useState(false);
  const [viewsOpen, setViewsOpen] = useState(false);

  useEffect(() => {
    setNewOpen(false);
  }, [lesson]);

  return (
    <header className="border-b border-[#2E2B26] bg-[#181614] px-3 py-2">
      <div className="mx-auto flex w-full max-w-[1600px] flex-wrap items-center justify-between gap-2">
        {/* Left: Unified View Switcher (or Reader Nameplate) + Song Picker + New Draft */}
        <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2">
          {readerMode ? (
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
          ) : (
            <div
              role="tablist"
              aria-label="Workspace view"
              className="inline-flex items-center rounded-lg border border-[#443C30] bg-[#121110] p-0.5"
            >
              <button
                type="button"
                role="tab"
                aria-selected="false"
                data-testid="view-tab-theater"
                onClick={() => onSwitchView?.("theater")}
                className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[#C9C1B3] hover:text-[#F4EFE6] cursor-pointer"
              >
                <Tv className="size-3.5" />
                Theater
              </button>
              <button
                type="button"
                role="tab"
                aria-selected="true"
                data-testid="view-tab-studio"
                onClick={() => onSwitchView?.("studio")}
                className="inline-flex items-center gap-1.5 rounded-md bg-[#D9A75C] px-2.5 py-1.5 text-xs font-bold text-[#140F0D] shadow-sm cursor-pointer"
              >
                <Music2 className="size-3.5" />
                Studio &amp; MIDI
              </button>
            </div>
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

          <MidiConnectButton />

          <VintageToggleSwitch
            label="Keys"
            checked={keyboardOpen}
            onCheckedChange={onToggleKeyboard}
            testId="toggle-keys-button"
          />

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
                    <button
                      type="button"
                      onClick={() => {
                        setViewsOpen(false);
                        onSwitchView?.("theater");
                      }}
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-left text-[#F4EFE6] hover:bg-[#24211D] cursor-pointer"
                    >
                      <span className="inline-flex items-center gap-1.5">
                        <Tv className="size-3.5 text-[#D9A75C]" />
                        Switch to Theater
                      </span>
                    </button>
                    <a
                      href="?cast"
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>Cast Bibles</span>
                      <ExternalLink className="size-3.5 text-[#B7AEA0]" />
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
                    <a
                      href={`?songbook=${encodeURIComponent(lesson)}`}
                      className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#F4EFE6] no-underline hover:bg-[#24211D]"
                    >
                      <span>Songbook</span>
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
                  <a
                    href="https://www.youtube.com/channel/UChJbuXeY6rdxaq4UfllTeKg"
                    target="_blank"
                    rel="noreferrer"
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-[#D9A75C] no-underline hover:bg-[#24211D]"
                  >
                    <span>Studio 404 YouTube</span>
                    <ExternalLink className="size-3.5 text-[#D9A75C]" />
                  </a>
                )}
                <div className="my-1 border-t border-[#2E2B26]" />
                <button
                  type="button"
                  onClick={() => {
                    setViewsOpen(false);
                    onOpenStoryboard();
                  }}
                  className="flex items-center justify-between rounded-md px-2.5 py-2 text-left text-[#F4EFE6] hover:bg-[#24211D] cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5">
                    <BookOpen className="size-3.5 text-[#D9A75C]" />
                    Storyboard Drawer
                  </span>
                </button>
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
                {canRecord && onExportFullSong && (
                  <button
                    type="button"
                    data-testid="export-full-song-button"
                    onClick={() => {
                      setViewsOpen(false);
                      onExportFullSong();
                    }}
                    className="flex items-center justify-between rounded-md px-2.5 py-2 text-left font-semibold text-[#D9A75C] hover:bg-[#24211D] cursor-pointer"
                  >
                    <span className="inline-flex items-center gap-1.5">
                      <Film className="size-3.5" />
                      {exportingFullSong ? "Stop & Save 1080p" : "Export Full Song (1080p)"}
                    </span>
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
