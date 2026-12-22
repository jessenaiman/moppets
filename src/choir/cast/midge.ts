import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

export const midge = new MoppetCharacter({
  id: "midge",
  name: "Midge",
  role: "Meter and keeper of room tone",
  color: "#71E5D0",
  body: { female: 0.82, child: 0.14 },
  size: 0.97,
  artic: { larynx: 0.27, root: 0.05, epilarynx: 0.25, velum: 0.03 },
  source: { tension: 0.51, roughness: 0.08, brightness: 0.41, breathiness: 0.04, pressure: 7.6, drift: 0, glide: 0.01 },
  vibrato: 0,
  register: [56, 73],
  octave: 0,
  level: 1,
  lyrics: introLyrics("midge"),
  prop: "dial",
  speechModulation: { hz: 67, depth: 0.78 },
});
