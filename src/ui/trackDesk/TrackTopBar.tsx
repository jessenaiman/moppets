import { useState, type CSSProperties } from "react";
import { IconMixerFaders, IconRecLamp, IconReelPlay, IconStageCurtain, IconStopBlock, IconTapeLoop, IconTapePause, IconTubeLogo } from "./StudioIcons.tsx";
import { useAudio } from "../../audio/audio.ts";
import { pause, play, seek, setLoopRange, stop } from "../../choir/ensemble.ts";
import { useEnsemble, useMoppet, type TempoScale } from "../choirStores.ts";
import { formatTimecode } from "./castMedia.ts";
import { SongPickerControl } from "./SongPickerControl.tsx";

const TEMPO_SCALES: readonly TempoScale[] = [0.5, 0.75, 1];

function StudioWordmark() {
  const status = useEnsemble((s) => s.status);
  const playing = status === "playing";
  const busy = status === "buffering" || status === "preparing" || status === "rendering";
  const dotCls = playing ? "bg-[#38d49c] shadow-[0_0_8px_#38d49c]" : busy ? "bg-[#f0c16e] shadow-[0_0_8px_#f0c16e]" : "bg-[var(--desk-ink-faint)]";
  return (
    <div className="flex shrink-0 items-center gap-2 pr-1">
      <IconTubeLogo className="size-[24px] shrink-0" />
      <div className="flex flex-col leading-none">
        <span className="font-display text-[17px] font-bold tracking-[-0.02em] text-[#f4ecdd]">Studio 404</span>
        <span className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d9a453]">
          <span className={`size-[6px] rounded-full ${dotCls}`} />
          <span>{playing ? "On Air" : busy ? "Cueing" : "Track Desk"}</span>
        </span>
      </div>
      <span className="hidden h-[28px] w-px bg-[#3a3026] md:block" aria-hidden="true" />
    </div>
  );
}

function TimelineScrubber({ time, duration }: { time: number; duration: number }) {
  const maxDur = Math.max(1, duration);
  const pct = `${Math.min(100, Math.max(0, (time / maxDur) * 100)).toFixed(1)}%`;
  return (
    <div className="flex min-w-0 flex-1 items-center gap-2 pl-1">
      <span className="w-[42px] shrink-0 text-right font-mono text-[11px] font-semibold text-[#f4ecdd] tabular-nums">{formatTimecode(time, true)}</span>
      <input type="range" aria-label="Seek timeline" min={0} max={maxDur} step={0.05} value={Math.min(time, maxDur)}
        onChange={(e) => seek(Number(e.target.value))} className="desk-scrubber min-w-[60px] flex-1" style={{ "--fader-pct": pct } as CSSProperties} />
      <span className="w-[32px] shrink-0 font-mono text-[11px] text-[var(--desk-ink-faint)] tabular-nums">{formatTimecode(duration)}</span>
    </div>
  );
}

function TransportDeck({ recordArmed, toggleRecord }: { recordArmed: boolean; toggleRecord: () => void }) {
  const [loopOn, setLoopOn] = useState(false);
  const status = useEnsemble((s) => s.status);
  const time = useEnsemble((s) => s.time);
  const duration = useEnsemble((s) => s.duration);
  const playing = status === "playing" || status === "buffering" || status === "preparing";
  const toggleLoop = () => { const next = !loopOn; setLoopOn(next); setLoopRange(next && duration > 0 ? { startSec: 0, endSec: duration, label: "Song" } : null); };
  return (
    <div className="flex min-w-[240px] flex-1 items-center gap-1.5 rounded-xl border border-[#3a3026] bg-[#0f0c09] px-2 py-1 shadow-[inset_0_2px_6px_rgba(0,0,0,0.65)]">
      <button type="button" data-testid="transport-play" onClick={() => (playing ? pause() : void play(useAudio.getState().start))}
        className={`inline-flex h-[28px] shrink-0 items-center gap-1 rounded-lg px-2.5 text-xs font-bold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453] ${playing ? "bg-[#f0c16e] text-[#1a1209]" : "bg-[#38d49c] text-[#061811] hover:bg-[#52e0ac]"}`}>
        {playing ? <IconTapePause className="size-3.5" /> : <IconReelPlay className="size-3.5" />}
        <span>{playing ? "Pause" : "Play"}</span>
      </button>
      <button type="button" data-testid="transport-stop" onClick={() => stop()} title="Stop and rewind" aria-label="Stop"
        className="inline-flex size-[28px] shrink-0 items-center justify-center rounded-lg border border-[#3a3026] bg-[#1a1511] text-[#d8cdbc] hover:border-[#e06046]/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453]">
        <IconStopBlock className="size-3.5" />
      </button>
      <button type="button" data-testid="transport-record" aria-pressed={recordArmed} onClick={toggleRecord} title="Arm MIDI note recording" aria-label="Record arm"
        className={`inline-flex size-[28px] shrink-0 items-center justify-center rounded-lg border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453] ${recordArmed ? "border-[#ff6f56] bg-[#e06046]/28 text-[#ff816b] shadow-[0_0_10px_rgba(224,96,70,0.4)]" : "border-[#3a3026] bg-[#1a1511] text-[#e06046] hover:border-[#e06046]/70"}`}>
        <IconRecLamp className="size-3.5" />
      </button>
      <button type="button" data-testid="transport-loop" aria-pressed={loopOn} onClick={toggleLoop} title="Loop song" aria-label="Loop song"
        className={`inline-flex size-[28px] shrink-0 items-center justify-center rounded-lg border transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453] ${loopOn ? "border-[#d9a453] bg-[#d9a453]/20 text-[#f0c16e]" : "border-[#3a3026] bg-[#1a1511] text-[var(--desk-ink-faint)] hover:border-[#5c4934] hover:text-[#f4ecdd]"}`}>
        <IconTapeLoop className="size-3.5" />
      </button>
      <TimelineScrubber time={time} duration={duration} />
    </div>
  );
}

export function TrackTopBar(p: {
  mixerOpen: boolean; toggleMixer: () => void;
  stageOpen: boolean; toggleStage: () => void;
  recordArmed: boolean; toggleRecord: () => void;
}) {
  const tempoScale = useMoppet((s) => s.tempoScale);
  const setTempoScale = useMoppet((s) => s.setTempoScale);
  return (
    <header className="relative z-30 border-b border-[#342b22] bg-[#181410] px-3 py-1.5 shadow-[0_6px_18px_rgba(0,0,0,0.3)]">
      <div className="flex flex-wrap items-center gap-2">
        <StudioWordmark />
        <SongPickerControl />
        <TransportDeck recordArmed={p.recordArmed} toggleRecord={p.toggleRecord} />
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <div role="group" aria-label="Tempo scale" className="hidden rounded-lg border border-[#3a3026] bg-[#0f0c09] p-0.5 sm:inline-flex">
            {TEMPO_SCALES.map((ts) => (
              <button key={ts} type="button" aria-pressed={tempoScale === ts} onClick={() => setTempoScale(ts)}
                className={`rounded-md px-1.5 py-1 font-mono text-[10px] font-semibold cursor-pointer tabular-nums ${tempoScale === ts ? "bg-[#2a2219] text-[#f0c16e]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>
                {ts}×
              </button>
            ))}
          </div>
          <button type="button" data-testid="mixer-rail-toggle" aria-pressed={p.mixerOpen} onClick={p.toggleMixer}
            className={`inline-flex h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453] ${p.mixerOpen ? "border-[#d9a453] bg-[#d9a453]/18 text-[#f4ecdd]" : "border-[#45382b] bg-[#1a1511] text-[var(--desk-ink-muted)] hover:border-[#d9a453]/70 hover:text-[#f4ecdd]"}`}>
            <IconMixerFaders className="size-3.5" /><span>Mixer</span>
          </button>
          <button type="button" data-testid="stage-drawer-toggle" aria-pressed={p.stageOpen} onClick={p.toggleStage}
            className={`inline-flex h-[32px] items-center gap-1.5 rounded-lg border px-2.5 text-xs font-semibold transition cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453] ${p.stageOpen ? "border-[#d9a453] bg-[#d9a453]/22 text-[#f4ecdd]" : "border-[#45382b] bg-[#1a1511] text-[var(--desk-ink-muted)] hover:border-[#d9a453]/70 hover:text-[#f4ecdd]"}`}>
            <IconStageCurtain className="size-3.5" /><span>Stage</span>
            <span className={`size-[6px] rounded-full ${p.stageOpen ? "bg-[#38d49c] shadow-[0_0_6px_#38d49c]" : "bg-[var(--desk-ink-faint)]"}`} />
          </button>
        </div>
      </div>
      <div className="desk-brass-seam pointer-events-none absolute inset-x-0 top-0 h-px" aria-hidden="true" />
    </header>
  );
}
