/**
 * Canonical non-Z01 Studio 404 v8-rooms crew stations across Z-03..Z-11 (`<100 LOC`).
 * Coordinates are world-space meters grounded to `v8RoomsIndex.json` floor elevations.
 */
import type { StageWorldId } from "../stageWorlds.ts";

export interface V8RoomCrewStationSpec {
  readonly id: string;
  readonly worldId: StageWorldId;
  readonly zoneId: string;
  readonly heightDu: number;
  readonly pos: readonly [number, number, number];
  readonly yaw: number;
  readonly phase: number;
  readonly hasGlb: boolean;
}

export const V8_ROOM_CREW_STATIONS: readonly V8RoomCrewStationSpec[] = [
  // Z-03 CRT Wall & Drum Riser (`s404-crt-riser`)
  { id: "tally", worldId: "s404-crt-riser", zoneId: "Z-03", heightDu: 112, pos: [1.45, 0.297, -3.15], yaw: 0.18, phase: 0.3, hasGlb: true },
  // Z-04 Workbench & South Wing (`s404-workbench`)
  { id: "hertz", worldId: "s404-workbench", zoneId: "Z-04", heightDu: 150, pos: [7.35, 0.0, -2.55], yaw: -0.65, phase: 0.8, hasGlb: true },
  { id: "tracker", worldId: "s404-workbench", zoneId: "Z-04", heightDu: 75, pos: [8.35, 0.0, -1.85], yaw: -0.85, phase: 1.3, hasGlb: true },
  // Z-07 2F Club Mezzanine (`s404-club`)
  { id: "neon", worldId: "s404-club", zoneId: "Z-07", heightDu: 112, pos: [7.45, 4.292, 0.45], yaw: -0.45, phase: 1.8, hasGlb: true },
  { id: "clank", worldId: "s404-club", zoneId: "Z-07", heightDu: 108, pos: [8.55, 4.292, 1.35], yaw: -0.75, phase: 2.3, hasGlb: true },
  // Z-08 B1 Spark Pit & Subway (`s404-spark-pit`)
  { id: "zap", worldId: "s404-spark-pit", zoneId: "Z-08", heightDu: 92, pos: [6.85, -3.208, -0.95], yaw: -0.35, phase: 2.8, hasGlb: true },
  { id: "watt", worldId: "s404-spark-pit", zoneId: "Z-08", heightDu: 95, pos: [7.65, -3.208, -0.45], yaw: -0.45, phase: 3.3, hasGlb: true },
  { id: "ozzi", worldId: "s404-spark-pit", zoneId: "Z-08", heightDu: 108, pos: [8.45, -3.208, 0.15], yaw: -0.6, phase: 3.8, hasGlb: true },
  { id: "chip", worldId: "s404-spark-pit", zoneId: "Z-08", heightDu: 84, pos: [7.25, -3.208, 0.55], yaw: 0.25, phase: 4.3, hasGlb: true },
  // Z-09 Quiet Box (`s404-quiet-box`)
  { id: "latch", worldId: "s404-quiet-box", zoneId: "Z-09", heightDu: 84, pos: [-8.6, 0.0, -3.55], yaw: 0.55, phase: 4.8, hasGlb: false },
  // Z-10 2F Makers Bridge (`makers-bridge`)
  { id: "cue", worldId: "makers-bridge", zoneId: "Z-10", heightDu: 96, pos: [-8.55, 4.292, 0.15], yaw: 0.45, phase: 5.2, hasGlb: true },
  { id: "splice", worldId: "makers-bridge", zoneId: "Z-10", heightDu: 88, pos: [-7.65, 4.292, 1.05], yaw: 0.25, phase: 5.7, hasGlb: false },
  { id: "moonbell", worldId: "makers-bridge", zoneId: "Z-10", heightDu: 70, pos: [-8.15, 4.292, 1.95], yaw: 0.1, phase: 6.1, hasGlb: true },
  // Z-11 Deep Archive Vault (`s404-deep-stacks`)
  { id: "carbon", worldId: "s404-deep-stacks", zoneId: "Z-11", heightDu: 124, pos: [-1.25, 0.0, -14.15], yaw: 0.25, phase: 6.5, hasGlb: false },
  { id: "folio", worldId: "s404-deep-stacks", zoneId: "Z-11", heightDu: 96, pos: [0.05, 0.0, -14.55], yaw: 0.0, phase: 7.0, hasGlb: true },
  { id: "deck", worldId: "s404-deep-stacks", zoneId: "Z-11", heightDu: 98, pos: [1.35, 0.0, -14.15], yaw: -0.28, phase: 7.5, hasGlb: true },
];
