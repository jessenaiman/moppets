import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

/** Chip. His floppy's drive light blinks on each syllable. */
export const chip = new MoppetCharacter({
  id: "chip",
  name: "Chip",
  role: "The floppy-disk bird",
  color: "#d6b53a",
  body: { female: 0.45, child: 0.68 },
  size: 0.98,
  artic: { larynx: 0.62, velum: 0.02, root: 0.22, epilarynx: 0.28, ventricular: 0.1 },
  source: { tension: 0.52, breathiness: 0.12, roughness: 0.07, brightness: 0.26, pressure: 7.95, glide: 0.018, drift: 1.8, vibratoRate: 6.4 },
  vibrato: 8,
  register: [60, 76],
  octave: 0,
  level: 1.24,
  lyrics: introLyrics("chip"),
  prop: "led",
  pad: "oo",
});
