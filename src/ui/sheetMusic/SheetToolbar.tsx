import { useEffect, useRef, useState } from "react";
import { ChevronDown, Code2, Layers, LocateFixed, Moon, Printer, Sun } from "lucide-react";
import { IconExportCart, IconLoadTape, IconMusicStaff } from "../trackDesk/StudioIcons.tsx";
import type { Piece } from "../../choir/music.ts";
import { downloadPieceMidi, importMidiFromFile } from "../midiOut.ts";
import { pillCls, type SingerSpec } from "./types.ts";

interface SheetToolbarProps {
  piece: Piece;
  singerSpecs: readonly SingerSpec[];
  pieceHasBand: boolean;
  hasDrumsPart: boolean;
  viewTarget: string;
  setViewTarget: React.Dispatch<React.SetStateAction<string>>;
  layoutMode: "condensed" | "open";
  setLayoutMode: React.Dispatch<React.SetStateAction<"condensed" | "open">>;
  band: boolean;
  setBand: (on: boolean) => void;
  follow: boolean;
  toggleFollow: () => void;
  zoom: 80 | 100 | 125;
  setZoom: (z: 80 | 100 | 125) => void;
  surface: "paper" | "dark";
  setSurface: (s: "paper" | "dark") => void;
  editorOpen: boolean;
  toggleEditor: () => void;
  errorMsg: string | null;
  diagCount: number;
  selectedNoteSlot?: React.ReactNode;
  onSelectVoice: (id: string) => void;
  onExportEdition: (kind: "svg" | "print") => void;
}

function liftDarkText(hex: string): string {
  const clean = hex.replace("#", "");
  if (clean.length !== 6) return hex;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  if (lum >= 0.34) return hex;
  const mix = (c: number) => Math.min(255, Math.round(c + (244 - c) * 0.48));
  return `#${mix(r).toString(16).padStart(2, "0")}${mix(g).toString(16).padStart(2, "0")}${mix(b).toString(16).padStart(2, "0")}`;
}

function PartFilterBar(p: Pick<SheetToolbarProps, "singerSpecs" | "pieceHasBand" | "hasDrumsPart" | "viewTarget" | "setViewTarget" | "onSelectVoice">) {
  return (
    <div className="flex flex-wrap items-center gap-1.5 border-b border-[#342b22] bg-[#15110e] px-3 py-1.5 text-xs text-[#efe8da]">
      <button type="button" onClick={() => p.setViewTarget("conductor")} className={`rounded-md border px-2.5 py-0.5 text-xs font-semibold transition cursor-pointer ${p.viewTarget === "conductor" ? "border-[#38d49c]/75 bg-[#12261e] text-[#6be5b8]" : "border-[#413529] bg-[#120f0c] text-[#d8cdbc] hover:border-[#d9a453]"}`}>
        All Voices ({p.singerSpecs.length})
      </button>
      {p.singerSpecs.map((sp) => {
        const isolated = p.viewTarget === sp.id;
        const ink = liftDarkText(sp.dark);
        return (
          <button key={sp.id} type="button" data-testid={`part-pill-${sp.id}`} aria-pressed={isolated} onClick={() => { p.onSelectVoice(sp.id); p.setViewTarget((c) => (c === sp.id ? "conductor" : sp.id)); }} style={{ borderColor: isolated ? ink : "#3a3026", backgroundColor: isolated ? "#2a2117" : "#120f0c", color: ink }} className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold transition cursor-pointer ${p.viewTarget === "conductor" || isolated ? "" : "opacity-60 hover:opacity-100"}`}>
            <span className="size-2.5 rounded-full" style={{ backgroundColor: ink }} />
            <span>{sp.name}</span>
          </button>
        );
      })}
      {p.pieceHasBand && (
        <div className="ml-auto flex items-center gap-1">
          <button type="button" data-testid="part-pill-band" onClick={() => p.setViewTarget((c) => (c === "band" ? "conductor" : "band"))} className={pillCls(p.viewTarget === "band")}>Keys / Bass</button>
          {p.hasDrumsPart && <button type="button" data-testid="part-pill-drums" onClick={() => p.setViewTarget((c) => (c === "drums" ? "conductor" : "drums"))} className={pillCls(p.viewTarget === "drums")}>Drums</button>}
        </div>
      )}
    </div>
  );
}

function ExportMenuPopover(p: { piece: Piece; onImport: () => void; onExportEdition: (kind: "svg" | "print") => void }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open]);

  const itemCls = "flex w-full items-center gap-2 rounded-md px-2.5 py-1.5 text-left text-xs font-semibold text-[#dfd4c3] hover:bg-[#2a2117] hover:text-[#f0c16e] cursor-pointer";
  return (
    <div ref={wrapRef} className="relative @min-[760px]:hidden">
      <button type="button" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((v) => !v)} className={pillCls(open)}>
        <span>Export</span><ChevronDown className="size-3" />
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-[calc(100%+4px)] z-40 w-36 rounded-lg border border-[#564532] bg-[#181410] p-1 shadow-[0_12px_28px_rgba(0,0,0,0.65)]">
          <button type="button" role="menuitem" onClick={() => { downloadPieceMidi(p.piece); setOpen(false); }} className={itemCls}><IconExportCart className="size-3.5" /><span>.MID</span></button>
          <button type="button" role="menuitem" onClick={() => { p.onImport(); setOpen(false); }} className={itemCls}><IconLoadTape className="size-3.5" /><span>Load .MID</span></button>
          <button type="button" role="menuitem" onClick={() => { p.onExportEdition("svg"); setOpen(false); }} className={itemCls}><IconExportCart className="size-3.5" /><span>SVG</span></button>
          <button type="button" role="menuitem" onClick={() => { p.onExportEdition("print"); setOpen(false); }} className={itemCls}><Printer className="size-3.5" /><span>Print</span></button>
        </div>
      )}
    </div>
  );
}

function ScoreActionButtons(p: SheetToolbarProps) {
  const midiImportRef = useRef<HTMLInputElement | null>(null);
  const isPaper = p.surface === "paper";
  const notSkit = p.piece.kind !== "skit";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1">
      <span data-testid="vextab-diagnostics-badge" data-diagnostics={p.errorMsg ? 1 : p.diagCount} className={p.errorMsg ? "rounded bg-[#3A1D1D] px-1.5 py-0.5 font-mono text-[11px] text-[#FCA5A5]" : "sr-only"}>{p.errorMsg ? "error" : `${p.diagCount} diag`}</span>
      {notSkit && p.singerSpecs.length > 1 && p.viewTarget === "conductor" && (
        <button type="button" aria-pressed={p.layoutMode === "open"} onClick={() => p.setLayoutMode((m) => (m === "condensed" ? "open" : "condensed"))} className={pillCls(p.layoutMode === "open")}><Layers className="size-3.5" /> {p.layoutMode === "condensed" ? "Condensed" : "Open"}</button>
      )}
      {notSkit && p.pieceHasBand && p.viewTarget === "conductor" && (
        <button type="button" aria-pressed={p.band} onClick={() => p.setBand(!p.band)} className={pillCls(p.band)}>+ Band</button>
      )}
      {notSkit && (
        <>
          <button type="button" data-testid="score-follow-toggle" aria-pressed={p.follow} onClick={p.toggleFollow} className={pillCls(p.follow)}><LocateFixed className="size-3.5" /> Follow</button>
          <div className="inline-flex rounded-lg border border-[#413529] bg-[#0f0c09] p-0.5">
            {([80, 100, 125] as const).map((pct) => <button key={pct} type="button" onClick={() => p.setZoom(pct)} className={`h-6 rounded px-1.5 font-mono text-[11px] font-semibold transition cursor-pointer tabular-nums ${p.zoom === pct ? "bg-[#2a2219] text-[#f0c16e]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>{pct}%</button>)}
          </div>
        </>
      )}
      <div className="inline-flex rounded-lg border border-[#413529] bg-[#0f0c09] p-0.5">
        <button type="button" onClick={() => p.setSurface("paper")} className={`inline-flex h-6 items-center gap-1 rounded px-2 text-xs font-semibold transition cursor-pointer ${isPaper ? "bg-[#d9a453] text-[#1a1209]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}><Sun className="size-3" /> Paper</button>
        <button type="button" onClick={() => p.setSurface("dark")} className={`inline-flex h-6 items-center gap-1 rounded px-2 text-xs font-semibold transition cursor-pointer ${!isPaper ? "bg-[#2a2219] text-[#f4ecdd]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}><Moon className="size-3" /> Dark</button>
      </div>
      {notSkit && (
        <>
          <input ref={midiImportRef} type="file" accept=".mid,.midi,audio/midi" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void importMidiFromFile(f); e.target.value = ""; }} />
          <div className="hidden items-center gap-1 @min-[760px]:inline-flex">
            <button type="button" onClick={() => downloadPieceMidi(p.piece)} title="Export Standard MIDI (.mid)" className={pillCls(false)}><IconExportCart className="size-3.5" /> .MID</button>
            <button type="button" onClick={() => midiImportRef.current?.click()} title="Import Standard MIDI (.mid)" className={pillCls(false)}><IconLoadTape className="size-3.5" /> Load .MID</button>
            <button type="button" onClick={() => p.onExportEdition("svg")} title="Download SVG" className={pillCls(false)}><IconExportCart className="size-3.5" /> SVG</button>
            <button type="button" onClick={() => p.onExportEdition("print")} title="Print" aria-label="Print score" className={pillCls(false)}><Printer className="size-3.5" /></button>
          </div>
          <ExportMenuPopover piece={p.piece} onImport={() => midiImportRef.current?.click()} onExportEdition={p.onExportEdition} />
          <button type="button" data-testid="toggle-vextab-editor" aria-pressed={p.editorOpen} onClick={p.toggleEditor} className={pillCls(p.editorOpen)}><Code2 className="size-3.5" /> VexTab</button>
        </>
      )}
    </div>
  );
}

export function SheetToolbar(p: SheetToolbarProps) {
  const notSkit = p.piece.kind !== "skit";
  const meta = notSkit
    ? `${p.piece.key} ${p.piece.mode} · ${p.piece.meter || "4/4"} · ${Math.round(p.piece.bpm)} BPM · Drag notes ↕`
    : `Stage Play · ${p.piece.scenes?.length ?? 1} scene${(p.piece.scenes?.length ?? 1) === 1 ? "" : "s"}`;
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 border-b border-[#342b22] bg-[#1b1612] px-3 py-1.5">
        <div className="flex min-w-0 items-center gap-2">
          <IconMusicStaff className="size-4 shrink-0 text-[#d9a453]" />
          <span className="truncate font-mono text-[11px] font-medium text-[var(--desk-ink-muted)] tabular-nums">{meta}</span>
        </div>
        <ScoreActionButtons {...p} />
      </div>
      {notSkit && (p.selectedNoteSlot ? p.selectedNoteSlot : p.singerSpecs.length > 0 && <PartFilterBar {...p} />)}
    </>
  );
}
