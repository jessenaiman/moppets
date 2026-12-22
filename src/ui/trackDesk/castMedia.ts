export interface CastAvatar {
  readonly url: string;
  readonly kind: "portrait" | "cutout";
}

// Verified files on disk under public/cast/<id>/ (keeps zero 404 network errors).
const PORTRAIT_CAST_IDS = new Set([
  "chip", "clacker", "clank", "click", "cue", "deck", "folio", "fuzz",
  "gruff", "hertz", "latch", "moonbell", "neon", "ozzi", "tabby", "tally",
  "thrum", "tracker", "watt", "zap",
]);

const CUTOUT_CAST_IDS = new Set(["carbon", "leadsinger", "midge", "splice"]);

export function resolveCastAvatar(id: string): CastAvatar | null {
  const key = id.trim().toLowerCase();
  if (PORTRAIT_CAST_IDS.has(key)) {
    return { url: `/cast/${key}/portrait.webp`, kind: "portrait" };
  }
  if (CUTOUT_CAST_IDS.has(key)) {
    return { url: `/cast/${key}/cardboard-cutout.webp`, kind: "cutout" };
  }
  return null;
}

export function castInitials(name: string): string {
  const parts = name.trim().split(/[\s-]+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0]![0]!}${parts[1]![0]!}`.toUpperCase();
  return (parts[0] ?? "?").slice(0, 2).toUpperCase();
}

export function formatDbReadout(level: number): string {
  if (level <= 0.01) return "-∞ dB";
  const db = 20 * Math.log10(level);
  const sign = db >= 0.05 ? "+" : "";
  return `${sign}${db.toFixed(1)} dB`;
}

export function formatTimecode(sec: number, showTenths = false): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const whole = Math.floor(safe % 60);
  const base = `${mins}:${String(whole).padStart(2, "0")}`;
  return showTenths ? `${base}.${Math.floor((safe % 1) * 10)}` : base;
}
