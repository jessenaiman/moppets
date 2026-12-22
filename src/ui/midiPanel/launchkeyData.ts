import type { LaunchkeyKnobMode, LaunchkeyPadMode } from "../../choir/controller.ts";

export interface WhiteKeyDef {
  readonly offset: number;
  readonly name: string;
  readonly isC: boolean;
}

export interface BlackKeyDef {
  readonly offset: number;
  readonly name: string;
  readonly leftPct: number;
}

export const WHITE_KEY_OFFSETS: readonly WhiteKeyDef[] = [
  { offset: 0, name: "C", isC: true }, { offset: 2, name: "D", isC: false },
  { offset: 4, name: "E", isC: false }, { offset: 5, name: "F", isC: false },
  { offset: 7, name: "G", isC: false }, { offset: 9, name: "A", isC: false },
  { offset: 11, name: "B", isC: false }, { offset: 12, name: "C", isC: true },
  { offset: 14, name: "D", isC: false }, { offset: 16, name: "E", isC: false },
  { offset: 17, name: "F", isC: false }, { offset: 19, name: "G", isC: false },
  { offset: 21, name: "A", isC: false }, { offset: 23, name: "B", isC: false },
  { offset: 24, name: "C", isC: true },
];

// 15 white keys => each key spans 6.6667% width; black keys straddle boundaries.
export const BLACK_KEY_OFFSETS: readonly BlackKeyDef[] = [
  { offset: 1, name: "C#", leftPct: 4.4 }, { offset: 3, name: "D#", leftPct: 11.1 },
  { offset: 6, name: "F#", leftPct: 24.4 }, { offset: 8, name: "G#", leftPct: 31.1 },
  { offset: 10, name: "A#", leftPct: 37.8 }, { offset: 13, name: "C#", leftPct: 51.1 },
  { offset: 15, name: "D#", leftPct: 57.8 }, { offset: 18, name: "F#", leftPct: 71.1 },
  { offset: 20, name: "G#", leftPct: 77.8 }, { offset: 22, name: "A#", leftPct: 84.4 },
];

export const KNOB_MODE_OPTIONS: readonly { id: LaunchkeyKnobMode; label: string }[] = [
  { id: "mixer", label: "Mixer" },
  { id: "synth", label: "Voice" },
  { id: "mouth", label: "Mouth" },
];

export const PAD_MODE_OPTIONS: readonly { id: LaunchkeyPadMode; label: string }[] = [
  { id: "stage", label: "Stage" },
  { id: "beatbox", label: "Beatbox" },
];

export const SYNTH_KNOB_LABELS = ["VOL", "BRI", "TEN", "BRE", "RGH", "LRX", "SIZ", "VNT"] as const;
export const MOUTH_KNOB_LABELS = ["JAW", "TBX", "TBY", "LIP", "RND", "VEL", "TTY", "LAB"] as const;

export const STAGE_UTILITY_PADS: readonly { label: string; color: string; hint: string }[] = [
  { label: "PLAY", color: "#38d49c", hint: "Play / Pause" },
  { label: "SOLO", color: "#f0c16e", hint: "Toggle Solo" },
  { label: "MUTE", color: "#e06046", hint: "Mute Selected" },
  { label: "SAVE", color: "#7cc4ff", hint: "Save Mix" },
  { label: "SING", color: "#38d49c", hint: "Audition Note" },
  { label: "CLAP", color: "#f0c16e", hint: "Clap Gesture" },
  { label: "JUMP", color: "#a78bfa", hint: "Jump Gesture" },
  { label: "CHEER", color: "#fb7185", hint: "Cheer Gesture" },
];

export const BEATBOX_TOP_PADS: readonly { label: string; note: number; color: string }[] = [
  { label: "TOM", note: 40, color: "#f59e0b" }, { label: "HI-T", note: 41, color: "#fbbf24" },
  { label: "HH-C", note: 42, color: "#38bdf8" }, { label: "HH-P", note: 43, color: "#22d3ee" },
  { label: "RIDE", note: 48, color: "#818cf8" }, { label: "CRSH", note: 49, color: "#f472b6" },
  { label: "BELL", note: 50, color: "#fb923c" }, { label: "SPLS", note: 51, color: "#a3e635" },
];

export const BEATBOX_BOT_PADS: readonly { label: string; note: number; color: string }[] = [
  { label: "KICK", note: 36, color: "#e06046" }, { label: "RIM", note: 37, color: "#f0c16e" },
  { label: "SNAR", note: 38, color: "#38d49c" }, { label: "CLAP", note: 39, color: "#34d399" },
  { label: "SHAK", note: 44, color: "#60a5fa" }, { label: "LO-T", note: 45, color: "#fb923c" },
  { label: "HH-O", note: 46, color: "#38bdf8" }, { label: "MID-T", note: 47, color: "#facc15" },
];

export function isLaunchkeyInputName(name: string): boolean {
  return /launchkey/i.test(name);
}
