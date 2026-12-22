export const BUILTIN_GM_OUTPUT_ID = "builtin-gm";
export const BUILTIN_GM_SOUNDFONT_URL = "/soundfonts/GeneralUserGS.sf3";

export interface GmInstrumentOption {
  readonly id: string;
  readonly label: string;
  readonly program: number;
  readonly channel: number;
  readonly isDrums?: boolean;
}

export const GM_INSTRUMENT_PRESETS: readonly GmInstrumentOption[] = [
  { id: "epiano", label: "Clacker · Electric Piano (GM 5)", program: 4, channel: 11 },
  { id: "clav", label: "Clacker · Clavinet (GM 8)", program: 7, channel: 11 },
  { id: "bass", label: "Gruff · Electric Bass (GM 34)", program: 33, channel: 10 },
  { id: "synth-bass", label: "Gruff · Synth Bass (GM 39)", program: 38, channel: 10 },
  { id: "guitar", label: "Fuzz · Overdriven Guitar (GM 30)", program: 29, channel: 12 },
  { id: "clean-gtr", label: "Fuzz · Clean Jazz Guitar (GM 27)", program: 26, channel: 12 },
  { id: "lead-synth", label: "Zap · Square Lead Synth (GM 81)", program: 80, channel: 13 },
  { id: "saw-synth", label: "Zap · Sawtooth Lead (GM 82)", program: 81, channel: 13 },
  { id: "xylophone", label: "Moonbell · Xylophone (GM 14)", program: 13, channel: 14 },
  { id: "vibraphone", label: "Moonbell · Vibraphone (GM 12)", program: 11, channel: 14 },
  { id: "piano", label: "Acoustic Grand Piano (GM 1)", program: 0, channel: 0 },
  { id: "organ", label: "Drawbar Organ (GM 17)", program: 16, channel: 0 },
  { id: "strings", label: "String Ensemble (GM 49)", program: 48, channel: 0 },
  { id: "brass", label: "Brass Section (GM 62)", program: 61, channel: 0 },
  { id: "drums", label: "Click · Standard Drum Kit (Ch 10)", program: 0, channel: 9, isDrums: true },
] as const;
