import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

/** Clank: tall metallic PC-tower baritone/tenor (`size: 1.08`) inheriting `MoppetCharacter` base. */
export const clank = new MoppetCharacter({
  id: "clank",
  name: "Clank",
  role: "The robot tenor",
  color: "#7f9a8c",
  size: 1.08,
  artic: { larynx: 0.1, velum: 0.01, root: 0.08, epilarynx: 0.72, ventricular: 0.12 },
  source: { tension: 0.74, breathiness: 0.02, roughness: 0.14, brightness: 0.76, pressure: 7.4, glide: 0.018, drift: 1.5, vibratoRate: 6.0 },
  vibrato: 0,
  register: [38, 50],
  octave: -24,
  level: 0.9,
  lyrics: introLyrics("clank"),
  prop: "lamps",
  pad: "bom",
  seat: 0,
});
