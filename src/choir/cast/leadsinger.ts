import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

/** Cass (LeadSinger): Studio 404 Center-Front Co-Vocalist & Dual-Vocal EQ Switcher. */
export const leadsinger = new MoppetCharacter({
  id: "leadsinger",
  name: "Cass",
  role: "Center-front co-vocalist & dual-vocal EQ switcher",
  color: "#EC4899",
  body: { female: 0.45, child: 0 },
  size: 1.0,
  artic: { larynx: 0.14, velum: 0.05, root: 0.08, epilarynx: 0.36, ventricular: 0.04 },
  source: {
    tension: 0.56,
    breathiness: 0.14,
    roughness: 0.06,
    brightness: 0.48,
    pressure: 8.2,
    glide: 0.055,
    drift: 3.4,
    vibratoRate: 5.8,
  },
  vibrato: 34,
  register: [55, 76],
  octave: 0,
  level: 1.0,
  lyrics: introLyrics("leadsinger"),
  prop: "led",
  pad: "ah",
});
