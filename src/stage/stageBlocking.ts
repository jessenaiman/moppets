import type { Piece, StageActionKind, StageBlockingCue, StageMoveTarget } from "../choir/musicTypes.ts";
import { canonicalCastId } from "../choir/voiceColors.ts";
import type { RideContext } from "./cardboardHorseBg.ts";

export interface StageMark {
  readonly baseX: number;
  readonly baseZ: number;
}

export interface BlockingSample {
  x: number;
  z: number;
  readonly jumpY: number;
  readonly spinYaw: number;
  readonly travelYaw: number;
  readonly moving: boolean;
  readonly action?: StageActionKind;
  readonly directiveHint?: string;
}

interface InternalCue extends StageBlockingCue {
  readonly exactX?: number;
  readonly exactZ?: number;
}

interface PlanState { x: number; z: number; beat: number; }
const STAGE_MIN_X = -3.65, STAGE_MAX_X = 3.65, STAGE_MIN_Z = -0.82, STAGE_MAX_Z = 0.88;
const MIN_TRAVEL_DIST = 0.85;
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);
const smoothstep = (t: number) => { const u = clamp(t, 0, 1); return u * u * (3 - 2 * u); };
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

function resolveMoveTarget(cur: PlanState, target: StageMoveTarget, mark: StageMark, castCount: number): { x: number; z: number } {
  const spread = castCount >= 5 ? 1 : castCount >= 3 ? 0.92 : 0.78;
  let x = cur.x, z = cur.z;
  if (target === "left") { x = -1.65 * spread; if (Math.abs(x - cur.x) < MIN_TRAVEL_DIST) x = cur.x - 1.1; }
  else if (target === "wide-left") { x = -2.95 * spread; if (Math.abs(x - cur.x) < MIN_TRAVEL_DIST) x = cur.x - 1.2; }
  else if (target === "right") { x = 1.65 * spread; if (Math.abs(x - cur.x) < MIN_TRAVEL_DIST) x = cur.x + 1.1; }
  else if (target === "wide-right") { x = 2.95 * spread; if (Math.abs(x - cur.x) < MIN_TRAVEL_DIST) x = cur.x + 1.2; }
  else if (target === "center") { x = castCount > 2 ? clamp(mark.baseX * 0.22, -0.55, 0.55) : 0; }
  else if (target === "forward") z = cur.z + 0.58;
  else if (target === "back") z = cur.z - 0.52;
  return { x: clamp(x, STAGE_MIN_X, STAGE_MAX_X), z: clamp(z, STAGE_MIN_Z, STAGE_MAX_Z) };
}

function getBackpackParadeCues(piece: Piece, actorId: string): InternalCue[] {
  const isBackpack = /backpack parade/i.test(piece.title) || piece.sections?.some((s) => /chalk hopscotch/i.test(s.name));
  if (!isBackpack) return [];
  if (actorId === "penny") return [
    { beat: 4, beats: 4, who: "penny", action: "move", exactX: 0.22, exactZ: 0.58 },
    { beat: 12, beats: 4, who: "penny", action: "move", exactX: 0.48, exactZ: 0.52 },
    { beat: 20, beats: 4, who: "penny", action: "move", exactX: 0.0, exactZ: 0.62 },
    { beat: 36, beats: 4, who: "penny", action: "move", exactX: -1.35, exactZ: 0.72 },
    { beat: 44, beats: 4, who: "penny", action: "move", exactX: 0.25, exactZ: 0.68 },
    { beat: 52, beats: 2, who: "penny", action: "jump" },
    { beat: 60, beats: 4, who: "penny", action: "celebrate" },
    { beat: 68, beats: 4, who: "penny", action: "move", exactX: 0.45, exactZ: 0.54 },
    { beat: 76, beats: 4, who: "penny", action: "move", exactX: -0.35, exactZ: 0.58 },
    { beat: 84, beats: 4, who: "penny", action: "move", exactX: -1.35, exactZ: 0.72 },
    { beat: 92, beats: 4, who: "penny", action: "move", exactX: 0.25, exactZ: 0.68 },
    { beat: 100, beats: 2, who: "penny", action: "jump" },
    { beat: 108, beats: 4, who: "penny", action: "celebrate" },
    { beat: 116, beats: 3.5, who: "penny", action: "celebrate" },
  ];
  if (actorId === "folio") return [
    { beat: 36, beats: 4, who: "folio", action: "move", exactX: -2.18, exactZ: 0.46 },
    { beat: 60, beats: 4, who: "folio", action: "celebrate" },
    { beat: 64, beats: 3.5, who: "folio", action: "move", exactX: -3.02, exactZ: 0.2 },
    { beat: 84, beats: 4, who: "folio", action: "move", exactX: -2.18, exactZ: 0.46 },
    { beat: 108, beats: 4, who: "folio", action: "celebrate" },
  ];
  if (actorId === "tabby") return [
    { beat: 68, beats: 3, who: "tabby", action: "move", exactX: -0.98, exactZ: 0.46 },
    { beat: 71, beats: 5, who: "tabby", action: "dance" },
    { beat: 76, beats: 3, who: "tabby", action: "move", exactX: -0.98, exactZ: 0.0 },
  ];
  if (actorId === "click") return [
    { beat: 56, beats: 4, who: "click", action: "dance" },
    { beat: 76, beats: 3, who: "click", action: "move", exactX: 0.98, exactZ: 0.48 },
    { beat: 80, beats: 3.5, who: "click", action: "move", exactX: 0.98, exactZ: 0.0 },
    { beat: 104, beats: 4, who: "click", action: "dance" },
  ];
  return [];
}

function getActorCues(piece: Piece, actorId: string): InternalCue[] {
  const fromPiece: InternalCue[] = (piece.blocking ?? []).filter((b) => canonicalCastId(b.who) === actorId);
  const extra = getBackpackParadeCues(piece, actorId);
  const merged = extra.length > 0 ? [...fromPiece, ...extra] : fromPiece;
  return merged.sort((a, b) => a.beat - b.beat);
}

function resolveSectionReset(piece: Piece, cur: PlanState, nextBeat: number, mark: StageMark, beat: number) {
  const sec = (piece.sections ?? []).find((s) => s.beat >= cur.beat - 0.01 && s.beat <= nextBeat && /curtain|finale|bow/i.test(s.name));
  if (!sec || (Math.abs(cur.x - mark.baseX) < 0.06 && Math.abs(cur.z - mark.baseZ) < 0.06)) return null;
  if (beat < sec.beat) return null;
  const u = smoothstep((beat - sec.beat) / 3.0);
  const x = lerp(cur.x, mark.baseX, u), z = lerp(cur.z, mark.baseZ, u);
  const moving = u > 0.01 && u < 0.99;
  const travelYaw = moving ? clamp(Math.atan2(mark.baseX - cur.x, mark.baseZ - cur.z + 0.65), -0.95, 0.95) : 0;
  return { x, z, moving, travelYaw };
}

function applyActionOffset(cue: StageBlockingCue, u: number, beat: number) {
  const dur = Math.max(0.5, cue.beats);
  if (cue.action === "jump") {
    const hops = dur >= 3.0 ? 2 : 1, hPhase = (u * hops) % 1;
    return { jumpY: Math.max(0, 4 * hPhase * (1 - hPhase) * (hops > 1 ? 0.48 : 0.62)), spinYaw: 0, swayX: 0, hint: "jump" };
  }
  if (cue.action === "spin") return { jumpY: 0, spinYaw: smoothstep(u) * Math.PI * 2, swayX: 0, hint: "spin" };
  if (cue.action === "dance") {
    const env = Math.sin(u * Math.PI);
    return { jumpY: Math.abs(Math.sin(beat * Math.PI)) * 0.14 * env, spinYaw: 0, swayX: Math.sin(beat * Math.PI * 0.5) * 0.22 * env, hint: "dance" };
  }
  if (cue.action === "celebrate") {
    const hops = dur >= 3.0 ? 2 : 1;
    return { jumpY: Math.abs(Math.sin(u * Math.PI * hops)) * 0.34, spinYaw: Math.sin(u * Math.PI * 2) * 0.22, swayX: 0, hint: "cheer" };
  }
  return { jumpY: 0, spinYaw: 0, swayX: 0, hint: cue.action === "stall" ? "idle" : "walk" };
}

function stepMoves(cues: readonly InternalCue[], piece: Piece, mark: StageMark, castCount: number, beat: number) {
  let state: PlanState = { x: mark.baseX, z: mark.baseZ, beat: -1 };
  let activeAction: StageBlockingCue | undefined, activeU = 0;

  for (const cue of cues) {
    if (cue.beat > beat) break;
    const dur = Math.max(0.5, cue.beats), u = clamp((beat - cue.beat) / dur, 0, 1);
    const hasMove = cue.action === "move" && (cue.target || cue.exactX !== undefined);
    if (hasMove) {
      const reset = resolveSectionReset(piece, state, cue.beat, mark, beat);
      const from = reset ? { x: reset.x, z: reset.z } : { x: state.x, z: state.z };
      const to = cue.exactX !== undefined
        ? { x: clamp(cue.exactX, STAGE_MIN_X, STAGE_MAX_X), z: clamp(cue.exactZ ?? from.z, STAGE_MIN_Z, STAGE_MAX_Z) }
        : resolveMoveTarget({ x: from.x, z: from.z, beat: cue.beat }, cue.target!, mark, castCount);
      if (u < 1) {
        const e = smoothstep(u), dx = to.x - from.x, dz = to.z - from.z;
        const moving = Math.hypot(dx, dz) > 0.14;
        return { x: lerp(from.x, to.x, e), z: lerp(from.z, to.z, e), moving, travelYaw: moving ? clamp(Math.atan2(dx, dz + 0.38), -1.12, 1.12) : 0, activeAction: cue, u };
      }
      state = { x: to.x, z: to.z, beat: cue.beat + dur };
    } else if (cue.action === "stall") {
      if (u < 1) return { x: state.x, z: clamp(state.z - 0.22 * smoothstep(u), STAGE_MIN_Z, STAGE_MAX_Z), moving: false, travelYaw: 0, activeAction: cue, u };
    } else if (u < 1) { activeAction = cue; activeU = u; }
  }
  const finaleReset = resolveSectionReset(piece, state, beat, mark, beat);
  if (finaleReset) return { ...finaleReset, activeAction, u: activeU };
  return { x: state.x, z: state.z, moving: false, travelYaw: 0, activeAction, u: activeU };
}

/** Gently push overlapping stage actors apart in X/Z so crossings never interpenetrate meshes. */
export function separateCastBlocking(rows: readonly { readonly singing: boolean; readonly ride?: unknown; readonly blk: BlockingSample }[]): void {
  const MIN_X = 0.78, MIN_Z = 0.42;
  for (let i = 0; i < rows.length; i++) {
    const a = rows[i]!; if (a.ride) continue;
    for (let j = i + 1; j < rows.length; j++) {
      const b = rows[j]!; if (b.ride) continue;
      const dx = b.blk.x - a.blk.x, dz = b.blk.z - a.blk.z;
      if (Math.abs(dx) >= MIN_X || Math.abs(dz) >= MIN_Z) continue;
      const push = (MIN_X - Math.abs(dx)) * 0.5;
      const dir = dx >= 0 ? 1 : -1;
      const wa = a.singing && !b.singing ? 0.2 : b.singing && !a.singing ? 0.8 : 0.5;
      a.blk.x = clamp(a.blk.x - dir * push * wa * 2, STAGE_MIN_X, STAGE_MAX_X);
      b.blk.x = clamp(b.blk.x + dir * push * (1 - wa) * 2, STAGE_MIN_X, STAGE_MAX_X);
    }
  }
}

/** Deterministic beat-driven blocking evaluator for any `.song`/skit performer. */
export function evaluateActorBlocking(
  piece: Piece,
  rawId: string,
  castCount: number,
  mark: StageMark,
  ctx: RideContext,
  singing: boolean,
): BlockingSample {
  if (!ctx.active) return { x: mark.baseX, z: mark.baseZ, jumpY: 0, spinYaw: 0, travelYaw: 0, moving: false };
  const base = stepMoves(getActorCues(piece, canonicalCastId(rawId)), piece, mark, castCount, ctx.beat);
  const action = base.activeAction ? applyActionOffset(base.activeAction, base.u, ctx.beat) : null;
  const x = clamp(base.x + (action?.swayX ?? 0), STAGE_MIN_X, STAGE_MAX_X);
  const z = clamp(base.z + (singing && !base.moving ? 0.22 : 0), STAGE_MIN_Z, STAGE_MAX_Z);
  return { x, z, jumpY: action?.jumpY ?? 0, spinYaw: action?.spinYaw ?? 0, travelYaw: base.travelYaw, moving: base.moving, action: base.activeAction?.action, directiveHint: base.moving ? "walk" : action?.hint };
}
