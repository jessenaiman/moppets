import { SONGBOOK } from "../choir/songbook.ts";
import { isEnsembleSong } from "../choir/songCasting.ts";
import { SKITS } from "../choir/skits.ts";
import { CAST } from "../choir/voices.ts";
import { resolvePerformerIdentity } from "../choir/performer.ts";
import type { Lesson } from "./choirStores.ts";

export interface CatalogEntry {
  id: Lesson;
  title: string;
  label: string;
  category: "solo" | "choir" | "skit";
  isEnsemble?: boolean;
  bpm: number;
  keyLabel: string;
  cast: { id: string; artKey: string; name: string; color: string }[];
  leadColor: string;
  accentB: string;
}

function resolveCatalogCast(ids: readonly string[], title: string, studio404: boolean) {
  const unique = [...new Set(ids)].filter((id) => id !== "band").slice(0, 4);
  return (unique.length ? unique : ["neon"]).map((id) => {
    const ident = resolvePerformerIdentity(CAST.find((v) => v.id === id) ?? CAST[0]!, studio404, title);
    return { id: ident.id, artKey: ident.artKey, name: ident.name, color: ident.color, accentB: ident.accentB };
  });
}

function songEntry(song: (typeof SONGBOOK)[number], studio404: boolean): CatalogEntry {
  const p = song.make();
  const stageIds = p.stage?.filter((id) => id !== "band");
  const castIds = stageIds?.length ? stageIds : p.tracks.map((t) => t.id);
  const cast = resolveCatalogCast(castIds, p.title, studio404);
  const isSolo = song.id !== "intro" && (castIds.length <= 2 || /solo|take two|line\?|every button|ribbon/i.test(`${song.tab} ${p.title}`));
  const title = p.title.trim() || song.tab.trim() || song.id;
  return {
    id: song.id,
    title,
    label: song.id === "intro" ? "Start · The First Hello" : song.tab.trim() || title,
    category: isSolo ? "solo" : "choir",
    isEnsemble: isEnsembleSong({ id: song.id, title: p.title, tab: song.tab, stage: p.stage }),
    bpm: p.bpm,
    keyLabel: `${p.key} ${p.mode}`,
    cast,
    leadColor: cast[0]?.color ?? "#34D399",
    accentB: cast[1]?.color ?? cast[0]?.accentB ?? "#F5B851",
  };
}

export function buildCatalog(studio404: boolean, freshSkitTitle?: string): CatalogEntry[] {
  const entries: CatalogEntry[] = SONGBOOK.map((s) => songEntry(s, studio404));
  entries.push({
    id: "round", title: "The Jam Round", label: "Start · The Jam Round", category: "choir",
    bpm: 108, keyLabel: "D major", cast: resolveCatalogCast(["neon", "clank", "cue", "gruff"], "The Jam Round", studio404),
    leadColor: "#34D399", accentB: "#F5B851",
  });
  for (const skit of SKITS) {
    const title = skit.title.trim() || skit.id;
    const cast = resolveCatalogCast(skit.scenes.flatMap((sc) => sc.map((l) => l.who)), title, studio404);
    entries.push({ id: skit.id, title, label: title, category: "skit", bpm: 0, keyLabel: "Spoken Skit", cast, leadColor: cast[0]?.color ?? "#F5B851", accentB: cast[1]?.color ?? "#34D399" });
  }
  if (freshSkitTitle) {
    entries.push({ id: "newskit", title: freshSkitTitle, label: `New · ${freshSkitTitle}`, category: "skit", bpm: 0, keyLabel: "Spoken Skit", cast: resolveCatalogCast(["neon", "cue"], freshSkitTitle, studio404), leadColor: "#34D399", accentB: "#F5B851" });
  }
  return entries;
}
