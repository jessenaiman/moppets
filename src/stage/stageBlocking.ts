import { canonicalCastId } from "../choir/castManifest.ts";
import type { Piece, StageBlockingCue, StageMoveTarget } from "../choir/music.ts";

export interface BlockingPose {
  /** Beat at which a scripted buffering hold began. */
  holdBeat?: number;
  /** Horizontal stage shift normalized to stage width (-0.42..+0.42). */
  dxNorm: number;
  /** Vertical hop/jump normalized to actor height (0..0.48). */
  hopNorm: number;
  /** Depth offset (-0.15 downstage .. +0.25 upstage). */
  depthOffset: number;
  /** Direction facing (-1 = facing left, +1 = facing right). */
  facing: number;
  /** Horizontal squash/stretch factor. */
  squashX: number;
  /** Vertical squash/stretch factor. */
  stretchY: number;
  /** Body lean in degrees (+ leans right). */
  leanDeg: number;
  turnRad: number;
  /** Normalized walk stride cycle (radians) while relocating. */
  walkPhase: number;
  isWalking: boolean;
  isJumping: boolean;
  isDancing: boolean;
  isCelebrating: boolean;
  /** Preferred directional/action clip for atlas or rig performers when available. */
  preferredClip: "walk-left" | "walk-right" | "jump" | "react" | null;
}

const DEFAULT_MOVE_X: Record<StageMoveTarget, number> = {
  "wide-left": -0.34,
  left: -0.22,
  center: 0,
  right: 0.22,
  "wide-right": 0.34,
  forward: 0,
  back: 0,
};

const DEFAULT_MOVE_DEPTH: Record<StageMoveTarget, number> = {
  "wide-left": 0.04,
  left: 0.02,
  center: 0,
  right: 0.02,
  "wide-right": 0.04,
  forward: -0.14,
  back: 0.18,
};

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const smoothstep = (t: number) => {
  const c = clamp(t, 0, 1);
  return c * c * (3 - 2 * c);
};

function resolveWhoMatch(cueWho: string, castId: string, voiceId?: string): boolean {
  if (cueWho === castId || (voiceId && cueWho === voiceId)) return true;
  if (canonicalCastId(cueWho) === canonicalCastId(castId)) return true;
  if (voiceId && canonicalCastId(cueWho) === canonicalCastId(voiceId)) return true;
  if (cueWho === "tracking" && castId === "tracker") return true;
  if (cueWho === "tracker" && castId === "tracking") return true;
  return false;
}

function collectBlockingForActor(piece: Piece, castId: string, voiceId?: string): StageBlockingCue[] {
  const explicit = (piece.blocking ?? []).filter((b) => resolveWhoMatch(b.who, castId, voiceId));
  const merged = [...explicit];

  // Auto-derive celebratory finale hop & entrance flair when a piece has no explicit cues near the finale
  const lastBeat = Math.max(4, piece.beats || 16);
  const hasLateCue = merged.some((b) => b.beat >= lastBeat - 6);
  if (!hasLateCue && piece.sections?.some((s) => /finale/i.test(s.name))) {
    merged.push({
      beat: Math.max(0, lastBeat - 4),
      beats: 4,
      who: castId,
      action: "celebrate",
    });
  }
  return merged.sort((a, b) => a.beat - b.beat);
}

/**
 * Pure deterministic stage locomotion solver (`S-56`):
 * Evaluates full-body stage travel (`move L/R/center/forward/back`), 3-phase cartoon `jump`
 * (anticipation -> parabola -> landing squash), beat-synced `dance`, and `celebrate` fireworks.
 * Works identically on both live interactive playback and deterministic video exports.
 */
export function evaluateActorBlocking(
  piece: Piece,
  castId: string,
  beat: number,
  sec: number,
  actorIndex: number,
  totalActors: number,
  singingNow: boolean,
  voiceId?: string,
): BlockingPose {
  const cues = collectBlockingForActor(piece, castId, voiceId);
  const beatsPerSec = Math.max(0.5, (piece.bpm || 112) / 60);

  let dxNorm = 0;
  let depthOffset = 0;
  let facing = 1;
  let hopNorm = 0;
  let squashX = 1;
  let stretchY = 1;
  let leanDeg = 0, turnRad = 0;
  let walkPhase = 0;
  let isWalking = false;
  let isJumping = false;
  let isDancing = false;
  let isCelebrating = false;
  let preferredClip: BlockingPose["preferredClip"] = null;

  // 1. Resolve cumulative waypoint positions from `move` cues up to `beat`
  let curX = 0;
  let curDepth = 0;
  const moveCues = cues.filter((c) => c.action === "move" && c.target);
  for (const mc of moveCues) {
    const tgt = mc.target!;
    const destX = tgt === "forward" || tgt === "back" ? curX : DEFAULT_MOVE_X[tgt];
    const destD = DEFAULT_MOVE_DEPTH[tgt];
    const span = Math.max(1.5, mc.beats || 3);
    const t0 = mc.beat;
    const t1 = mc.beat + span;
    if (beat >= t1) {
      if (Math.abs(destX - curX) > 0.02) facing = destX > curX ? 1 : -1;
      curX = destX;
      curDepth = destD;
    } else if (beat >= t0) {
      const u = clamp((beat - t0) / span, 0, 1);
      // 14% anticipation crouch -> 72% smooth travel -> 14% settle cushion
      if (u < 0.14) {
        const a = u / 0.14;
        const dir = Math.sign(destX - curX) || facing;
        facing = dir;
        squashX = 1 + 0.08 * Math.sin(a * Math.PI);
        stretchY = 1 - 0.07 * Math.sin(a * Math.PI);
        leanDeg = -dir * 6 * Math.sin(a * Math.PI);
      } else {
        const moveU = smoothstep((u - 0.14) / 0.86);
        const prevX = curX;
        curX = prevX + (destX - prevX) * moveU;
        curDepth = curDepth + (destD - curDepth) * moveU;
        if (Math.abs(destX - prevX) > 0.02) facing = destX > prevX ? 1 : -1;
        isWalking = u < 0.94;
        if (isWalking) {
          walkPhase = (u * span * Math.PI * 2);
          hopNorm = Math.max(hopNorm, Math.abs(Math.sin(walkPhase)) * 0.055);
          leanDeg += facing * 5.5 * (1 - moveU * 0.4);
          preferredClip = facing < 0 ? "walk-left" : "walk-right";
        }
      }
      break;
    }
  }
  dxNorm = curX;
  depthOffset = curDepth;

  // 2. Evaluate active `jump`, `dance`, and `celebrate` overlay cues
  let holdBeat: number | undefined;
  for (const cue of cues) {
    if (cue.action === "stall" && beat >= cue.beat && beat < cue.beat + cue.beats) holdBeat = cue.beat;
    if (cue.action === "move") continue;
    const span = Math.max(1.2, cue.beats || (cue.action === "jump" ? 1.5 : 3.5));
    if (beat < cue.beat || beat > cue.beat + span) continue;
    const u = clamp((beat - cue.beat) / span, 0, 1);

    if (cue.action === "spin") {
      // Turn in the airborne portion of a paired jump; land facing the audience.
      const air = clamp((u - 0.18) / 0.6, 0, 1);
      turnRad += 2 * Math.PI * air * air * (3 - 2 * air);
    } else if (cue.action === "jump") {
      isJumping = true;
      preferredClip = "jump";
      if (u < 0.18) {
        // Anticipation squash
        const a = Math.sin((u / 0.18) * Math.PI);
        squashX *= 1 + 0.15 * a;
        stretchY *= 1 - 0.14 * a;
      } else if (u < 0.78) {
        // Airborne parabola
        const air = (u - 0.18) / 0.6;
        const arc = 4 * air * (1 - air);
        hopNorm = Math.max(hopNorm, arc * 0.36);
        squashX *= 1 - 0.11 * arc;
        stretchY *= 1 + 0.14 * arc;
        leanDeg += facing * (6 * Math.sin(air * Math.PI));
      } else {
        // Landing squash + quick spring recovery
        const land = (u - 0.78) / 0.22;
        const cushion = Math.sin(land * Math.PI);
        squashX *= 1 + 0.14 * cushion;
        stretchY *= 1 - 0.13 * cushion;
      }
    } else if (cue.action === "dance") {
      isDancing = true;
      const sway = Math.sin(beat * Math.PI);
      const bounce = Math.abs(Math.sin(beat * Math.PI * 2));
      dxNorm += sway * 0.045;
      hopNorm = Math.max(hopNorm, bounce * 0.09);
      leanDeg += sway * 8;
      squashX *= 1 + (1 - bounce) * 0.05;
      stretchY *= 1 + (bounce - 0.4) * 0.07;
      walkPhase = beat * Math.PI;
      if (!preferredClip) preferredClip = Math.abs(sway) > 0.35 ? (sway < 0 ? "walk-left" : "walk-right") : "react";
    } else if (cue.action === "celebrate") {
      isCelebrating = true;
      const bounce = Math.abs(Math.sin((beat - cue.beat) * Math.PI * 1.5));
      const wiggle = Math.sin((beat - cue.beat) * Math.PI * 3);
      hopNorm = Math.max(hopNorm, bounce * 0.22);
      leanDeg += wiggle * 7;
      squashX *= 1 - 0.06 * bounce + 0.04 * (1 - bounce);
      stretchY *= 1 + 0.09 * bounce - 0.04 * (1 - bounce);
      if (!preferredClip) preferredClip = bounce > 0.45 ? "jump" : "react";
    }
  }

  // 3. Respect explicit AniCraft `cheer`/`bow` gesture timing on stage
  for (const gc of piece.cues ?? []) {
    if (!resolveWhoMatch(gc.who, castId, voiceId)) continue;
    const dt = (beat - gc.beat) / beatsPerSec;
    if (dt < 0 || dt > 1.4) continue;
    if (gc.gesture === "cheer" && !isJumping) {
      isCelebrating = true;
      hopNorm = Math.max(hopNorm, Math.sin(Math.min(1, dt / 0.7) * Math.PI) * 0.14);
    } else if (gc.gesture === "bow") {
      const b = Math.sin(Math.min(1, dt / 1.2) * Math.PI);
      leanDeg += facing * 12 * b;
      stretchY *= 1 - 0.08 * b;
      squashX *= 1 + 0.06 * b;
    }
  }

  // S-3: body blocking stays 100% decoupled from vocal singing state (zero Math.sin(sec * 7.2) vocal body rock).
  void sec;
  void actorIndex;
  void totalActors;
  void singingNow;

  return {
    holdBeat,
    dxNorm: clamp(dxNorm, -0.4, 0.4),
    hopNorm: clamp(hopNorm, 0, 0.45),
    depthOffset: clamp(depthOffset, -0.18, 0.28),
    facing: facing < 0 ? -1 : 1,
    squashX: clamp(squashX, 0.82, 1.2),
    stretchY: clamp(stretchY, 0.82, 1.2),
    leanDeg: clamp(leanDeg, -18, 18),
    turnRad, walkPhase,
    isWalking,
    isJumping,
    isDancing,
    isCelebrating,
    preferredClip,
  };
}

export interface WalkOnIntroState {
  readonly hidden: boolean;
  readonly entering: boolean;
  readonly worldX: number;
  readonly hopY: number;
  readonly facingOverride: number | null;
  readonly rotY: number;
  readonly headYaw: number;
  readonly actionClip: string | null;
}

const WALK_ON_BEATS = 3.8;

interface IntroSectionReaction {
  readonly secStart: number;
  readonly secEnd: number;
  readonly winStart: number;
  readonly lastSingerCanon: string;
}

interface WalkOnSchedule {
  readonly firstBeatByCast: ReadonlyMap<string, number>;
  readonly reactions: readonly IntroSectionReaction[];
}

const walkOnScheduleCache = new WeakMap<Piece, WalkOnSchedule>();

function getWalkOnSchedule(piece: Piece): WalkOnSchedule {
  const cached = walkOnScheduleCache.get(piece);
  if (cached) return cached;

  const firstBeatByCast = new Map<string, number>();
  for (const t of piece.tracks) {
    const cid = canonicalCastId(t.id);
    let earliest = Infinity;
    for (const e of t.events) {
      if (e.line !== undefined && e.beat < earliest) earliest = e.beat;
    }
    if (Number.isFinite(earliest)) {
      const prev = firstBeatByCast.get(cid);
      if (prev === undefined || earliest < prev) firstBeatByCast.set(cid, earliest);
    }
  }

  const reactions: IntroSectionReaction[] = [];
  const sections = piece.sections ?? [];
  for (let si = 0; si < sections.length; si++) {
    const sec = sections[si]!;
    const secEnd = sections[si + 1]?.beat ?? piece.beats;
    if (/^(intro|chorus|finale)/i.test(sec.name)) continue;

    // Only stage the mutual introduction reaction in sections where newcomers walked on (`Verse 1`, `Bridge`).
    let hasNewcomer = false;
    for (const firstBeat of firstBeatByCast.values()) {
      if (firstBeat >= sec.beat - 1e-6 && firstBeat < secEnd - 1e-6) {
        hasNewcomer = true;
        break;
      }
    }
    if (!hasNewcomer) continue;

    let lastSingerCanon: string | null = null;
    let lastPhraseStart = -1;
    let lastNoteOnset = -1;
    let lastPhraseEnd = -1;

    for (const t of piece.tracks) {
      const cid = canonicalCastId(t.id);
      const byLine = new Map<number, { start: number; lastOnset: number; end: number; count: number }>();
      for (const e of t.events) {
        if (e.line === undefined || e.beat < sec.beat - 1e-6 || e.beat >= secEnd - 1e-6) continue;
        const cur = byLine.get(e.line);
        const end = e.beat + e.beats;
        if (!cur) {
          byLine.set(e.line, { start: e.beat, lastOnset: e.beat, end, count: 1 });
        } else {
          cur.start = Math.min(cur.start, e.beat);
          cur.lastOnset = Math.max(cur.lastOnset, e.beat);
          cur.end = Math.max(cur.end, end);
          cur.count++;
        }
      }
      for (const span of byLine.values()) {
        if (span.count >= 5 && span.start >= lastPhraseStart) {
          lastPhraseStart = span.start;
          lastNoteOnset = span.lastOnset;
          lastPhraseEnd = span.end;
          lastSingerCanon = cid;
        }
      }
    }

    if (lastSingerCanon && secEnd - lastNoteOnset >= 1.5) {
      const winStart = Math.max(sec.beat, Math.min(secEnd - 2.4, lastNoteOnset - 0.1));
      reactions.push({
        secStart: sec.beat,
        secEnd,
        winStart,
        lastSingerCanon,
      });
    }
  }

  const built: WalkOnSchedule = { firstBeatByCast, reactions };
  walkOnScheduleCache.set(piece, built);
  return built;
}

/**
 * Progressive off-view wing walk-on & section-closing mutual acknowledgment (`Found Things`):
 * - Performers wait hidden off-view (`x = ±5.95`) until `WALK_ON_BEATS` before their first sung syllable,
 *   then walk onto their stage mark oriented along their 3D travel vector (`hopY = 0` so `GlbPerformer3D`
 *   sole-vertex grounding plants each foot cleanly on the stage floor) before pivoting forward to sing.
 * - Already-onstage Moppets turn gently toward each arriving newcomer.
 * - At the cadence of an introduction section (`Verse 1` on Clacker, `Bridge` on Chip), the last singer
 *   turns inward to look across the gathered Moppets and gives a character-specific acknowledgment while
 *   the onstage group turns and nods back before the chorus begins.
 */
export function evaluateWalkOnIntro(
  piece: Piece,
  castId: string,
  voiceId: string,
  baseX: number,
  slotXsByCastId: Readonly<Record<string, number>>,
  beat: number,
  singingNow: boolean,
): WalkOnIntroState {
  const schedule = getWalkOnSchedule(piece);
  const { firstBeatByCast, reactions } = schedule;

  const canon = canonicalCastId(castId || voiceId);
  const myFirstBeat = firstBeatByCast.get(canon) ?? 0;
  const wingX = baseX < 0 ? -5.95 : 5.95;
  const walkStart = Math.max(0, myFirstBeat - WALK_ON_BEATS);

  if (beat < walkStart) {
    return {
      hidden: true,
      entering: true,
      worldX: wingX,
      hopY: 0,
      facingOverride: wingX < baseX ? 1 : -1,
      rotY: 0,
      headYaw: 0,
      actionClip: null,
    };
  }

  if (beat < myFirstBeat) {
    const span = Math.max(0.5, myFirstBeat - walkStart);
    const u = clamp((beat - walkStart) / span, 0, 1);
    // Smooth ease-out position curve so the Moppet arrives cleanly on their mark and pivots to camera.
    const eased = 1 - Math.pow(1 - u, 2.15);
    const worldX = wingX + (baseX - wingX) * eased;
    const walkDir = wingX < baseX ? 1 : -1;
    const walkingNow = u < 0.9;
    // GlbPerformer3D applies `yawRad = specYaw + rotY + (facing < 0 ? -0.35 : 0)`.
    // Orient nose along ±X travel during stride, then smoothly pivot to face the audience over u = 0.7..1.0.
    const travelBlend = u < 0.7 ? 1 : 1 - smoothstep((u - 0.7) / 0.28);
    const travelRotY = (walkDir > 0 ? 1.12 : -0.77) * travelBlend;
    return {
      hidden: false,
      entering: u < 0.92,
      worldX,
      // Keep hopY = 0 during `"walk"` so GlbPerformer3D sole-vertex grounding plants feet on the floor!
      hopY: 0,
      facingOverride: walkingNow ? walkDir : (baseX > 0.35 ? -1 : 1),
      rotY: travelRotY,
      headYaw: -walkDir * 0.14 * (1 - travelBlend),
      actionClip: walkingNow ? "walk" : "nod",
    };
  }

  let facingOverride: number | null = null;
  let rotY = 0;
  let headYaw = 0;
  let hopY = 0;
  let actionClip: string | null = null;

  // 1. Introduction-cadence look & mutual acknowledgment (`Clacker` in Verse 1, `Chip` in Bridge).
  for (let ri = 0; ri < reactions.length; ri++) {
    const rx = reactions[ri]!;
    if (beat < rx.winStart || beat >= rx.secEnd) continue;
    const winSpan = Math.max(1, rx.secEnd - rx.winStart);
    const r = clamp((beat - rx.winStart) / winSpan, 0, 1);
    const lastX = slotXsByCastId[rx.lastSingerCanon] ?? 0;

    if (canon === rx.lastSingerCanon) {
      const inward = baseX >= 0 ? -1 : 1;
      const env = Math.sin(r * Math.PI);
      facingOverride = r < 0.88 ? inward : 1;
      rotY = inward * 0.52 * env;
      if (r < 0.45) {
        const lookU = r / 0.45;
        headYaw = inward * 0.38 * Math.sin(lookU * Math.PI);
        actionClip = "tilt";
      } else {
        const reactU = (r - 0.45) / 0.55;
        const arc = Math.sin(reactU * Math.PI);
        hopY = (canon === "chip" ? 0.18 : 0.11) * arc;
        headYaw = inward * 0.24 * (1 - reactU);
        actionClip = canon === "chip" ? "cheer" : "wave";
      }
    } else {
      const dirToLast = Math.sign(lastX - baseX) || 1;
      const env = Math.sin(clamp((r - 0.1) / 0.9, 0, 1) * Math.PI);
      facingOverride = r > 0.14 && r < 0.88 ? dirToLast : null;
      rotY = dirToLast * 0.3 * env;
      headYaw = dirToLast * 0.28 * env;
      if (r >= 0.44 && r <= 0.92) {
        actionClip = "nod";
        hopY = 0.04 * Math.sin(((r - 0.44) / 0.48) * Math.PI);
      }
    }
    return {
      hidden: false,
      entering: false,
      worldX: baseX,
      hopY,
      facingOverride,
      rotY,
      headYaw,
      actionClip,
    };
  }

  // 2. Otherwise, if another newcomer is currently walking in from the wings, glance over to welcome them.
  if (!singingNow) {
    for (const [otherCanon, otherFirst] of firstBeatByCast) {
      if (otherCanon === canon) continue;
      if (beat >= otherFirst - 2.8 && beat < otherFirst + 0.4) {
        const otherX = slotXsByCastId[otherCanon] ?? 0;
        const dir = Math.sign(otherX - baseX) || 1;
        const w = Math.sin(clamp((beat - (otherFirst - 2.8)) / 3.2, 0, 1) * Math.PI);
        headYaw = dir * 0.28 * w;
        rotY = dir * 0.16 * w;
        facingOverride = w > 0.35 ? dir : null;
        break;
      }
    }
  }

  return {
    hidden: false,
    entering: false,
    worldX: baseX,
    hopY: 0,
    facingOverride,
    rotY,
    headYaw,
    actionClip: null,
  };
}
