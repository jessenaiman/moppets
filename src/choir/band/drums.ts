export const BEAT_GM: Readonly<Record<string, number>> = {
  B: 36, K: 37, Pf: 38, "!": 39, "^K": 40, t: 42, "P!": 45, tss: 46, kch: 49, m: 60,
};

export const HUM_FROM = 60;
export const HUM_DOWN = 24;

export function beatAccent(velocity = 100): number {
  return Math.min(1.25, Math.max(0.4, velocity / 100));
}

const DRUM_MAP: Readonly<Record<number, string>> = {
  35: "B", 36: "B", 37: "K", 38: "Pf", 39: "!", 40: "^K",
  41: "P!", 43: "P!", 45: "P!", 47: "P!", 48: "P!", 50: "P!",
  42: "t", 44: "t", 51: "t", 53: "t", 59: "t", 46: "tss",
  49: "kch", 52: "kch", 55: "kch", 57: "kch",
};

export function drumPad(midi: number): string | null {
  return DRUM_MAP[midi] ?? null;
}
