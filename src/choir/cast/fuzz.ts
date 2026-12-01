import { MoppetCharacter } from "./moppet.ts";

/** Fuzz: Spare Parts glowing vacuum-tube amp & yardstick-guitar shredder. */
export const fuzz = new MoppetCharacter({
  id: "fuzz",
  name: "Fuzz",
  role: "Spare Parts tube-amp lead guitarist",
  color: "#dfaa75",
  body: { female: 0.08, child: 0.04 },
  size: 1.0,
  artic: { larynx: 0.22, velum: 0.08, root: 0.14, epilarynx: 0.74, ventricular: 0.44 },
  source: { tension: 0.78, breathiness: 0.09, roughness: 0.64, brightness: 0.78, pressure: 8.6, glide: 0.044, drift: 5.4, vibratoRate: 6.4 },
  vibrato: 26,
  register: [44, 62],
  octave: -12,
  level: 0.94,
  lyrics: [
    "Twin warm tubes glow bright up on ten",
    "Yardstick neck rings out loud again",
    "Plum wool coat holds the vintage hiss",
    "No new cloud ever sounds like this",
  ],
  prop: "lamps",
  pad: "oo",
});
