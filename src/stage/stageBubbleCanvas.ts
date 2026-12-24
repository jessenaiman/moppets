import * as THREE from "three";
import {
  clampProjectedBubblesToViewport, groupProjectedStageBubbles, speechDetailForTrack,
  type KaraokeWordSpan, type RawProjectedBubble, type TailSide,
} from "../choir/bubbles/index.ts";
import type { Piece } from "../choir/musicTypes.ts";
import { canonicalCastId, resolveStageVoiceColor } from "../choir/voiceColors.ts";
import { CAST } from "../choir/voices.ts";

export interface PlacedStageBalloon {
  readonly key: string;
  readonly speakerLabel: string;
  readonly speakerColors: readonly string[];
  readonly accentColor: string;
  readonly text: string;
  readonly words: readonly KaraokeWordSpan[];
  readonly leftPx: number;
  readonly topPx: number;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly tailOffsetPx: number;
  readonly tailSide: TailSide;
}

const NAME_BY_ID = new Map(CAST.map((v) => [v.id, v.name]));
const displayName = (id: string) => NAME_BY_ID.get(canonicalCastId(id)) ?? id.toUpperCase();
const _proj = new THREE.Vector3();

function measureLines(words: readonly string[], maxChars: number): string[] {
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length > maxChars) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.length ? lines : [""];
}

function estimateBalloonSize(text: string, speakerLabel: string, scale: number): { width: number; height: number } {
  const fontPx = Math.round(18 * scale);
  const lines = measureLines(text.split(/\s+/).filter(Boolean), Math.max(18, Math.min(28, Math.round(text.length * 0.72 + 12))));
  const widest = Math.max(...lines.map((l) => l.length), speakerLabel.length * 0.72, 10);
  return {
    width: Math.max(132 * scale, Math.min(340 * scale, widest * fontPx * 0.54 + 38 * scale)),
    height: Math.max(54 * scale, 28 * scale + lines.length * (fontPx * 1.28) + 18 * scale),
  };
}

function collectRawBubbles(
  camera: THREE.PerspectiveCamera, piece: Piece, beat: number,
  actorPos: ReadonlyMap<string, THREE.Vector3>, actorHeights: ReadonlyMap<string, number>, width: number, height: number,
): RawProjectedBubble[] {
  camera.updateMatrixWorld(true);
  const raw: RawProjectedBubble[] = [];
  for (const [id, wp] of actorPos) {
    _proj.set(wp.x, wp.y + (actorHeights.get(id) ?? 1.0) + 0.14, wp.z).project(camera);
    const track = piece.tracks.find((t) => canonicalCastId(t.id) === canonicalCastId(id));
    const detail = speechDetailForTrack(piece, track, beat);
    raw.push({
      id, name: displayName(id), color: resolveStageVoiceColor(id),
      text: detail?.text ?? "", words: detail?.words ?? [],
      xPx: (_proj.x * 0.5 + 0.5) * width, yPx: (1 - (_proj.y * 0.5 + 0.5)) * height,
      visible: _proj.z >= -1 && _proj.z <= 1,
    });
  }
  return raw;
}

export function projectStageBalloons(params: {
  readonly camera: THREE.PerspectiveCamera;
  readonly piece: Piece;
  readonly beat: number;
  readonly active: boolean;
  readonly actorPos: ReadonlyMap<string, THREE.Vector3>;
  readonly actorHeights: ReadonlyMap<string, number>;
  readonly width: number;
  readonly height: number;
}): PlacedStageBalloon[] {
  const { camera, piece, beat, active, actorPos, actorHeights, width, height } = params;
  if (!active || width < 100 || height < 80) return [];
  const { groups, headAnchors } = groupProjectedStageBubbles(collectRawBubbles(camera, piece, beat, actorPos, actorHeights, width, height));
  if (!groups.length) return [];
  const scale = Math.max(0.75, Math.min(1.15, height / 720));
  const sized = groups.map((group) => ({ group, ...estimateBalloonSize(group.text, group.speakerLabel, scale) }));
  const placed = clampProjectedBubblesToViewport(
    sized.map((s) => ({ id: s.group.key, anchorX: s.group.anchorX, anchorY: s.group.anchorY, width: s.width, height: s.height })),
    { width, height, top: Math.round(48 * scale), right: Math.round(18 * scale), bottom: Math.round(24 * scale), left: Math.round(18 * scale), headGap: Math.round(12 * scale), tailInset: Math.round(20 * scale) },
    headAnchors,
  );
  const byId = new Map(sized.map((s) => [s.group.key, s]));
  return placed.map((p) => {
    const s = byId.get(p.id)!;
    return {
      key: s.group.key, speakerLabel: s.group.speakerLabel, speakerColors: s.group.speakerColors,
      accentColor: s.group.accentColor, text: s.group.text, words: s.group.words,
      leftPx: p.leftPx, topPx: p.topPx, widthPx: s.width, heightPx: s.height,
      tailOffsetPx: p.tailOffsetPx, tailSide: p.tailSide,
    };
  });
}
