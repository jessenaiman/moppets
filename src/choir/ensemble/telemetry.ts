import type { TelemetryMessage } from "@chimera/worklet/protocol.ts";
import { beatSeconds, LEAD_IN } from "../plan.ts";
import { poseFromRecord, SILENT_POSE, type Pose } from "../pose.ts";
import { TELE, TELE_HEADER } from "../singerCore.ts";
import {
  VOCAL_TIMING_STRIDE,
  vocalLevelAt,
  VT_F0,
  VT_JAW,
  VT_LABIODENTAL,
  VT_LIP_WIDTH,
  VT_MOUTH_PRESSURE,
  VT_OPEN,
  VT_RMS,
  VT_ROUND,
  VT_VISEME,
  VT_VOICING,
} from "../vocalTiming.ts";
import type { EnsembleSession } from "./session.ts";
import type { Singer } from "./state.ts";

export function writeNativeTelemetry(
  buf: Float32Array,
  from: number,
  recordSize: number,
  records: Float32Array,
): void {
  const count = records.length / recordSize;
  for (let i = 0; i < count; i++) {
    const hopIdx = from + i;
    if (hopIdx < 0 || (hopIdx + 1) * VOCAL_TIMING_STRIDE > buf.length) continue;
    const off = i * recordSize;
    const p = poseFromRecord(records, off);
    const dst = hopIdx * VOCAL_TIMING_STRIDE;
    buf[dst + VT_RMS] = records[off + TELE.outRms] ?? 0;
    buf[dst + VT_VISEME] = p.viseme;
    buf[dst + VT_VOICING] = p.voicing;
    buf[dst + VT_OPEN] = p.open;
    buf[dst + VT_JAW] = p.jaw;
    buf[dst + VT_ROUND] = p.round;
    buf[dst + VT_LIP_WIDTH] = p.lipWidth;
    buf[dst + VT_LABIODENTAL] = p.labiodental;
    buf[dst + VT_MOUTH_PRESSURE] = p.mouthPressure;
    buf[dst + VT_F0] = p.f0;
  }
}

function readTelemetryFrame(s: Singer, hop: number, session: EnsembleSession) {
  const a = hop * s.recordSize;
  let o = a + TELE_HEADER;
  const take = (k: number) => s.tele!.subarray(o, (o += k));
  const artic = take(s.nArtic);
  const phAreas = take(s.nPh);
  const orAreas = take(s.nOr);
  const pressureRms = take(s.nPh + s.nOr);
  const flow = take(s.nPh + s.nOr);
  const glottalArea = take(s.nScope);
  const glottalFlow = take(s.nScope);
  const sec = (hop * session.hop) / session.sampleRate;
  const bs = beatSeconds(session.piece);
  const beatStep = bs > 0 && sec >= LEAD_IN ? Math.floor((4 * (sec - LEAD_IN)) / bs) : -1;
  return {
    beatStep,
    t: {
      artic,
      phAreas,
      orAreas,
      phLen: s.tele![a + 0],
      orLen: s.tele![a + 1],
      pressureRms,
      flow,
      velumPort: s.tele![a + 2],
      glottalArea,
      glottalFlow,
      f0: s.tele![a + 3],
      voicing: s.tele![a + 4],
      pLung: s.tele![a + 5],
      outRms: s.tele![a + 6],
      noiseLevel: s.tele![a + 7],
      noiseNode: s.tele![a + 8],
      gate: s.tele![a + 9],
      clock: s.tele![a + 10],
      active: [],
    },
  };
}

export function buildTelemetrySnapshot(
  session: EnsembleSession,
  index: number,
  hop: number,
  reuseSnapshot?: TelemetryMessage,
): TelemetryMessage | null {
  const s = session.singers[index];
  if (!s?.tele || !s.voice) return null;
  const n = Math.floor(s.tele.length / s.recordSize);
  if (hop < 0 || hop >= n) return null;
  const { beatStep, t } = readTelemetryFrame(s, hop, session);
  if (reuseSnapshot) {
    Object.assign(reuseSnapshot.t, t);
    reuseSnapshot.load = s.rtf;
    reuseSnapshot.body = s.voice.body;
    reuseSnapshot.nPh = s.nPh;
    reuseSnapshot.nOr = s.nOr;
    reuseSnapshot.beatStep = beatStep;
    return reuseSnapshot;
  }
  return { type: "telemetry", t, load: s.rtf, body: s.voice.body, nPh: s.nPh, nOr: s.nOr, beatStep };
}

export function readPose(session: EnsembleSession, index: number, hop: number): Pose {
  const s = session.singers[index];
  if (s?.tele && s.recordSize) {
    const at = hop * s.recordSize;
    if (at < 0 || at + s.recordSize > s.tele.length) return SILENT_POSE;
    return poseFromRecord(s.tele, at);
  }
  const level = s?.voice && vocalLevelAt(session.vocalTiming, s.voice.id, (hop * session.hop) / session.sampleRate);
  if (!level) return SILENT_POSE;
  return { ...SILENT_POSE, singing: true, open: level, jaw: level, level, voicing: 1, pressure: level, viseme: level > 0.35 ? 4 : 1 };
}
