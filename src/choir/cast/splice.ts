import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

/** Splice: Studio 404 Dual-NAB Field Splicer Deck & Continuity Fixer. */
export const splice = new MoppetCharacter({
  id: "splice",
  name: "Splice",
  role: "Dual-NAB field splicer deck & continuity fixer",
  color: "#E6CA32",
  body: { female: 0.22, child: 0.12 },
  size: 0.96,
  artic: { larynx: 0.24, velum: 0.06, root: 0.05, epilarynx: 0.28, ventricular: 0 },
  source: {
    tension: 0.54,
    breathiness: 0.09,
    roughness: 0.09,
    brightness: 0.44,
    pressure: 7.5,
    glide: 0.04,
    drift: 2.6,
    vibratoRate: 6.2,
  },
  vibrato: 18,
  register: [58, 76],
  octave: 0,
  level: 0.98,
  lyrics: introLyrics("splice"),
  prop: "reels",
  pad: "ee",
});
