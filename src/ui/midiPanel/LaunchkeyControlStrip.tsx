import { useRef } from "react";
import { ChevronDown } from "lucide-react";
import { IconDinMidi, IconExportCart, IconFloppySave, IconLoadTape } from "../trackDesk/StudioIcons.tsx";
import { GM_INSTRUMENT_PRESETS } from "../../audio/gmSynth.ts";
import { BUILTIN_GM_ID, type MidiOutputRoute } from "../../choir/controller.ts";
import type { LiveMode } from "../../choir/live.ts";
import { useController, useLive, useMoppet } from "../choirStores.ts";
import { downloadPieceMidi, importMidiFromFile } from "../midiOut.ts";
import { isLaunchkeyInputName } from "./launchkeyData.ts";

const OUTPUT_ROUTES: readonly { id: MidiOutputRoute; label: string }[] = [
  { id: "all", label: "All" },
  { id: "vocals", label: "Vocals" },
  { id: "band", label: "Band" },
];

const LIVE_MODES: readonly { id: LiveMode; label: string; hint: string }[] = [
  { id: "words", label: "Sing", hint: "Sing next syllable per key" },
  { id: "puppet", label: "Perf", hint: "Hold key & shape mouth" },
  { id: "edit", label: "Step", hint: "Write selected note pitch" },
  { id: "off", label: "Aud", hint: "Simple single-note audition" },
];

function MidiConnectionRow() {
  const midi = useController((s) => s.midi);
  const setMidi = useController((s) => s.setMidi);
  const isConnected = midi.status === "on";
  const isConnecting = midi.status === "connecting";
  const lkName = midi.inputs.find(isLaunchkeyInputName);
  const pillCls = isConnected
    ? "border-[#38d49c]/45 bg-[#12261e] text-[#6be5b8]"
    : midi.status === "denied" || midi.status === "unsupported"
      ? "border-[#e06046]/45 bg-[#2e1813] text-[#ffb4a3]"
      : "border-[#413529] bg-[#1e1914] text-[var(--desk-ink-faint)]";

  return (
    <div className="flex items-center justify-between gap-1.5">
      <div className="min-w-0">
        <div className="flex items-center gap-1.5">
          <IconDinMidi className={`size-3.5 shrink-0 ${isConnected ? "text-[#38d49c]" : "text-[var(--desk-ink-faint)]"}`} />
          <span className="truncate font-mono text-[10px] font-bold text-[#f4ecdd]">
            {lkName ? "Launchkey Mini MK3" : "Web MIDI"}
          </span>
          <span data-testid="midi-status-pill" className={`shrink-0 rounded border px-1 py-px font-mono text-[10px] font-bold uppercase leading-none ${pillCls}`}>
            {midi.status}
          </span>
        </div>
      </div>
      <button type="button" data-testid="midi-connect-btn" onClick={() => setMidi(!isConnected && !isConnecting)}
        className={`shrink-0 rounded-md px-2 py-1 font-mono text-[10px] font-bold transition cursor-pointer ${isConnected ? "bg-[#38d49c] text-[#061811] hover:bg-[#52e0ac]" : "border border-[#d9a453]/65 bg-[#241c13] text-[#f0c16e] hover:border-[#f0c16e]"}`}>
        {isConnected ? "Connected" : isConnecting ? "…" : "Connect"}
      </button>
    </div>
  );
}

function OutputRouteRow() {
  const midi = useController((s) => s.midi);
  const setMidiOutput = useController((s) => s.setMidiOutput);
  const setMidiOutputRoute = useController((s) => s.setMidiOutputRoute);
  return (
    <div className="flex items-center gap-1.5">
      <div className="desk-select-wrap min-w-0 flex-1">
        <select id="midi-output-select" data-testid="midi-output-select" aria-label="MIDI output" value={midi.selectedOutputId ?? ""}
          onChange={(e) => setMidiOutput(e.target.value || null)} className="desk-select py-1 pr-6 pl-2 text-[10px]">
          <option value={BUILTIN_GM_ID}>GM SoundFont (GS)</option>
          {midi.outputs.map((out) => <option key={out.id} value={out.id}>OUT · {out.name}</option>)}
          <option value="">Vocals Only</option>
        </select>
        <ChevronDown className="pointer-events-none absolute right-1.5 size-3 text-[var(--desk-ink-faint)]" aria-hidden="true" />
      </div>
      {midi.selectedOutputId && (
        <div className="inline-flex shrink-0 rounded-md border border-[#322920] bg-[#0e0b08] p-0.5">
          {OUTPUT_ROUTES.map((r) => (
            <button key={r.id} type="button" data-testid={`midi-route-${r.id}`} aria-pressed={midi.outputRoute === r.id}
              onClick={() => setMidiOutputRoute(r.id)}
              className={`rounded px-1 py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${midi.outputRoute === r.id ? "bg-[#2a2219] text-[#f0c16e]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>
              {r.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function TargetModeRow() {
  const playTarget = useController((s) => s.playTarget);
  const setPlayTarget = useController((s) => s.setPlayTarget);
  const liveMode = useLive((s) => s.mode);
  const setLiveMode = useLive((s) => s.setMode);
  return (
    <div className="flex items-center gap-1.5">
      <div className="inline-flex shrink-0 rounded-md border border-[#322920] bg-[#0e0b08] p-0.5">
        <button type="button" data-testid="play-target-voice" aria-pressed={playTarget === "voice"} onClick={() => setPlayTarget("voice")}
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold cursor-pointer ${playTarget === "voice" ? "bg-[#12261e] text-[#6be5b8]" : "text-[var(--desk-ink-faint)]"}`}>Voice</button>
        <button type="button" data-testid="play-target-gm" aria-pressed={playTarget === "gm"} onClick={() => setPlayTarget("gm")}
          className={`rounded px-1.5 py-0.5 font-mono text-[10px] font-bold cursor-pointer ${playTarget === "gm" ? "bg-[#2a2116] text-[#f0c16e]" : "text-[var(--desk-ink-faint)]"}`}>GM</button>
      </div>
      <div className="grid flex-1 grid-cols-4 gap-0.5 rounded-md border border-[#322920] bg-[#0e0b08] p-0.5">
        {LIVE_MODES.map((m) => (
          <button key={m.id} type="button" title={m.hint} aria-pressed={liveMode === m.id} onClick={() => void setLiveMode(m.id)}
            className={`rounded py-0.5 font-mono text-[10px] font-semibold cursor-pointer ${liveMode === m.id ? "bg-[#241c14] text-[#f0c16e]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>
            {m.label}
          </button>
        ))}
      </div>
    </div>
  );
}

function VoicePatchRow({ octaveOffset, setOctaveOffset }: { octaveOffset: number; setOctaveOffset: React.Dispatch<React.SetStateAction<number>> }) {
  const playTarget = useController((s) => s.playTarget);
  const gmPresetId = useController((s) => s.gmPresetId);
  const setGmPresetId = useController((s) => s.setGmPresetId);
  const voices = useMoppet((s) => s.voices);
  const selected = useMoppet((s) => s.selected);
  const selectVoice = useMoppet((s) => s.select);
  const mpe = useLive((s) => s.mpe);
  const setMpe = useLive((s) => s.setMpe);
  return (
    <div className="flex items-center gap-1.5">
      <div className="desk-select-wrap min-w-0 flex-1">
        {playTarget === "gm" ? (
          <select id="midi-gm-preset-select" data-testid="midi-gm-preset-select" aria-label="GM patch" value={gmPresetId}
            onChange={(e) => setGmPresetId(e.target.value)} className="desk-select py-1 pr-6 pl-2 text-[10px]">
            {GM_INSTRUMENT_PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
          </select>
        ) : (
          <select id="midi-voice-select" aria-label="Active voice" value={selected}
            onChange={(e) => selectVoice(Number(e.target.value))} className="desk-select py-1 pr-6 pl-2 text-[10px]">
            {voices.map((v, idx) => <option key={v.id} value={idx}>{v.name}</option>)}
          </select>
        )}
        <ChevronDown className="pointer-events-none absolute right-1.5 size-3 text-[var(--desk-ink-faint)]" aria-hidden="true" />
      </div>
      <div className="inline-flex shrink-0 items-center rounded-md border border-[#322920] bg-[#0e0b08]">
        <button type="button" aria-label="Octave down" onClick={() => setOctaveOffset((o) => Math.max(-2, o - 1))} className="px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--desk-ink-muted)] hover:text-[#f0c16e] cursor-pointer">−</button>
        <span className="font-mono text-[10px] font-semibold text-[#d8cdbc] tabular-nums">{octaveOffset >= 0 ? `+${octaveOffset}` : octaveOffset}</span>
        <button type="button" aria-label="Octave up" onClick={() => setOctaveOffset((o) => Math.min(2, o + 1))} className="px-1.5 py-0.5 font-mono text-[10px] font-bold text-[var(--desk-ink-muted)] hover:text-[#f0c16e] cursor-pointer">+</button>
      </div>
      <button type="button" aria-pressed={mpe} onClick={() => setMpe(!mpe)} title="Toggle MPE expression"
        className={`shrink-0 rounded-md border px-1.5 py-1 font-mono text-[10px] font-bold cursor-pointer ${mpe ? "border-[#d9a453]/70 bg-[#2a2116] text-[#f0c16e]" : "border-[#322920] bg-[#0e0b08] text-[var(--desk-ink-faint)]"}`}>MPE</button>
    </div>
  );
}

export function LaunchkeyControlStrip({ octaveOffset, setOctaveOffset }: { octaveOffset: number; setOctaveOffset: React.Dispatch<React.SetStateAction<number>> }) {
  const fileRef = useRef<HTMLInputElement | null>(null);
  const piece = useMoppet((s) => s.piece);
  const saveSongFile = useMoppet((s) => s.saveSongFile);
  return (
    <div className="flex w-[240px] shrink-0 flex-col justify-between gap-1.5 border-r border-[#342b22] pr-2 xl:w-[272px] xl:pr-2.5">
      <MidiConnectionRow />
      <OutputRouteRow />
      <TargetModeRow />
      <VoicePatchRow octaveOffset={octaveOffset} setOctaveOffset={setOctaveOffset} />
      <div className="flex items-center gap-1 pt-0.5">
        <button type="button" onClick={() => void saveSongFile()} title="Save .song file"
          className="inline-flex h-6 flex-1 items-center justify-center gap-1 rounded border border-[#413529] bg-[#120f0c] font-mono text-[10px] font-semibold text-[#dfd4c3] hover:border-[#d9a453] hover:text-[#f0c16e] cursor-pointer">
          <IconFloppySave className="size-3" /><span>.song</span>
        </button>
        <button type="button" data-testid="midi-export-btn" onClick={() => downloadPieceMidi(piece)} title="Export Standard MIDI (.mid)"
          className="inline-flex h-6 flex-1 items-center justify-center gap-1 rounded border border-[#d9a453]/50 bg-[#251d14] font-mono text-[10px] font-semibold text-[#f0c16e] hover:border-[#f0c16e] cursor-pointer">
          <IconExportCart className="size-3" /><span>.mid</span>
        </button>
        <button type="button" data-testid="midi-import-btn" onClick={() => fileRef.current?.click()} title="Load Standard MIDI (.mid)"
          className="inline-flex h-6 flex-1 items-center justify-center gap-1 rounded border border-[#413529] bg-[#120f0c] font-mono text-[10px] font-semibold text-[#dfd4c3] hover:border-[#d9a453] hover:text-[#f0c16e] cursor-pointer">
          <IconLoadTape className="size-3" /><span>Load</span>
        </button>
        <input ref={fileRef} type="file" accept=".mid,.midi,audio/midi" className="hidden"
          onChange={(e) => { const f = e.target.files?.[0]; if (f) void importMidiFromFile(f); e.target.value = ""; }} />
      </div>
    </div>
  );
}
