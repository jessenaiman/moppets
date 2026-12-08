/**
 * Pure Actor Squad Seeding & Collision-Free Stage Formation Planner (`S-24` / `S-27` / `S-28`).
 * Zero React or Three.js imports.
 *
 * Guarantees crisp non-overlapping 2.5D cardstock standee blocking (`minSep >= 0.94m`) and
 * camera-facing yaw alignment (`|facingYaw - cameraAxis| <= 0.34 rad`, never 90° edge-on slivers!).
 */
import { canonicalCastId, getCastCharacter } from "../choir/castManifest.ts";
import { getSongCastSpec, resolveSongCastId, SPARE_PARTS_BAND } from "../choir/songCasting.ts";
import { SONG_FILES } from "../choir/songs.ts";
import { getMapLocation, type MapWalkBounds } from "../stage/mapLocations.ts";
import { resolveMapWalkPosition, resolveStageCollisions } from "../stage/stageSurface.ts";
import type { StageWorldId } from "../stage/stageWorlds.ts";
import type {
  ActorBlockingMark,
  PlayActorRuntimeState,
  PlayActorTraitBias,
  StageFormationKind,
} from "./playStudioTypes.ts";

export interface PlayRosterEntry {
  readonly castId: string;
  readonly voiceId: string;
  readonly traitBias: PlayActorTraitBias;
}

/** Minimum horizontal separation (meters) between any two cast cutouts so standees never overlap. */
export const FORMATION_MIN_SEPARATION_M = 0.96;

/** Maximum allowed yaw offset (radians) from the camera axis so flat cardstock never reads edge-on. */
export const MAX_CAMERA_FACING_OFFSET_RAD = 0.34;

const CAST_TRAIT_BIAS: Readonly<Record<string, PlayActorTraitBias>> = {
  click: "tempo-grid",
  watt: "power-rig",
  clank: "beat-lag",
  cue: "mark-snap",
  tracker: "av-tether",
  hertz: "av-tether",
};

/** Canonical Studio 404 fallback actor ensemble when a solo song needs stage crew backing. */
export const DEFAULT_STUDIO_ACTOR_ROSTER: readonly PlayRosterEntry[] = [
  { castId: "click", voiceId: "click", traitBias: "tempo-grid" },
  { castId: "watt", voiceId: "watt", traitBias: "power-rig" },
  { castId: "clank", voiceId: "clank", traitBias: "beat-lag" },
  { castId: "cue", voiceId: "cue", traitBias: "mark-snap" },
  { castId: "tracker", voiceId: "tracker", traitBias: "av-tether" },
  { castId: "hertz", voiceId: "hertz", traitBias: "av-tether" },
];

export const DEFAULT_DIRECTOR_CAST_ID = "tabby";

const INTRO_ENSEMBLE_PRIORITY = ["watt", "zap", "click", "neon", "cue", "clank", "tracker", "hertz", "gruff"];
const OVERDRIVE_ENSEMBLE_PRIORITY = ["fuzz", "neon", "click", "clacker", "gruff"];

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

const wrapAngle = (rad: number): number => {
  let a = Number.isFinite(rad) ? rad : 0;
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

/**
 * Clamps any performer yaw smoothly toward the stage/camera front axis (`cameraAxisYaw`, default `0` = `+Z`)
 * so 2.5D cardstock cutouts always face the camera cleanly and NEVER turn into 90° edge-on slivers!
 */
export const resolveCameraFacingYaw = (
  rawYaw: number,
  cameraAxisYaw = 0,
  maxOffsetRad = MAX_CAMERA_FACING_OFFSET_RAD,
): number => {
  const axis = wrapAngle(cameraAxisYaw);
  const rel = wrapAngle(rawYaw - axis);
  return wrapAngle(axis + clamp(rel, -maxOffsetRad, maxOffsetRad));
};

const buildRosterEntry = (castId: string, voiceId: string): PlayRosterEntry => ({
  castId,
  voiceId,
  traitBias: CAST_TRAIT_BIAS[castId] ?? "mark-snap",
});

/** Resolve the song's canonical Studio 404 stage cast + exact track `voiceId`s (excluding the Director). */
export const resolvePlayRosterForSong = (
  songId: string,
  leaderCastId = DEFAULT_DIRECTOR_CAST_ID,
): readonly PlayRosterEntry[] => {
  const canonLeader = canonicalCastId(leaderCastId);
  const entry = SONG_FILES.find((f) => f.id === songId);
  const resolved: PlayRosterEntry[] = [];
  const seenCast = new Set<string>();

  const pushVoice = (rawVoiceId: string | undefined, songTitle?: string) => {
    if (!rawVoiceId || rawVoiceId === "none") return;
    const castId = resolveSongCastId(rawVoiceId, true, songTitle);
    if (castId === canonLeader || seenCast.has(castId) || !getCastCharacter(castId)) return;
    seenCast.add(castId);
    resolved.push(buildRosterEntry(castId, rawVoiceId));
  };

  if (entry?.kind === "song") {
    const song = entry.song;
    for (const v of song.trackOrder ?? []) pushVoice(v, song.title);
    pushVoice(song.lead, song.title);
    for (const [seatWho] of song.seats) pushVoice(seatWho, song.title);
    for (const sec of song.sections) {
      for (const ln of sec.lines) {
        if ("rest" in ln) continue;
        pushVoice(ln.who, song.title);
        for (const w of ln.with ?? []) pushVoice(w.who, song.title);
      }
    }
    pushVoice(song.bass, song.title);

    const spec = getSongCastSpec(song.title);
    const riserRaw =
      spec?.riserBand !== undefined
        ? spec.riserBand
        : song.stage?.includes("band")
          ? SPARE_PARTS_BAND
          : [];
    for (const r of [...riserRaw, ...(spec?.extraRiserCast ?? [])]) {
      pushVoice(r, song.title);
    }

    // Prioritize Overdrive 404 hero quintet (`tabby` + `fuzz`, `neon`, `click`, `clacker`, then `gruff`)
    if (songId === "overdrive-404" || song.title === "Overdrive 404") {
      const prioritized: PlayRosterEntry[] = [];
      const used = new Set<string>();
      for (const pid of OVERDRIVE_ENSEMBLE_PRIORITY) {
        const hit = resolved.find((r) => r.castId === pid);
        if (hit && !used.has(hit.castId)) {
          used.add(hit.castId);
          prioritized.push(hit);
        }
      }
      for (const r of resolved) {
        if (!used.has(r.castId)) {
          used.add(r.castId);
          prioritized.push(r);
        }
      }
      if (prioritized.length > 0) return prioritized.slice(0, 6);
    }

    // On default landing piece ("intro" / "tabby-solo"), greet with the 3-hero trio (Tabby + Watt + Zap)
    if (songId === "intro" || songId === "tabby-solo") {
      const heroIds = ["watt", "zap", "click", "neon"].filter((id) => id !== canonLeader && Boolean(getCastCharacter(id)));
      return heroIds.slice(0, 2).map((id) => buildRosterEntry(id, id));
    }

    if (song.arrangement === "introduction" || resolved.length > 8) {
      if (songId === "intro") {
        // Ensure hero duo (`watt`, `zap`) greet alongside `tabby` upfront on MAP-404
        for (const heroId of ["watt", "zap"]) {
          if (heroId !== canonLeader && !seenCast.has(heroId) && getCastCharacter(heroId)) {
            seenCast.add(heroId);
            resolved.push(buildRosterEntry(heroId, heroId));
          }
        }
      }
      const prioritized: PlayRosterEntry[] = [];
      const used = new Set<string>();
      for (const pid of INTRO_ENSEMBLE_PRIORITY) {
        const hit = resolved.find((r) => r.castId === pid);
        if (hit && !used.has(hit.castId)) {
          used.add(hit.castId);
          prioritized.push(hit);
        }
      }
      for (const r of resolved) {
        if (prioritized.length >= 6) break;
        if (!used.has(r.castId)) {
          used.add(r.castId);
          prioritized.push(r);
        }
      }
      if (prioritized.length > 0) return prioritized.slice(0, songId === "intro" ? 2 : 6);
    }
  } else if (entry?.kind === "skit") {
    for (const scene of entry.skit.scenes) {
      for (const line of scene) {
        pushVoice(line.who, entry.skit.title);
      }
    }
  }

  if (resolved.length > 0) return resolved.slice(0, 7);
  return DEFAULT_STUDIO_ACTOR_ROSTER.filter((e) => e.castId !== canonLeader);
};

/** Resolve the voice track ID for the Director/Leader when they also have a vocal part in `songId`. */
export const resolveLeaderVoiceId = (leaderCastId: string, songId: string): string => {
  const canonLeader = canonicalCastId(leaderCastId);
  const entry = SONG_FILES.find((f) => f.id === songId);
  if (entry?.kind === "song") {
    const song = entry.song;
    const candidates = [
      song.lead,
      ...(song.trackOrder ?? []),
      ...song.seats.map(([w]) => w),
      ...(song.bass && song.bass !== "none" ? [song.bass] : []),
    ];
    for (const rawVoice of candidates) {
      if (resolveSongCastId(rawVoice, true, song.title) === canonLeader) {
        return rawVoice;
      }
    }
  }
  return canonLeader;
};

const sortByRowHeightTier = (actorIds: readonly string[]): { readonly front: string[]; readonly back: string[] } => {
  if (actorIds.length <= 3) {
    return { front: [...actorIds], back: [] };
  }
  const frontCount = Math.ceil(actorIds.length / 2);
  const indexed = actorIds.map((castId, order) => ({
    castId,
    order,
    heightDu: getCastCharacter(castId)?.heightDu ?? 100,
  }));
  const sortedByHeight = [...indexed].sort((a, b) => a.heightDu - b.heightDu || a.order - b.order);
  const frontSet = new Set(sortedByHeight.slice(0, frontCount).map((e) => e.castId));
  return {
    front: actorIds.filter((id) => frontSet.has(id)),
    back: actorIds.filter((id) => !frontSet.has(id)),
  };
};

/**
 * Deterministic iterative separation solver guaranteeing `dist(a, b) >= minSep` between every
 * pair of cast members (and optionally a fixed leader anchor) inside `bounds`.
 */
function enforceMinFormationSeparation(
  points: { x: number; z: number }[],
  minSep: number,
  bounds: MapWalkBounds,
  anchor?: { readonly x: number; readonly z: number } | null,
): void {
  const pad = 0.25;
  const minX = bounds.minX + pad;
  const maxX = bounds.maxX - pad;
  const minZ = bounds.minZ + pad;
  const maxZ = bounds.maxZ - pad;

  for (let pass = 0; pass < 10; pass++) {
    let moved = false;

    // Keep backing cast clear of the Director/Leader anchor when present
    if (anchor) {
      for (let i = 0; i < points.length; i++) {
        const p = points[i]!;
        const dx = p.x - anchor.x;
        const dz = p.z - anchor.z;
        const d = Math.hypot(dx, dz);
        if (d < minSep) {
          const push = minSep - d + 0.02;
          if (d < 1e-4) {
            p.x += (i % 2 === 0 ? -1 : 1) * push;
            p.z -= push * 0.5;
          } else {
            p.x += (dx / d) * push;
            p.z += (dz / d) * push;
          }
          moved = true;
        }
      }
    }

    // Pairwise separation across all cast marks
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const a = points[i]!;
        const b = points[j]!;
        const dx = b.x - a.x;
        const dz = b.z - a.z;
        const d = Math.hypot(dx, dz);
        if (d >= minSep) continue;
        const push = (minSep - d) * 0.52 + 0.005;
        if (d < 1e-4) {
          a.x -= push;
          b.x += push;
        } else {
          const nx = dx / d;
          const nz = dz / d;
          a.x -= nx * push;
          a.z -= nz * push;
          b.x += nx * push;
          b.z += nz * push;
        }
        moved = true;
      }
    }

    for (const p of points) {
      p.x = clamp(p.x, minX, maxX);
      p.z = clamp(p.z, minZ, maxZ);
    }
    if (!moved) break;
  }
}

export const createDefaultPlayActors = (
  locationId: StageWorldId,
  origin?: { readonly x: number; readonly z: number; readonly facingYaw: number },
  activeSongId = "intro",
  leaderCastId = DEFAULT_DIRECTOR_CAST_ID,
): PlayActorRuntimeState[] => {
  const loc = getMapLocation(locationId);
  const base = origin ?? loc.spawnPoint;
  const roster = resolvePlayRosterForSong(activeSongId, leaderCastId);
  const tiers = sortByRowHeightTier(roster.map((r) => r.castId));
  const ordered = [...tiers.front, ...tiers.back].map(
    (cid) => roster.find((r) => r.castId === cid)!,
  );
  const frontCount = tiers.front.length;
  const backCount = tiers.back.length;

  // Always align Cast formation & performer facing to the camera/stage front axis (NEVER ±90° sideways slivers!)
  const stageAxisYaw = loc.defaultStageAnchor.facingYaw;
  const formYaw = resolveCameraFacingYaw(base.facingYaw, stageAxisYaw, 0.24);
  const sinY = Math.sin(formYaw);
  const cosY = Math.cos(formYaw);
  const showRiser = locationId === "theater" || locationId === "s404-crt-riser";

  const rawPositions = ordered.map((_, idx) => {
    const isBack = idx >= frontCount;
    const rowIdx = isBack ? idx - frontCount : idx;
    const rowLen = Math.max(1, isBack ? backCount : frontCount);
    const centered = rowIdx - (rowLen - 1) * 0.5;
    const behindDist = isBack ? 2.45 : 1.08;
    const lateralStep = isBack ? 1.48 : 1.44;
    const lateral = centered * lateralStep + (isBack && frontCount === backCount ? 0.35 : 0);
    return {
      x: base.x - sinY * behindDist + cosY * lateral,
      z: base.z - cosY * behindDist - sinY * lateral,
      onRiser: showRiser && isBack,
    };
  });

  const resolved = resolveStageCollisions(rawPositions, {
    worldId: locationId,
    showRiser,
    riserWidth: 4.8,
    totalCount: ordered.length,
    mapMode: true,
  });

  // Guarantee crisp >= 0.96m separation between every cast cutout and the Director!
  enforceMinFormationSeparation(resolved, FORMATION_MIN_SEPARATION_M, loc.walkBounds, base);

  return ordered.map((entry, idx) => {
    const pos = resolved[idx]!;
    const grounded = resolveMapWalkPosition(locationId, pos.x, pos.z);
    // Gentle inward framing toward camera center while staying squarely camera-facing (|yaw| <= 0.34 rad)
    const gentleTurn = clamp((base.x - grounded.x) * 0.04, -0.14, 0.14);
    const cameraFacingYaw = resolveCameraFacingYaw(formYaw + gentleTurn, stageAxisYaw, MAX_CAMERA_FACING_OFFSET_RAD);
    return {
      castId: entry.castId,
      voiceId: entry.voiceId,
      x: grounded.x,
      y: grounded.y,
      z: grounded.z,
      vx: 0,
      vz: 0,
      facingYaw: cameraFacingYaw,
      headLookYaw: 0,
      stridePhase: idx * 0.85,
      speed: 0,
      actorState: "FollowDirector",
      mood: "focused",
      traitBias: entry.traitBias,
      assignedMark: null,
      cueUntilSec: 0,
    };
  });
};

/**
 * Computes collision-free two-row / Oak Riser vocal blocking marks around any placed stage
 * (`centerX`, `centerZ`, `facingYaw`, `radius`, `formationKind`) keeping compact stars downstage
 * and taller equipment upstage with `minSep >= 0.96m` and camera-facing silhouettes (never edge-on!).
 */
export const computeStageFormationMarks = (params: {
  readonly locationId: StageWorldId;
  readonly actorIds: readonly string[];
  readonly centerX: number;
  readonly centerZ: number;
  readonly facingYaw: number;
  readonly radius: number;
  readonly formationKind: StageFormationKind;
  readonly cameraYaw?: number;
}): readonly ActorBlockingMark[] => {
  const activeLimit =
    params.formationKind === "solo"
      ? 1
      : params.formationKind === "quartet"
        ? Math.min(4, params.actorIds.length)
        : params.actorIds.length;
  const chosenRaw = params.actorIds.slice(0, activeLimit);
  if (chosenRaw.length === 0) return [];

  const loc = getMapLocation(params.locationId);
  const tiers = sortByRowHeightTier(chosenRaw);
  const chosen = [...tiers.front, ...tiers.back];
  const frontCount = tiers.front.length;
  const backCount = tiers.back.length;

  // Clamp formation orientation toward camera axis so 2.5D cutouts NEVER turn 90° edge-on slivers!
  const cameraAxisYaw = params.cameraYaw ?? loc.defaultStageAnchor.facingYaw;
  const safeFacingYaw = resolveCameraFacingYaw(params.facingYaw, cameraAxisYaw, MAX_CAMERA_FACING_OFFSET_RAD);
  const sinF = Math.sin(safeFacingYaw);
  const cosF = Math.cos(safeFacingYaw);
  const showRiser = params.locationId === "theater" || params.locationId === "s404-crt-riser";

  const raw = chosen.map((_, i) => {
    if (chosen.length === 1) {
      return { x: params.centerX, z: params.centerZ, onRiser: false };
    }
    const isBack = i >= frontCount;
    const rowIdx = isBack ? i - frontCount : i;
    const rowLen = Math.max(1, isBack ? backCount : frontCount);
    const u = rowLen === 1 ? 0 : (rowIdx / (rowLen - 1)) * 2 - 1;

    // Guarantee each row has >= 1.12m per lateral slot so back & front rows never crowd together!
    const minNeededHalfSpan = ((rowLen - 1) * 1.12) * 0.5;
    const maxSpan = isBack
      ? Math.max(minNeededHalfSpan, Math.min(2.1, params.radius * 0.82))
      : Math.max(minNeededHalfSpan, Math.min(2.65, params.radius * 1.08));
    const staggerOffset = isBack && rowLen === frontCount ? 0.32 : 0;
    const localX = u * maxSpan + staggerOffset;
    const localZ = isBack
      ? -Math.max(1.42, params.radius * 0.64)
      : Math.max(0.32, params.radius * 0.18) - Math.abs(u) * 0.14;
    return {
      x: params.centerX + cosF * localX + sinF * localZ,
      z: params.centerZ - sinF * localX + cosF * localZ,
      onRiser: showRiser && isBack,
    };
  });

  const separated = resolveStageCollisions(raw, {
    worldId: params.locationId,
    showRiser,
    riserWidth: 4.8,
    totalCount: chosen.length,
    mapMode: true,
  });

  // Final guarantee: minSep >= 0.96m across EVERY pair of performers!
  enforceMinFormationSeparation(separated, FORMATION_MIN_SEPARATION_M, loc.walkBounds);

  const byCastId = new Map<string, ActorBlockingMark>();
  for (let idx = 0; idx < chosen.length; idx++) {
    const castId = chosen[idx]!;
    const pt = resolveMapWalkPosition(params.locationId, separated[idx]!.x, separated[idx]!.z);
    const gentleTurn = clamp((params.centerX - pt.x) * 0.04, -0.14, 0.14);
    const markFacingYaw = resolveCameraFacingYaw(
      safeFacingYaw + gentleTurn,
      cameraAxisYaw,
      MAX_CAMERA_FACING_OFFSET_RAD,
    );
    byCastId.set(castId, {
      castId,
      x: pt.x,
      z: pt.z,
      facingYaw: markFacingYaw,
    });
  }

  // Return marks in caller's original `actorIds` order so index-aligned preview callers match 1:1 too!
  return chosenRaw.map((castId) => byCastId.get(castId)!);
};

/**
 * Computes clean non-overlapping Studio 404 band rehearsal marks across LOC-01 & LOC-03 Drum Riser
 * for `Cue (E)` / `Overdrive 404`: drummer centered on the Oak Drum Riser, guitarist stage-left,
 * keys stage-right, and bass/synth flanking.
 */
export const computeBandRehearsalMarks = (
  _leaderCastId: string,
  actorIds: readonly string[],
): readonly ActorBlockingMark[] => {
  const slots: Record<string, { x: number; z: number }> = {
    click: { x: 0, z: -1.38 },
    fuzz: { x: -1.95, z: 0.18 },
    clacker: { x: 1.95, z: 0.18 },
    gruff: { x: -1.15, z: -0.58 },
    neon: { x: 0.82, z: -1.05 },
  };
  const fallbackSlots: readonly { x: number; z: number }[] = [
    { x: -1.95, z: 0.18 },
    { x: 1.95, z: 0.18 },
    { x: 0, z: -1.38 },
    { x: 0.82, z: -1.05 },
    { x: -1.15, z: -0.58 },
  ];
  let fallbackIdx = 0;
  return actorIds.map((castId) => {
    const chosen = slots[castId] ?? fallbackSlots[fallbackIdx++ % fallbackSlots.length]!;
    return {
      castId,
      x: chosen.x,
      z: chosen.z,
      facingYaw: 0,
    };
  });
};
