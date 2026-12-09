/**
 * Projects active singing performers' 3D head positions to screen percentages
 * and computes live CHIMERA speech bubbles + karaoke chin captions.
 */
import * as THREE from "three";
import { speechDetailForTrack } from "../choir/bubbles.ts";
import { captionsFor } from "../choir/captions.ts";
import { ensembleStore } from "../choir/ensemble.ts";
import { moppetStore } from "../choir/store.ts";
import { beatSeconds, LEAD_IN } from "../choir/timeline.ts";
import { resolveVoiceColorPair } from "../choir/voiceColors.ts";
import type { GlbPerformer } from "../entities/glbPerformer.ts";

export interface ProjectedSpeechBubble {
  readonly castId: string;
  readonly displayName: string;
  readonly text: string;
  readonly accent: string;
  readonly leftPct: number;
  readonly topPct: number;
}

export interface CaptionFrameState {
  readonly bubbles: readonly ProjectedSpeechBubble[];
  readonly chinText: string;
  readonly chinSpeaker: string;
  readonly chinAccent: string;
}

const headVec = new THREE.Vector3();

export function computeCaptionFrame(
  performers: readonly GlbPerformer[],
  camera: THREE.PerspectiveCamera,
): CaptionFrameState {
  const ens = ensembleStore.getState();
  const playing = ens.status === "playing" || ens.status === "paused";
  if (!playing) {
    return { bubbles: [], chinText: "", chinSpeaker: "", chinAccent: "#F6D38E" };
  }

  const piece = moppetStore.getState().piece;
  const bs = beatSeconds(piece);
  const currentBeat = Math.max(0, (ens.time - LEAD_IN) / Math.max(0.05, bs));

  const bubbles: ProjectedSpeechBubble[] = [];
  for (const perf of performers) {
    const track =
      piece.tracks.find((t) => t.id === perf.id) ??
      (perf.id === "leadsinger" ? piece.tracks.find((t) => t.id === piece.lead) : undefined);
    if (!track) continue;
    const detail = speechDetailForTrack(piece, track, currentBeat);
    if (!detail || !detail.text) continue;

    perf.getHeadWorldPosition(headVec);
    headVec.project(camera);
    if (headVec.z > 1) continue;

    const leftPct = Math.max(12, Math.min(88, (headVec.x * 0.5 + 0.5) * 100));
    const topPct = Math.max(8, Math.min(62, (-headVec.y * 0.5 + 0.5) * 100 - 4));
    const colors = resolveVoiceColorPair(perf.id);
    bubbles.push({
      castId: perf.id,
      displayName: perf.spec.displayName,
      text: detail.text,
      accent: colors.stage,
      leftPct,
      topPct,
    });
  }

  // Active chin caption fallback/karaoke line
  const caps = captionsFor(piece);
  const activeCap = caps.find((c) => ens.time >= c.start && ens.time <= c.end);
  const chinText = activeCap?.text ?? bubbles[0]?.text ?? "";
  const chinSpeaker = activeCap?.who ?? bubbles[0]?.displayName ?? "";
  const chinAccent = bubbles[0]?.accent ?? "#F6D38E";

  return { bubbles, chinText, chinSpeaker, chinAccent };
}
