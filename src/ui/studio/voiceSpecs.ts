import { ROUND_GROUPS, type Piece } from "../../choir/music.ts";
import { resolvePerformerIdentity } from "../../choir/performer.ts";
import { clefForVoice } from "../../choir/staffMath.ts";
import type { MoppetVoice } from "../../choir/voices.ts";
import { resolveVoiceColorPair } from "../../choir/voiceColors.ts";

export interface PieceVoiceSpec {
  readonly index: number;
  readonly id: string;
  readonly name: string;
  readonly group: string;
  readonly clef: "treble" | "bass";
  readonly paperColor: string;
  readonly darkColor: string;
  readonly charColor: string;
}

export function buildPieceVoiceSpecs(
  piece: Piece,
  voices: readonly MoppetVoice[],
  studio404: boolean,
): PieceVoiceSpec[] {
  const nonEmpty = piece.tracks.filter((t) => t.events.length > 0);
  return nonEmpty.map((tr, i) => {
    const v = voices.find((x) => x.id === tr.id);
    const ident = v ? resolvePerformerIdentity(v, studio404, piece.title) : null;
    const clef = clefForVoice(tr.events.map((e) => e.midi), v?.register);
    let group = clef === "bass" ? "Bass" : i === 0 ? "Lead" : "Treble";
    if (piece.kind === "round") {
      const gIdx = ROUND_GROUPS.findIndex((g) => g.includes(tr.id));
      if (gIdx >= 0) group = `Group ${gIdx + 1}`;
    }
    const colors = resolveVoiceColorPair(ident?.artKey ?? tr.id, i, ident?.color);
    return {
      index: i,
      id: tr.id,
      name: ident?.name ?? tr.id,
      group,
      clef,
      paperColor: colors.paper,
      darkColor: colors.stage,
      charColor: colors.stage,
    };
  });
}
