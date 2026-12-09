/**
 * Canonical 11-Zone Studio 404 v8-Rooms Registry (`Z-01`..`Z-11`),
 * matching `public/worlds/studio-404/v8-rooms/rooms-index.json`.
 */
export type Studio404RoomId =
  | "theater"
  | "s404-control-booth"
  | "s404-crt-riser"
  | "s404-workbench"
  | "s404-auditorium"
  | "s404-habitat-map"
  | "s404-club"
  | "s404-spark-pit"
  | "s404-quiet-box"
  | "makers-bridge"
  | "s404-deep-stacks";

export type Studio404Level = "B1" | "1F" | "2F" | "3F";

export interface Studio404RoomSpec {
  readonly id: Studio404RoomId;
  readonly zoneCode: string;
  readonly name: string;
  readonly shortName: string;
  readonly level: Studio404Level;
  readonly primaryGlb: string;
  readonly neighborGlbs: readonly string[];
  readonly centerThree: readonly [number, number, number];
  readonly walkBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
}

export const V8_STAGE_ORIGIN_BLENDER = [29.35, 0.0, 0.408] as const;
export const V8_STAGE_ROTATION_Y_RAD = 1.570796 as const;

export const STUDIO_404_ROOMS: readonly Studio404RoomSpec[] = [
  {
    id: "theater",
    zoneCode: "Z-01",
    name: "Center Soundstage",
    shortName: "Soundstage",
    level: "1F",
    primaryGlb: "Z01_Center_Soundstage.glb",
    neighborGlbs: [
      "Z03_CRT_Wall_Crossover.glb",
      "Z02_Z09_Z10_North_Wing.glb",
      "Z04_Z07_South_Wing.glb",
      "Z05_Auditorium.glb",
    ],
    centerThree: [0.0, 0.0, 0.0],
    walkBounds: { minX: -4.5, maxX: 4.5, minZ: -4.5, maxZ: 4.5 },
  },
  {
    id: "s404-control-booth",
    zoneCode: "Z-02",
    name: "Control Booth",
    shortName: "Booth",
    level: "1F",
    primaryGlb: "Z02_Z09_Z10_North_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
    centerThree: [-7.8, 0.0, 0.6],
    walkBounds: { minX: -10.4, maxX: -5.8, minZ: -0.8, maxZ: 4.5 },
  },
  {
    id: "s404-crt-riser",
    zoneCode: "Z-03",
    name: "CRT Wall & Riser",
    shortName: "CRT Riser",
    level: "1F",
    primaryGlb: "Z03_CRT_Wall_Crossover.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb", "Z11_Deep_Archive_Vault.glb"],
    centerThree: [0.0, 0.297, -3.45],
    walkBounds: { minX: -4.5, maxX: 4.5, minZ: -6.0, maxZ: -1.0 },
  },
  {
    id: "s404-workbench",
    zoneCode: "Z-04",
    name: "Workbench Wing",
    shortName: "Workbench",
    level: "1F",
    primaryGlb: "Z04_Z07_South_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
    centerThree: [8.3, 0.0, -1.2],
    walkBounds: { minX: 5.8, maxX: 10.4, minZ: -4.8, maxZ: 4.8 },
  },
  {
    id: "s404-auditorium",
    zoneCode: "Z-05",
    name: "Auditorium",
    shortName: "Auditorium",
    level: "1F",
    primaryGlb: "Z05_Auditorium.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb", "Z06_Lobby_Atrium.glb"],
    centerThree: [0.0, -0.758, 9.85],
    walkBounds: { minX: -6.8, maxX: 6.8, minZ: 5.6, maxZ: 21.0 },
  },
  {
    id: "s404-habitat-map",
    zoneCode: "Z-06",
    name: "Lobby Atrium",
    shortName: "Lobby",
    level: "1F",
    primaryGlb: "Z06_Lobby_Atrium.glb",
    neighborGlbs: ["Z05_Auditorium.glb"],
    centerThree: [0.0, -0.408, 26.55],
    walkBounds: { minX: -7.4, maxX: 7.4, minZ: 22.2, maxZ: 32.0 },
  },
  {
    id: "s404-club",
    zoneCode: "Z-07",
    name: "Club 404",
    shortName: "Club 404",
    level: "2F",
    primaryGlb: "Z04_Z07_South_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
    centerThree: [8.0, 4.292, 0.85],
    walkBounds: { minX: 5.8, maxX: 10.4, minZ: -4.8, maxZ: 4.8 },
  },
  {
    id: "s404-spark-pit",
    zoneCode: "Z-08",
    name: "Spark Pit Subway",
    shortName: "Spark Pit",
    level: "B1",
    primaryGlb: "Z08_B1_SparkPit_Subway.glb",
    neighborGlbs: ["Z04_Z07_South_Wing.glb"],
    centerThree: [7.8, -3.208, -0.45],
    walkBounds: { minX: 4.4, maxX: 10.2, minZ: -6.5, maxZ: 4.2 },
  },
  {
    id: "s404-quiet-box",
    zoneCode: "Z-09",
    name: "Quiet Box",
    shortName: "Quiet Box",
    level: "1F",
    primaryGlb: "Z02_Z09_Z10_North_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
    centerThree: [-8.8, 0.0, -3.65],
    walkBounds: { minX: -10.4, maxX: -5.8, minZ: -5.6, maxZ: -1.5 },
  },
  {
    id: "makers-bridge",
    zoneCode: "Z-10",
    name: "Makers' Bridge",
    shortName: "Catwalk",
    level: "2F",
    primaryGlb: "Z02_Z09_Z10_North_Wing.glb",
    neighborGlbs: ["Z01_Center_Soundstage.glb"],
    centerThree: [-8.2, 4.292, 0.85],
    walkBounds: { minX: -10.4, maxX: -5.8, minZ: -4.8, maxZ: 4.8 },
  },
  {
    id: "s404-deep-stacks",
    zoneCode: "Z-11",
    name: "Deep Archive Vault",
    shortName: "Archive",
    level: "1F",
    primaryGlb: "Z11_Deep_Archive_Vault.glb",
    neighborGlbs: ["Z03_CRT_Wall_Crossover.glb"],
    centerThree: [0.0, 0.0, -14.45],
    walkBounds: { minX: -4.5, maxX: 4.5, minZ: -18.8, maxZ: -10.2 },
  },
];

const ROOM_MAP = new Map<string, Studio404RoomSpec>(STUDIO_404_ROOMS.map((r) => [r.id, r]));

export function isStudio404RoomId(id: string | null | undefined): id is Studio404RoomId {
  return Boolean(id && ROOM_MAP.has(id));
}

export function getStudio404Room(id: string): Studio404RoomSpec {
  return ROOM_MAP.get(id) ?? STUDIO_404_ROOMS[0]!;
}

export interface CadCameraPresetSpec {
  readonly id: string;
  readonly label: string;
  readonly roomId: Studio404RoomId;
  readonly pos: readonly [number, number, number];
  readonly target: readonly [number, number, number];
  readonly fov: number;
}

export const STUDIO_404_CAD_PRESETS: readonly CadCameraPresetSpec[] = [
  { id: "z01-apron", label: "Z-01 Apron Wide", roomId: "theater", pos: [0.0, 1.45, 5.1], target: [0.0, 0.75, -1.2], fov: 42 },
  { id: "z01-catwalk", label: "Z-01 Catwalk 3/4", roomId: "theater", pos: [-4.8, 4.4, 4.2], target: [0.2, 0.65, -1.2], fov: 44 },
  { id: "z01-booth-window", label: "Z-02 Booth Window", roomId: "s404-control-booth", pos: [-3.4, 1.35, 2.4], target: [-7.2, 0.9, 1.1], fov: 42 },
  { id: "z03-crt-wall", label: "Z-03 CRT Wall", roomId: "s404-crt-riser", pos: [0.0, 1.55, 0.4], target: [0.0, 1.1, -5.8], fov: 44 },
  { id: "z05-auditorium", label: "Z-05 House Reverse", roomId: "s404-auditorium", pos: [0.0, 1.9, 13.5], target: [0.0, 0.9, 0.0], fov: 45 },
];
