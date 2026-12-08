/**
 * Pure domain registry for Studio 404 unified v8-rooms Blender GLB spaces (`<200 LOC`).
 * Transform contract: x_three = -Y_bl, y_three = Z_bl - 0.408, z_three = 29.35 - X_bl.
 */
import type { StageWorldId } from "../stageWorlds.ts";
import type { CinemaCameraRigMode } from "../../play/playStudioTypes.ts";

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

export const STUDIO_404_V8_ROOMS: Readonly<Record<string, V8RoomLocationSpec>> = {
  theater: {
    id: "theater",
    centerX: 0,
    floorY: 0,
    centerZ: 0,
    facingYaw: 0,
    walkBounds: { minX: -4.5, maxX: 4.5, minZ: -4.5, maxZ: 4.5 },
    primaryGlb: "Z01_Center_Soundstage.glb",
    neighborGlbs: [
      "Z03_CRT_Wall_Crossover.glb",
      "Z02_Z09_Z10_North_Wing.glb",
      "Z04_Z07_South_Wing.glb",
      "Z05_Auditorium.glb",
    ],
  },
  "s404-control-booth": {
    id: "s404-control-booth",
    centerX: -7.8,
    floorY: 0,
    centerZ: 0.6,
    facingYaw: 0,
    walkBounds: { minX: -10.4, maxX: -5.8, minZ: -0.8, maxZ: 4.5 },
    primaryGlb: "Z02_Z09_Z10_North_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
  },
  "s404-crt-riser": {
    id: "s404-crt-riser",
    centerX: 0,
    floorY: 0.297,
    centerZ: -3.45,
    facingYaw: 0,
    walkBounds: { minX: -4.5, maxX: 4.5, minZ: -6.0, maxZ: -1.0 },
    primaryGlb: "Z03_CRT_Wall_Crossover.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb", "Z11_Deep_Archive_Vault.glb"],
  },
  "s404-workbench": {
    id: "s404-workbench",
    centerX: 8.3,
    floorY: 0,
    centerZ: -1.2,
    facingYaw: 0,
    walkBounds: { minX: 5.8, maxX: 10.4, minZ: -4.8, maxZ: 4.8 },
    primaryGlb: "Z04_Z07_South_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
  },
  "s404-auditorium": {
    id: "s404-auditorium",
    centerX: 0,
    floorY: -0.758,
    centerZ: 9.85,
    facingYaw: 0,
    walkBounds: { minX: -6.8, maxX: 6.8, minZ: 5.6, maxZ: 21.0 },
    primaryGlb: "Z05_Auditorium.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb", "Z06_Lobby_Atrium.glb"],
  },
  "s404-habitat-map": {
    id: "s404-habitat-map",
    centerX: 0,
    floorY: -0.408,
    centerZ: 26.55,
    facingYaw: 0,
    walkBounds: { minX: -7.4, maxX: 7.4, minZ: 22.2, maxZ: 32.0 },
    primaryGlb: "Z06_Lobby_Atrium.glb",
    neighborGlbs: ["Z05_Auditorium.glb"],
  },
  "s404-club": {
    id: "s404-club",
    centerX: 8.0,
    floorY: 4.292,
    centerZ: 0.85,
    facingYaw: 0,
    walkBounds: { minX: 5.8, maxX: 10.4, minZ: -4.8, maxZ: 4.8 },
    primaryGlb: "Z04_Z07_South_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
  },
  "s404-spark-pit": {
    id: "s404-spark-pit",
    centerX: 7.8,
    floorY: -3.208,
    centerZ: -0.45,
    facingYaw: 0,
    walkBounds: { minX: 4.4, maxX: 10.2, minZ: -6.5, maxZ: 4.2 },
    primaryGlb: "Z08_B1_SparkPit_Subway.glb",
    neighborGlbs: ["Z04_Z07_South_Wing.glb"],
  },
  "s404-quiet-box": {
    id: "s404-quiet-box",
    centerX: -8.8,
    floorY: 0,
    centerZ: -3.65,
    facingYaw: 0,
    walkBounds: { minX: -10.4, maxX: -5.8, minZ: -5.6, maxZ: -1.5 },
    primaryGlb: "Z02_Z09_Z10_North_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
  },
  "makers-bridge": {
    id: "makers-bridge",
    centerX: -8.2,
    floorY: 4.292,
    centerZ: 0.85,
    facingYaw: 0,
    walkBounds: { minX: -10.4, maxX: -5.8, minZ: -4.8, maxZ: 4.8 },
    primaryGlb: "Z02_Z09_Z10_North_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
  },
  "s404-deep-stacks": {
    id: "s404-deep-stacks",
    centerX: 0,
    floorY: 0,
    centerZ: -16.2,
    facingYaw: 0,
    walkBounds: { minX: -4.5, maxX: 4.5, minZ: -18.8, maxZ: -10.2 },
    primaryGlb: "Z11_Deep_Archive_Vault.glb",
    neighborGlbs: ["Z03_CRT_Wall_Crossover.glb"],
  },
};

export function isStudio404V8Location(worldId: StageWorldId): boolean {
  return Object.hasOwn(STUDIO_404_V8_ROOMS, worldId);
}

export function getStudio404V8RoomSpec(worldId: StageWorldId): V8RoomLocationSpec | null {
  return STUDIO_404_V8_ROOMS[worldId] ?? null;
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

export function resolveDualScaleBaseHeight(
  castScaleMode: CastScaleMode,
  cameraRigMode: CinemaCameraRigMode,
): { readonly use1x: boolean; readonly baseHeightM: number } {
  const use1x = castScaleMode === "1x" || (castScaleMode === "auto" && cameraRigMode === "moppet-eye");
  return {
    use1x,
    baseHeightM: use1x ? 0.254 : 0.635,
  };
}
