import { exportWav } from "../../choir/ensemble.ts";
import { midiBytes } from "../../choir/midi.ts";
import { hasAccompaniment } from "../../choir/mix.ts";
import type { Piece } from "../../choir/music.ts";
import { beatSeconds, LEAD_IN, pieceSeconds } from "../../choir/timeline.ts";
import { getLiveVocalTiming, VOCAL_TIMING_STRIDE, VT_F0, VT_JAW, VT_OPEN, VT_RMS, VT_ROUND, VT_VISEME, VT_VOICING } from "../../choir/vocalTiming.ts";
import { evaluateDeterministicStageBlocking, type StageBlockingFrame } from "../../stage/stageCueCurves.ts";
import type { CameraRigFrame } from "../../stage/stageVideoCapture.ts";
import { triggerBrowserDownload } from "../songRepository.ts";

const FPS = 24;
const SAMPLE_RATE = 48_000;

export interface CueSheetExtras {
  readonly stageBlocking?: Record<string, StageBlockingFrame[]>;
  readonly cameraRig?: CameraRigFrame[];
  readonly video?: {
    readonly mp4: string;
    readonly ogv: string;
    readonly fps: number;
    readonly width: number;
    readonly height: number;
    readonly frames: number;
    readonly layoutGltf?: string;
  };
}

function sampleCurves(trackId: string, durationSec: number) {
  const timing = getLiveVocalTiming();
  const buf = timing?.tracks[trackId];
  const count = Math.ceil(durationSec * FPS);
  const out = [];
  for (let f = 0; f < count; f++) {
    const idx = timing && buf ? Math.min(timing.hops - 1, Math.max(0, Math.floor((f / FPS) * timing.framesPerSecond))) : -1;
    if (!buf || idx < 0) {
      out.push({ f, rms: 0, viseme: 0, open: 0, jaw: 0, round: 0, voicing: 0, f0: 0 });
      continue;
    }
    const off = idx * VOCAL_TIMING_STRIDE;
    const r3 = (v: number) => Math.round((v ?? 0) * 1000) / 1000;
    out.push({
      f, rms: r3(buf[off + VT_RMS]!), viseme: buf[off + VT_VISEME] ?? 0,
      open: r3(buf[off + VT_OPEN]!), jaw: r3(buf[off + VT_JAW]!), round: r3(buf[off + VT_ROUND]!),
      voicing: r3(buf[off + VT_VOICING]!), f0: Math.round((buf[off + VT_F0] ?? 0) * 10) / 10,
    });
  }
  return out;
}

export function buildLiveCueSheet(
  episode: string,
  piece: Piece,
  durationSec: number,
  vocalFiles: Record<string, string>,
  bandFile: string | null,
  midiFile: string,
  extras?: CueSheetExtras,
) {
  const bs = beatSeconds(piece);
  const toSec = (beat: number) => Math.round((LEAD_IN + beat * bs) * 1000) / 1000;
  const toFrame = (beat: number) => Math.round((LEAD_IN + beat * bs) * FPS);
  const stageBlocking = extras?.stageBlocking ?? evaluateDeterministicStageBlocking(piece, durationSec, FPS);
  return {
    fps: FPS,
    sampleRate: SAMPLE_RATE,
    samplesPerFrame: SAMPLE_RATE / FPS,
    totalSamples: Math.ceil(durationSec * SAMPLE_RATE),
    totalFrames: Math.ceil(durationSec * FPS),
    durationSec: Math.round(durationSec * 1000) / 1000,
    leadInSec: LEAD_IN,
    song: { id: episode, title: piece.title, bpm: piece.bpm, meter: piece.meter ?? "4/4", beats: piece.beats, lead: piece.lead, stage: piece.stage ?? piece.tracks.map((t) => t.id) },
    sections: (piece.sections ?? []).map((s) => ({ name: s.name, beat: s.beat, startSec: toSec(s.beat), startFrame: toFrame(s.beat) })),
    phrases: piece.tracks.flatMap((t) => (t.phrases ?? []).map((text, idx) => {
      const evs = t.events.filter((e) => e.line === idx);
      const startBeat = evs[0]?.beat ?? 0;
      const last = evs[evs.length - 1];
      const endBeat = last ? last.beat + last.beats : startBeat;
      return { who: t.id, text, startSec: toSec(startBeat), endSec: toSec(endBeat), startFrame: toFrame(startBeat), endFrame: toFrame(endBeat) };
    })),
    cameraCues: (piece.cameraCues ?? []).map((c) => ({ ...c, startFrame: toFrame(c.beat), endFrame: toFrame(c.beat + c.beats) })),
    stems: { band: bandFile, vocals: vocalFiles, mix: "mix_preview.wav", midi: midiFile },
    ...(extras?.video ? { video: extras.video } : {}),
    stageBlocking,
    ...(extras?.cameraRig ? { cameraRig: extras.cameraRig } : {}),
    tracks: Object.fromEntries(piece.tracks.map((t) => [t.id, sampleCurves(t.id, durationSec)])),
  };
}

export function downloadBinary(filename: string, data: ArrayBuffer, mimeType: string): void {
  const url = URL.createObjectURL(new Blob([data], { type: mimeType }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1200);
}

export async function postExport(url: string, body: BodyInit): Promise<string | null> {
  if (!import.meta.env.DEV) return null;
  try {
    const res = await fetch(url, { method: "POST", body });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

export async function exportSingleStemWav(trackIndex: number, trackId: string, episodeSlug: string): Promise<string> {
  const result = await exportWav(undefined, trackIndex, true);
  const file = `stem_${trackId}.wav`;
  const saved = await postExport(`/__export/save-wav?file=${encodeURIComponent(file)}&episode=${encodeURIComponent(episodeSlug)}`, result.bytes);
  if (saved) return `Saved ${saved}`;
  downloadBinary(file, result.bytes, "audio/wav");
  return `Downloaded ${file}`;
}

export async function exportVocalStems(piece: Piece, episodeSlug: string) {
  const vocalFiles: Record<string, string> = {};
  let durationSec = pieceSeconds(piece);
  let savedCount = 0;
  for (let i = 0; i < piece.tracks.length; i++) {
    const t = piece.tracks[i]!;
    const res = await exportWav(undefined, i, true);
    durationSec = Math.max(durationSec, res.durationSec);
    const file = `stem_${t.id}.wav`;
    vocalFiles[t.id] = file;
    const saved = await postExport(`/__export/save-wav?file=${encodeURIComponent(file)}&episode=${encodeURIComponent(episodeSlug)}`, res.bytes);
    if (saved) savedCount++;
    else downloadBinary(file, res.bytes, "audio/wav");
  }
  return { vocalFiles, durationSec, savedCount };
}

export async function renderBandStem(songId: string, episodeSlug: string): Promise<{ file: string; durationSec: number } | null> {
  const raw = await postExport(`/__export/render-band?song=${encodeURIComponent(songId)}&episode=${encodeURIComponent(episodeSlug)}`, "");
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as { ok?: boolean; hasAudio?: boolean; file?: string; durationSec?: number };
    if (!parsed.ok || !parsed.hasAudio) return null;
    return { file: parsed.file ?? "stem_band.wav", durationSec: Number(parsed.durationSec) || 0 };
  } catch {
    return null;
  }
}

export function downloadMidiBundleFile(piece: Piece, episodeSlug: string): string {
  const file = `${episodeSlug}.mid`;
  const raw = midiBytes(piece);
  const copy = new Uint8Array(raw.byteLength);
  copy.set(raw);
  downloadBinary(file, copy.buffer, "audio/midi");
  return file;
}

export async function exportEpisodeBundle(piece: Piece, episodeSlug: string, songId = episodeSlug): Promise<string> {
  const vocal = await exportVocalStems(piece, episodeSlug);
  const band = hasAccompaniment(piece) ? await renderBandStem(songId, episodeSlug) : null;
  const mixRes = await exportWav(undefined, undefined, true);
  const mixSaved = await postExport(`/__export/save-wav?file=mix_preview.wav&episode=${encodeURIComponent(episodeSlug)}`, mixRes.bytes);
  if (!mixSaved) downloadBinary("mix_preview.wav", mixRes.bytes, "audio/wav");
  const durationSec = mixRes.durationSec;
  const midiFile = downloadMidiBundleFile(piece, episodeSlug);
  const cueJson = JSON.stringify(buildLiveCueSheet(episodeSlug, piece, durationSec, vocal.vocalFiles, band?.file ?? null, midiFile), null, 2) + "\n";
  const cueSaved = await postExport(`/__export/save?file=cues_24fps.json&episode=${encodeURIComponent(episodeSlug)}`, cueJson);
  if (!cueSaved) triggerBrowserDownload("cues_24fps.json", cueJson, "application/json");
  const bandNote = band ? ` + ${band.file}` : "";
  return cueSaved
    ? `Exported ${vocal.savedCount} vocal stems${bandNote} + mix + ${midiFile} + cues to ${cueSaved}`
    : `Downloaded ${piece.tracks.length} vocal stems, mix_preview.wav, ${midiFile}, and cues_24fps.json`;
}
