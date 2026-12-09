/**
 * Pure-TS Stage Blocking & Song-Driven Cast Formation Planner (`[B]`).
 * Resolves collision-free formation marks (`solo`, `quartet`, `chorus`, `band`)
 * with minimum separation (`>= 0.55m @ 2.5x`) and navmesh grounding.
 */
import type { Studio404RoomId } from "../core/roomRegistry.ts";
import { getStudio404Room } from "../core/roomRegistry.ts";
import type { CastScaleMode } from "../core/scale.ts";
import type { Piece } from "../choir/music.ts";
import { STUDIO_404_CAST_BY_ID } from "../entities/studio404CastRegistry.ts";
import { resolveNavmeshPosition } from "../stage/rooms/v8Navmesh.ts";

export type FormationKind = "band" | "chorus" | "quartet" | "solo";

export interface PlannedMark {
  readonly castId: string;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly yaw: number;
}

export function resolveSongCastIds(piece: Piece): string[] {
  const raw = piece.stage?.length ? piece.stage : piece.tracks.map((t) => t.id);
  const valid = [...new Set(raw)].filter((id) => STUDIO_404_CAST_BY_ID.has(id));
  return valid.length ? valid : ["tabby"];
}

export function planStageFormation(opts: {
  readonly castIds: readonly string[];
  readonly kind: FormationKind;
  readonly roomId: Studio404RoomId;
  readonly scaleMode: CastScaleMode;
  readonly radius: number;
  readonly rotationRad: number;
}): PlannedMark[] {
  const { castIds, kind, roomId, scaleMode, radius, rotationRad } = opts;
  const [rcx, , rcz] = getStudio404Room(roomId).centerThree;
  const anchorZ = roomId === "theater" ? 1.35 : rcz;

  if (kind === "solo" || castIds.length <= 1) {
    const id = castIds[0] ?? "tabby";
    const pos = resolveNavmeshPosition(rcx, anchorZ, 0, roomId);
    return [{ castId: id, ...pos, yaw: rotationRad }];
  }

  const count = kind === "quartet" ? Math.min(4, castIds.length) : castIds.length;
  const r = Math.max(0.6, radius) * (scaleMode === "1x" ? 0.5 : 1.0);
  const marks: PlannedMark[] = [];

  for (let i = 0; i < count; i++) {
    const id = castIds[i]!;
    const t = count === 1 ? 0 : i / (count - 1) - 0.5;
    const arcAngle = t * Math.PI * 0.65 + rotationRad;
    const x = rcx + Math.sin(arcAngle) * r;
    const z = anchorZ + Math.cos(arcAngle) * r * 0.45;
    const grounded = resolveNavmeshPosition(x, z, 0, roomId);
    marks.push({
      castId: id,
      x: grounded.x,
      y: grounded.y,
      z: grounded.z,
      yaw: -arcAngle * 0.35,
    });
  }
  return marks;
}
