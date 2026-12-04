/**
 * Pure, zero-import-side-effect facade over CHIMERA's synchronous WASM JSON interface (`call`).
 * Unlike `@chimera/wasm/engine.ts` (which calls `call("catalog")` eagerly on import), this module
 * touches WASM only when a function is called—after `await initChimera()` has resolved.
 */
import { call, chimeraModule, chimeraReady } from "@chimera/wasm/chimera.ts";
import type {
  ArticKey,
  ArticSpec,
  BeatStep,
  BodyMix,
  Gesture,
  HumanArtic,
  Lang,
  Phrase,
  Plan,
  Segment,
  SkippedIpa,
  SungNote,
  Syllable,
} from "@chimera/wasm/types.ts";
import type { SpeechLang } from "./musicTypes.ts";

export { chimeraModule, chimeraReady };

export interface WordSpan {
  text: string;
  /** plan time (s) */
  t0: number;
  t1: number;
}

interface CatalogSubset {
  neutral: HumanArtic;
  articSpecs: Record<ArticKey, ArticSpec>;
  vowelTargets: Record<string, Record<string, { artic: Partial<HumanArtic>; formants: number[] }>>;
}

let cachedCatalog: CatalogSubset | null = null;

function catalog(): CatalogSubset {
  return (cachedCatalog ??= call<CatalogSubset>("catalog"));
}

export const neutralArtic = (): Readonly<HumanArtic> => catalog().neutral;
export const articSpecs = (): Readonly<Record<ArticKey, ArticSpec>> => catalog().articSpecs;
export const vowelTargets = () => catalog().vowelTargets;

export const hasHan = (text: string): boolean => /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]/u.test(text);

export function lyricsToSyllables(text: string, lang: Lang = "en"): Syllable[] {
  return call("lyricsToSyllables", { text, lang });
}

export function englishToPhrases(text: string): Phrase[] {
  return call("g2pPhrases", { text });
}

export function turkishPhrases(text: string): Phrase[] {
  return call("trPhrases", { text });
}

export function finnishPhrases(text: string): Phrase[] {
  return call("fiPhrases", { text });
}

export function tokenizeIpa(text: string): Segment[] {
  return call("tokenizeIpa", { text });
}

export function skippedIpa(text: string): SkippedIpa {
  return call("skippedIpa", { text });
}

export function plannedCounts(ipa: string[]): number[] {
  return call("plannedCounts", { ipa });
}

export function ipaToPhrases(text: string): Phrase[] {
  return text
    .split(/[|.?!]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({
      segments: tokenizeIpa(p),
      intonation: "statement" as const,
      pause: 0.3,
      words: [],
    }));
}

export function speechToPhrases(text: string, lang: SpeechLang = "en"): Phrase[] {
  if (lang === "ipa") return ipaToPhrases(text);
  if (lang === "tr") return turkishPhrases(text);
  if (lang === "fi") return finnishPhrases(text);
  return englishToPhrases(text);
}

/**
 * Each spoken word's exact `[t0, t1]` span in `plan` (`@chimera/ui/words.ts` over lazy `plannedCounts`).
 */
export function wordSpans(
  phrases: readonly { segments: Segment[]; words?: string[] }[],
  plan: Plan,
): WordSpan[] {
  const out: WordSpan[] = [];
  const counts = plannedCounts(phrases.flatMap((p) => p.segments.map((s) => s.ipa)));
  let k = 0;
  let j = 0;
  for (const p of phrases) {
    let wi = 0;
    let t0: number | null = null;
    let ipa = "";
    p.segments.forEach((s, i) => {
      const n = counts[k++] ?? 0;
      const first = plan.segments[j];
      const last = plan.segments[j + n - 1];
      j += n;
      if (!first || !last) return;
      t0 ??= first.t0;
      ipa += s.ipa;
      if (s.wordEnd || i === p.segments.length - 1) {
        out.push({ text: p.words?.[wi] ?? ipa, t0, t1: last.t1 });
        wi++;
        t0 = null;
        ipa = "";
      }
    });
  }
  return out;
}

export interface PlanPhrasesOptions {
  body: BodyMix;
  t0: number;
  rate?: number;
  f0?: number;
  intonation?: "statement" | "question" | "flat";
  accent?: number;
  openEnd?: boolean;
  sung?: boolean;
  englishSpeech?: boolean;
}

export function planPhrases(
  phrases: { segments: Segment[]; intonation?: "statement" | "question" | "flat"; pause?: number }[],
  options: PlanPhrasesOptions,
): Plan {
  return call("planPhrases", {
    phrases: phrases.map((p) => ({ segments: p.segments, intonation: p.intonation, pause: p.pause })),
    options,
  });
}

export function planSong(
  notes: SungNote[],
  options: { body: BodyMix; bpm: number; t0: number; vibrato: number },
): Plan {
  return call("planSong", { notes, options });
}

export function parseBeat(text: string): (BeatStep | null)[] {
  return call("parseBeat", { text });
}

export function beatReady(body: BodyMix): Partial<HumanArtic> {
  return call("beatReady", { body });
}

/** Async dictionary loader port injected by `src/app/wire.ts`; defaults to offline no-op for headless CLIs. */
export interface G2pLoaderPort {
  readonly englishLoaded: () => boolean;
  readonly mandarinLoaded: () => boolean;
  readonly loadEnglish: () => Promise<void>;
  readonly loadMandarin: () => Promise<void>;
  readonly ensureLyricsLexicons: (piece?: {
    tracks: readonly { phrases?: readonly string[]; events: readonly { text: string }[] }[];
  }) => Promise<void>;
}

const noopG2pLoader: G2pLoaderPort = {
  englishLoaded: () => true,
  mandarinLoaded: () => true,
  loadEnglish: async () => {},
  loadMandarin: async () => {},
  ensureLyricsLexicons: async () => {},
};

let activeG2pLoader: G2pLoaderPort = noopG2pLoader;

export function setG2pLoaderPort(port: G2pLoaderPort): void {
  activeG2pLoader = port;
}

export function getG2pLoader(): G2pLoaderPort {
  return activeG2pLoader;
}
