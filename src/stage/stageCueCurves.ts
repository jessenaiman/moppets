import type { Piece } from "../choir/musicTypes.ts";
import { fixedProsceniumMarks, type ProsceniumMark } from "../choir/songCasting.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { canonicalCastId } from "../choir/voiceColors.ts";
import { evaluateActorBlocking, separateCastBlocking } from "./stageBlocking.ts";
import { computeWagonBaseMark, computeWagonRiderTarget, isCardboardHorseTitle, separateWagonRiders, WAGON_MAX_YAW } from "./wagonBlocking.ts";

export interface StageBlockingFrame {
  readonly f: number;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
  readonly clip: string;
}

const r3 = (v: number) => Math.round(v * 1000) / 1000;

function resolvePureStageMarks(ids: readonly string[]): Record<string, ProsceniumMark> {
  const unique = [...new Set(ids.map(canonicalCastId))];
  if (!unique.includes("penny") || unique.length <= 1) return fixedProsceniumMarks(unique);
  const rest = unique.filter((id) => id !== "penny");
  const left = Math.ceil(rest.length / 2);
  const out: Record<string, ProsceniumMark> = { penny: { baseX: 0, baseZ: 0.56, onRiser: false } };
  rest.forEach((id, i) => {
    const isLeft = i < left;
    const rank = isLeft ? left - 1 - i : i - left;
    out[id] = { baseX: Number(((isLeft ? -1 : 1) * (0.98 + rank * 1.02)).toFixed(3)), baseZ: Number((rank * 0.1).toFixed(3)), onRiser: false };
  });
  return out;
}

function findSectionAt(piece: Piece, beat: number) {
  const sections = piece.sections ?? [];
  let idx = 0;
  for (let i = 0; i < sections.length; i++) if (sections[i]!.beat <= beat + 0.01) idx = i;
  const cur = sections[idx];
  const next = sections[idx + 1];
  return {
    name: cur?.name ?? "",
    startBeat: cur?.beat ?? 0,
    spanBeats: Math.max(4, (next?.beat ?? piece.beats) - (cur?.beat ?? 0)),
  };
}

function isSingingAtBeat(piece: Piece, id: string, beat: number): boolean {
  const track = piece.tracks.find((t) => canonicalCastId(t.id) === id);
  if (!track) return false;
  return track.events.some((ev) => beat >= ev.beat - 0.1 && beat <= ev.beat + ev.beats + 0.15);
}

/** Pure deterministic 24 FPS stage-blocking curve evaluator (zero DOM/Three.js deps; safe in CLI & browser). */
export function evaluateDeterministicStageBlocking(
  piece: Piece,
  durationSec: number,
  fps = 24,
): Record<string, StageBlockingFrame[]> {
  const rawCast = piece.stage?.length ? piece.stage : piece.tracks.map((t) => t.id);
  const isWagon = isCardboardHorseTitle(piece.title);
  const castIds = [...new Set(rawCast.map(canonicalCastId).filter(Boolean))];
  if (isWagon) {
    if (!castIds.includes("chip")) castIds.push("chip");
    if (!castIds.includes("tally")) castIds.push("tally");
  }
  const marks = resolvePureStageMarks(castIds);
  const bs = Math.max(0.1, beatSeconds(piece));
  const totalFrames = Math.ceil(durationSec * fps);
  const out: Record<string, StageBlockingFrame[]> = Object.fromEntries(castIds.map((id) => [id, []]));
  const prevPos = new Map<string, { x: number; z: number }>();

  for (let f = 0; f < totalFrames; f++) {
    const timeSec = f / fps;
    const beat = Math.max(0, (timeSec - LEAD_IN) / bs);
    const sec = findSectionAt(piece, beat);
    const ctx = { beat, sectionName: sec.name, sectionStartBeat: sec.startBeat, sectionSpanBeats: sec.spanBeats, active: true, dt: 1 / fps, rms: 0 };
    const rows = castIds.map((id, idx) => {
      const mark = marks[id] ?? { baseX: 0, baseZ: 0 };
      const singing = isSingingAtBeat(piece, id, beat);
      const blk = evaluateActorBlocking(piece, id, castIds.length, mark, ctx, singing);
      const wagon = isWagon ? computeWagonRiderTarget(computeWagonBaseMark(idx, castIds.length), blk, mark, singing, idx, id, ctx) : undefined;
      return { id, singing, ride: wagon, wagon, blk };
    });
    if (isWagon) separateWagonRiders(rows);
    else separateCastBlocking(rows);
    for (const row of rows) {
      const x = row.wagon ? row.wagon.x : row.blk.x;
      const z = row.wagon ? row.wagon.z : row.blk.z;
      const prev = prevPos.get(row.id);
      const moved = prev ? Math.hypot(x - prev.x, z - prev.z) * fps > 0.08 : false;
      prevPos.set(row.id, { x, z });
      const actuallyMoving = row.blk.moving && (row.wagon ? moved : true);
      const rawYaw = actuallyMoving && prev ? Math.atan2(x - prev.x, z - prev.z + 0.38) : row.wagon?.reachHorn ? row.wagon.hornYaw : 0;
      const yaw = isWagon ? Math.max(-WAGON_MAX_YAW, Math.min(WAGON_MAX_YAW, rawYaw)) : rawYaw;
      const clampedJumpY = Math.min(row.id === "gruff" ? 0.08 : isWagon ? 0.34 : Infinity, row.blk.jumpY);
      const isCabooseHum = isWagon && (row.id === "chip" || row.id === "tally") && /chorus|curtain|finale/i.test(sec.name);
      const clip = row.blk.action === "jump" ? "jump" : actuallyMoving ? "walk" : row.blk.directiveHint ?? (row.singing || isCabooseHum ? "sing" : "idle");
      out[row.id]!.push({ f, x: r3(x), y: r3((isWagon ? 1.0 : 0) + clampedJumpY), z: r3(z), yaw: r3(yaw), clip });
    }
  }
  return out;
}
