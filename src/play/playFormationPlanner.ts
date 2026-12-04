/**
 * Pure Actor Squad Seeding & Collision-Free Stage Formation Planner (`S-24` / `S-27` / `S-28`).
 * Zero React or Three.js imports.
 */
import { canonicalCastId, getCastCharacter } from "../choir/castManifest.ts";
import { getSongCastSpec, resolveSongCastId, SPARE_PARTS_BAND } from "../choir/songCasting.ts";
import { SONG_FILES } from "../choir/songs.ts";
import { getMapLocation } from "../stage/mapLocations.ts";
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

const INTRO_ENSEMBLE_PRIORITY = ["neon", "cue", "clank", "watt", "tracker", "hertz", "gruff", "click"];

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

    if (song.arrangement === "introduction" || resolved.length > 8) {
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
      if (prioritized.length > 0) return prioritized.slice(0, 6);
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
  const sinY = Math.sin(base.facingYaw);
  const cosY = Math.cos(base.facingYaw);
  const showRiser = locationId === "theater" || locationId === "s404-crt-riser";

  const rawPositions = ordered.map((_, idx) => {
    const isBack = idx >= frontCount;
    const rowIdx = isBack ? idx - frontCount : idx;
    const rowLen = Math.max(1, isBack ? backCount : frontCount);
    const centered = rowIdx - (rowLen - 1) * 0.5;
    const behindDist = isBack ? 2.65 : 1.05;
    const lateral = centered * (isBack ? 1.48 : 1.42);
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

  return ordered.map((entry, idx) => {
    const pos = resolved[idx]!;
    const grounded = resolveMapWalkPosition(locationId, pos.x, pos.z);
    return {
      castId: entry.castId,
      voiceId: entry.voiceId,
      x: grounded.x,
      y: grounded.y,
      z: grounded.z,
      vx: 0,
      vz: 0,
      facingYaw: base.facingYaw,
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
 * and taller equipment upstage with clear sightlines to the camera.
 */
export const computeStageFormationMarks = (params: {
  readonly locationId: StageWorldId;
  readonly actorIds: readonly string[];
  readonly centerX: number;
  readonly centerZ: number;
  readonly facingYaw: number;
  readonly radius: number;
  readonly formationKind: StageFormationKind;
}): readonly ActorBlockingMark[] => {
  const activeLimit =
    params.formationKind === "solo"
      ? 1
      : params.formationKind === "quartet"
        ? Math.min(4, params.actorIds.length)
        : params.actorIds.length;
  const chosenRaw = params.actorIds.slice(0, activeLimit);
  if (chosenRaw.length === 0) return [];

  const tiers = sortByRowHeightTier(chosenRaw);
  const chosen = [...tiers.front, ...tiers.back];
  const frontCount = tiers.front.length;
  const backCount = tiers.back.length;

  const sinF = Math.sin(params.facingYaw);
  const cosF = Math.cos(params.facingYaw);
  const showRiser = params.locationId === "theater" || params.locationId === "s404-crt-riser";

  const raw = chosen.map((_, i) => {
    if (chosen.length === 1) {
      return { x: params.centerX, z: params.centerZ, onRiser: false };
    }
    const isBack = i >= frontCount;
    const rowIdx = isBack ? i - frontCount : i;
    const rowLen = Math.max(1, isBack ? backCount : frontCount);
    const u = rowLen === 1 ? 0 : (rowIdx / (rowLen - 1)) * 2 - 1;
    const maxSpan = isBack ? Math.min(1.85, params.radius * 0.82) : Math.min(2.05, params.radius * 0.92);
    const localX = u * maxSpan;
    const localZ = isBack
      ? -Math.max(1.48, params.radius * 0.68)
      : Math.max(0.24, params.radius * 0.14) - Math.abs(u) * 0.12;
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

  return chosen.map((castId, idx) => {
    const pt = resolveMapWalkPosition(params.locationId, separated[idx]!.x, separated[idx]!.z);
    return {
      castId,
      x: pt.x,
      z: pt.z,
      facingYaw: params.facingYaw,
    };
  });
};
