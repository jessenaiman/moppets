/**
 * Single-source-of-truth Studio 404 v8-rooms registry derived from `v8RoomsIndex.json` (`<120 LOC`).
 * Transform contract: x_three = -Y_bl, y_three = Z_bl - 0.408, z_three = 29.35 - X_bl.
 * Note: `s404-habitat-map` is the legacy StageWorldId key reused for `LOC-06` `Z06_Lobby_Atrium.glb`.
 */
import type { CinemaCameraRigMode } from "../../play/playStudioTypes.ts";
import type { StageWorldId } from "../stageWorlds.ts";
import { duToMeters } from "./studio404DuMap.ts";
import v8RoomsIndex from "./v8RoomsIndex.json";

export type CastScaleMode = "auto" | "1x" | "2.5x";

export interface V8RoomLocationSpec {
  readonly id: StageWorldId;
  readonly centerX: number;
  readonly floorY: number;
  readonly centerZ: number;
  readonly facingYaw: number;
  readonly walkBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly primaryGlb: string;
  readonly neighborGlbs: readonly string[];
}

type RawLocationEntry = (typeof v8RoomsIndex.locations)["theater"];

function buildSpec(id: StageWorldId, raw: RawLocationEntry): V8RoomLocationSpec {
  return {
    id,
    centerX: raw.center_three[0],
    floorY: raw.center_three[1],
    centerZ: raw.center_three[2],
    facingYaw: 0,
    walkBounds: raw.walk_bounds,
    primaryGlb: raw.primary_glb,
    neighborGlbs: raw.neighbors,
  };
}

export const V8_STAGE_ORIGIN_BLENDER: readonly [number, number, number] = [
  v8RoomsIndex.origin_blender[0] ?? 29.35,
  v8RoomsIndex.origin_blender[1] ?? 0,
  v8RoomsIndex.origin_blender[2] ?? 0.408,
];
export const V8_STAGE_ROTATION_Y_RAD: number = v8RoomsIndex.rotation_y_rad;

export const STUDIO_404_V8_ROOMS = {
  theater: buildSpec("theater", v8RoomsIndex.locations.theater),
  "s404-control-booth": buildSpec("s404-control-booth", v8RoomsIndex.locations["s404-control-booth"]),
  "s404-crt-riser": buildSpec("s404-crt-riser", v8RoomsIndex.locations["s404-crt-riser"]),
  "s404-workbench": buildSpec("s404-workbench", v8RoomsIndex.locations["s404-workbench"]),
  "s404-auditorium": buildSpec("s404-auditorium", v8RoomsIndex.locations["s404-auditorium"]),
  "s404-habitat-map": buildSpec("s404-habitat-map", v8RoomsIndex.locations["s404-habitat-map"]),
  "s404-club": buildSpec("s404-club", v8RoomsIndex.locations["s404-club"]),
  "s404-spark-pit": buildSpec("s404-spark-pit", v8RoomsIndex.locations["s404-spark-pit"]),
  "s404-quiet-box": buildSpec("s404-quiet-box", v8RoomsIndex.locations["s404-quiet-box"]),
  "makers-bridge": buildSpec("makers-bridge", v8RoomsIndex.locations["makers-bridge"]),
  "s404-deep-stacks": buildSpec("s404-deep-stacks", v8RoomsIndex.locations["s404-deep-stacks"]),
} as const satisfies Partial<Record<StageWorldId, V8RoomLocationSpec>>;

export const MAX_ACTIVE_V8_SINGERS = 5;

const WORLD_TO_ZONE: Partial<Record<StageWorldId, string>> = {
  theater: "Z-01",
  "s404-control-booth": "Z-02",
  "s404-crt-riser": "Z-03",
  "s404-workbench": "Z-04",
  "s404-auditorium": "Z-05",
  "s404-habitat-map": "Z-06",
  "s404-club": "Z-07",
  "s404-spark-pit": "Z-08",
  "s404-quiet-box": "Z-09",
  "makers-bridge": "Z-10",
  "s404-deep-stacks": "Z-11",
};

export function getV8ZoneIdForWorld(worldId: StageWorldId): string | null {
  return WORLD_TO_ZONE[worldId] ?? null;
}

export function isStudio404V8Location(worldId: StageWorldId): boolean {
  return Object.hasOwn(STUDIO_404_V8_ROOMS, worldId);
}

export function getStudio404V8RoomSpec(worldId: StageWorldId): V8RoomLocationSpec | null {
  return (STUDIO_404_V8_ROOMS as Partial<Record<StageWorldId, V8RoomLocationSpec>>)[worldId] ?? null;
}

const SONG_ROOM_MAP: Readonly<Record<string, StageWorldId>> = {
  "tabby-solo": "theater",
  "borrowed-light": "theater",
  "close-up": "theater",
  "every-socket": "theater",
  intro: "theater",
  "tracker-hertz-cart": "s404-workbench",
  zap: "s404-workbench",
  "take-two": "s404-workbench",
  "deck-audition": "s404-control-booth",
  "tally-audition": "s404-control-booth",
  "hush-codebase": "s404-quiet-box",
  "two-taps-for-a-stamp": "s404-deep-stacks",
  "skit-letter": "s404-deep-stacks",
  "quiet-bar": "s404-crt-riser",
  "ozzi-audition": "s404-crt-riser",
  "skit-greenroom-toast": "s404-club",
  "one-more-thing": "s404-spark-pit",
  "late-answer": "s404-spark-pit",
  line: "s404-auditorium",
  "skit-rerun": "s404-auditorium",
  "skit-toaster": "s404-habitat-map",
  chip: "makers-bridge",
};

export function resolveCanonicalRoomForSong(songId: string): StageWorldId | null {
  return SONG_ROOM_MAP[songId] ?? null;
}

const TRUE_100_DU_METERS = duToMeters(100);
const WIDE_STAGE_DOUBLE_MULTIPLIER = 2.5;

export function resolveDualScaleBaseHeight(
  castScaleMode: CastScaleMode,
  cameraRigMode: CinemaCameraRigMode,
): { readonly use1x: boolean; readonly baseHeightM: number } {
  const use1x = castScaleMode === "1x" || (castScaleMode === "auto" && cameraRigMode === "moppet-eye");
  return {
    use1x,
    baseHeightM: use1x ? TRUE_100_DU_METERS : TRUE_100_DU_METERS * WIDE_STAGE_DOUBLE_MULTIPLIER,
  };
}
