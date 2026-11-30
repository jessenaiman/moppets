import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

/** Hertz: Tall 150 DU 90s wood-grain console CRT TV straight man. */
export const hertz = new MoppetCharacter({
  id: "hertz",
  name: "Hertz",
  role: "90s wood-grain console CRT TV",
  color: "#7be86b",
  body: { female: 0.54, child: 0.06 },
  size: 1.04,
  artic: { larynx: -0.22, velum: 0.12, root: -0.14, epilarynx: 0.02, ventricular: 0.16 },
  source: { tension: 0.42, breathiness: 0.12, roughness: 0.26, brightness: 0.16, pressure: 7.3, glide: 0.032, drift: 2.2, vibratoRate: 6.0 },
  vibrato: 10,
  register: [48, 64],
  octave: -12,
  level: 1.15,
  lyrics: introLyrics("hertz"),
  prop: "scope",
  pad: "oo",
});
