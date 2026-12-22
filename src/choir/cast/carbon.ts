import { introLyrics } from "../songs.ts";
import { MoppetCharacter } from "./moppet.ts";

/** Carbon: Studio 404 Forensic Timeline Auditor — bone-dry gravelly low bass, zero pitch flare. */
export const carbon = new MoppetCharacter({
  id: "carbon",
  name: "Carbon",
  role: "Forensic timeline auditor",
  color: "#E59A28",
  body: { female: 0, child: 0 },
  size: 1.38,
  artic: { larynx: -0.68, velum: 0.03, root: -0.18, epilarynx: 0.22, ventricular: 0.28 },
  source: {
    tension: 0.42,
    breathiness: 0.12,
    roughness: 0.34,
    fry: 0.18,
    brightness: 0.18,
    pressure: 7.6,
    glide: 0.025,
    drift: 1.2,
    vibratoRate: 4.5,
  },
  vibrato: 4,
  register: [43, 60],
  octave: -12,
  level: 0.96,
  lyrics: introLyrics("carbon"),
  prop: "dial",
  pad: "mm",
});
