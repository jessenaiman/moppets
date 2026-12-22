import { useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { IconBandSynth, IconExportCart, IconFloppySave, IconStemWave, IconTapeReset } from "./StudioIcons.tsx";
import { livePlaybackClock, seek } from "../../choir/ensemble.ts";
import { hasAccompaniment } from "../../choir/mix.ts";
import type { Piece } from "../../choir/music.ts";
import { beatSeconds, LEAD_IN } from "../../choir/timeline.ts";
import { getLiveVocalTiming, vocalLevelAt } from "../../choir/vocalTiming.ts";
import { resolveStageVoiceColor } from "../../choir/voiceColors.ts";
import { resetVoiceLevels, saveVoiceMix, setVoiceLevel } from "../../choir/voiceLevels.ts";
import { useEnsemble, useMoppet, useVoiceLevels } from "../choirStores.ts";
import { CastAvatarTile } from "./CastAvatarTile.tsx";
import { formatDbReadout, formatTimecode } from "./castMedia.ts";
import { exportEpisodeBundle, exportSingleStemWav } from "./exportActions.ts";
import { exportEpisodeVideoBundle } from "./exportStageVideo.ts";

declare global {
  interface Window {
    __moppetExportVideoBundle?: () => Promise<string>;
  }
}

function useRailMeters(trackIds: readonly string[], meterEls: React.MutableRefObject<Record<string, HTMLDivElement | null>>) {
  const key = trackIds.join(",");
  useEffect(() => {
    let raf = 0;
    const ids = key ? key.split(",") : [];
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const clk = livePlaybackClock();
      const active = clk.status === "playing" || clk.status === "buffering";
      const timing = active ? getLiveVocalTiming() : undefined;
      for (const id of ids) {
        const el = meterEls.current[id];
        if (el) el.style.transform = `scaleX(${(active ? Math.min(1, Math.max(0, vocalLevelAt(timing, id, clk.timeSec) ?? 0)) : 0).toFixed(3)})`;
      }
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [key, meterEls]);
}

function CompactStemRow(p: {
  id: string; name: string; color: string; notes: number; isLead: boolean; level: number; soloed: boolean;
  meterRef: (el: HTMLDivElement | null) => void;
  onMute: () => void; onSolo: () => void; onLevel: (v: number) => void; onExport: () => void;
}) {
  const muted = p.level <= 0.01;
  const pct = `${Math.min(100, Math.max(0, (p.level / 1.6) * 100)).toFixed(1)}%`;
  return (
    <div data-testid={`stem-strip-${p.id}`} className={`relative space-y-1.5 overflow-hidden rounded-lg border p-2 transition ${p.soloed ? "border-[#d9a453]/70 bg-[#251d15]" : muted ? "border-[#2a231c] bg-[#13100d] opacity-75" : "border-[#362c22] bg-[#1c1712] hover:border-[#4e3f30]"}`}>
      <span aria-hidden="true" className="absolute inset-y-0 left-0 w-[3px]" style={{ backgroundColor: muted ? "#493d30" : p.color }} />
      <div className="flex items-center gap-2 pl-0.5">
        <CastAvatarTile id={p.id} name={p.name} color={p.color} size="sm" />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1">
            <span className="truncate text-[11px] font-semibold text-[#f4ecdd]">{p.name}</span>
            {p.isLead && <span className="rounded bg-[#d9a453]/20 px-1 font-mono text-[10px] font-bold uppercase text-[#f0c16e]">Lead</span>}
          </div>
          <div className="font-mono text-[10px] text-[var(--desk-ink-faint)] tabular-nums">{p.notes} ev · <span className={muted ? "text-[#e06046]" : "text-[#d9a453]"}>{formatDbReadout(p.level)}</span></div>
        </div>
        <div className="flex shrink-0 items-center gap-1">
          <button type="button" aria-pressed={muted} aria-label={`Mute ${p.name}`} onClick={p.onMute} className={`size-[24px] rounded border font-mono text-[10px] font-bold cursor-pointer ${muted ? "border-[#e06046] bg-[#e06046]/25 text-[#ffb4a3]" : "border-[#413529] bg-[#120f0c] text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>M</button>
          <button type="button" aria-pressed={p.soloed} aria-label={`Solo ${p.name}`} onClick={p.onSolo} className={`size-[24px] rounded border font-mono text-[10px] font-bold cursor-pointer ${p.soloed ? "border-[#d9a453] bg-[#d9a453]/25 text-[#ffe1a6]" : "border-[#413529] bg-[#120f0c] text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>S</button>
          <button type="button" title={`Export stem_${p.id}.wav`} aria-label={`Export ${p.name} WAV`} onClick={p.onExport} className="flex size-[24px] items-center justify-center rounded border border-[#413529] bg-[#120f0c] text-[var(--desk-ink-muted)] hover:border-[#d9a453] hover:text-[#f0c16e] cursor-pointer"><IconStemWave className="size-3.5" /></button>
        </div>
      </div>
      <div className="flex items-center gap-2 pl-0.5">
        <input type="range" min={0} max={1.6} step={0.02} value={p.level} onChange={(e) => p.onLevel(Number(e.target.value))}
          aria-label={`${p.name} level`} className="desk-fader h-5 min-w-0 flex-1" style={{ "--fader-pct": pct, "--fader-fill": muted ? "#493d30" : p.color } as CSSProperties} />
        <div className="desk-vu-track h-2 w-14 shrink-0"><div ref={p.meterRef} className="desk-vu-bar" /></div>
      </div>
    </div>
  );
}

function CompactSectionCues({ piece }: { piece: Piece }) {
  const time = useEnsemble((s) => s.time);
  const sections = piece.sections ?? [];
  if (!sections.length) return null;
  const bs = beatSeconds(piece);
  return (
    <div className="space-y-1 border-t border-[#322920] pt-2">
      <div className="font-mono text-[10px] font-semibold uppercase tracking-[0.12em] text-[#d9a453]">Cue Markers</div>
      <div className="flex flex-wrap gap-1">
        {sections.map((s, idx) => {
          const start = LEAD_IN + s.beat * bs;
          const end = sections[idx + 1] ? LEAD_IN + sections[idx + 1]!.beat * bs : Infinity;
          const active = time >= start - 0.08 && time < end - 0.08;
          return (
            <button key={`${s.name}-${s.beat}`} type="button" onClick={() => seek(start)}
              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] capitalize cursor-pointer ${active ? "border-[#d9a453] bg-[#2a2116] text-[#ffe1a6]" : "border-[#342b22] bg-[#120f0c] text-[var(--desk-ink-muted)] hover:border-[#5c4934]"}`}>
              {s.name} · {formatTimecode(start)}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RailHeader({ count, busy, onSave, onReset }: { count: number; busy: boolean; onSave: () => void; onReset: () => void }) {
  return (
    <div className="flex items-center justify-between gap-1.5 border-b border-[#342b22] pb-2">
      <div className="min-w-0">
        <div className="truncate font-display text-sm font-semibold leading-tight text-[#f4ecdd]">Mixer &amp; Stems</div>
        <div className="whitespace-nowrap font-mono text-[10px] text-[var(--desk-ink-faint)] tabular-nums">{count} stem{count === 1 ? "" : "s"} · 48 kHz · 24 FPS</div>
      </div>
      <div className="flex shrink-0 items-center gap-1">
        <button type="button" disabled={busy} onClick={onSave} title="Save voice mix" aria-label="Save Mix" className="inline-flex size-[24px] items-center justify-center rounded border border-[#413529] bg-[#120f0c] text-[#dfd4c3] hover:border-[#d9a453] cursor-pointer"><IconFloppySave className="size-3.5" /></button>
        <button type="button" disabled={busy} onClick={onReset} title="Reset trims" aria-label="Reset Mix" className="inline-flex size-[24px] items-center justify-center rounded border border-[#413529] bg-[#120f0c] text-[var(--desk-ink-muted)] hover:border-[#d9a453] cursor-pointer"><IconTapeReset className="size-3.5" /></button>
      </div>
    </div>
  );
}

function useDeskActionRunner() {
  const [busy, setBusy] = useState(false);
  const [progressLabel, setProgressLabel] = useState("");
  const [notice, setNotice] = useState("");
  const runAction = async (fn: () => Promise<string>) => {
    setBusy(true);
    try {
      const msg = await fn();
      setNotice(msg);
      return msg;
    } catch (e) {
      setNotice(String(e));
      throw e;
    } finally {
      setBusy(false);
      setProgressLabel("");
    }
  };
  return { busy, progressLabel, setProgressLabel, notice, setNotice, runAction };
}

export function MixerExportRail() {
  const piece = useMoppet((s) => s.piece);
  const lesson = useMoppet((s) => s.lesson);
  const voices = useMoppet((s) => s.voices);
  const band = useMoppet((s) => s.band);
  const setBand = useMoppet((s) => s.setBand);
  const levels = useVoiceLevels((s) => s.levels);
  const [soloId, setSoloId] = useState<string | null>(null);
  const { busy, progressLabel, setProgressLabel, notice, setNotice, runAction } = useDeskActionRunner();
  const meterEls = useRef<Record<string, HTMLDivElement | null>>({});
  const episodeSlug = lesson.replace(/[^a-z0-9_-]/gi, "-") || "episode";
  useRailMeters(piece.tracks.map((t) => t.id), meterEls);
  const voiceNames = useMemo(() => Object.fromEntries(voices.map((v) => [v.id, v.name])), [voices]);
  const toggleSolo = (id: string) => { const n = soloId === id ? null : id; setSoloId(n); for (const t of piece.tracks) setVoiceLevel(t.id, n === null || t.id === n ? 1 : 0); };
  useEffect(() => {
    window.__moppetExportVideoBundle = () => runAction(() => exportEpisodeVideoBundle(piece, episodeSlug, lesson, setProgressLabel));
    return () => { delete window.__moppetExportVideoBundle; };
  });

  return (
    <aside data-testid="tracks-stems-tab" aria-label="Mixer and export rail" className="desk-panel flex w-[264px] shrink-0 flex-col gap-2 overflow-hidden rounded-xl p-2.5 text-xs min-[1560px]:w-[296px]">
      <RailHeader count={piece.tracks.length} busy={busy}
        onSave={() => void runAction(async () => (await saveVoiceMix(piece.tracks.map((t) => t.id))).message)}
        onReset={() => { setSoloId(null); resetVoiceLevels(); setNotice("Reset volume trims."); }} />
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto pr-0.5">
        {piece.tracks.map((t, i) => (
          <CompactStemRow key={t.id} id={t.id} name={voiceNames[t.id] ?? t.id} color={resolveStageVoiceColor(t.id, i)}
            notes={t.events.length} isLead={piece.lead === t.id} level={levels[t.id] ?? 1} soloed={soloId === t.id}
            meterRef={(el) => { meterEls.current[t.id] = el; }}
            onMute={() => setVoiceLevel(t.id, (levels[t.id] ?? 1) <= 0.01 ? 1 : 0)} onSolo={() => toggleSolo(t.id)}
            onLevel={(v) => { setSoloId(null); setVoiceLevel(t.id, v); }}
            onExport={() => void runAction(() => exportSingleStemWav(i, t.id, episodeSlug))} />
        ))}
        {hasAccompaniment(piece) && (
          <div className="flex items-center justify-between rounded-lg border border-dashed border-[#5a4730] bg-[#18130e] px-2.5 py-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-semibold text-[#f0c16e]"><IconBandSynth className="size-3.5" />GM Backing Band</span>
            <button type="button" aria-pressed={band} onClick={() => setBand(!band)} className={`rounded border px-2 py-0.5 font-mono text-[10px] font-bold cursor-pointer ${band ? "border-[#38d49c]/70 bg-[#12261e] text-[#6be5b8]" : "border-[#413529] bg-[#120f0c] text-[var(--desk-ink-faint)]"}`}>{band ? "ON" : "MUTE"}</button>
          </div>
        )}
        <CompactSectionCues piece={piece} />
      </div>
      {notice && <div data-testid="tracks-notice" className="rounded border border-[#d9a453]/35 bg-[#241b11] px-2 py-1 font-mono text-[10px] text-[#ffe1a6]">{notice}</div>}
      <button type="button" disabled={busy} data-testid="export-stage-video-btn" onClick={() => void runAction(() => exportEpisodeVideoBundle(piece, episodeSlug, lesson, setProgressLabel)).catch(() => {})}
        className="inline-flex h-8 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#38d49c]/70 bg-[#14261f] px-2.5 text-[11px] font-bold text-[#6be5b8] transition hover:border-[#d9a453] hover:bg-[#242014] hover:text-[#ffe1a6] disabled:opacity-50 cursor-pointer">
        <IconExportCart className="size-3.5" /><span>{busy && progressLabel ? progressLabel : "Export 24 FPS Video + Stems"}</span>
      </button>
      <button type="button" disabled={busy} data-testid="export-bundle-btn" onClick={() => void runAction(() => exportEpisodeBundle(piece, episodeSlug, lesson)).catch(() => {})}
        className="inline-flex h-8 w-full shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#d9a453]/70 bg-[#261e14] px-2.5 text-[11px] font-bold text-[#f0c16e] transition hover:border-[#38d49c] hover:bg-[#142a21] hover:text-[#6be5b8] disabled:opacity-50 cursor-pointer">
        <IconExportCart className="size-3.5" /><span>{busy && !progressLabel ? "Rendering…" : "Export Stems + Cues"}</span>
      </button>
    </aside>
  );
}
