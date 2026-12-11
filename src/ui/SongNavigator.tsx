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

export function buildCatalog(studio404: boolean, freshSkitTitle?: string): CatalogEntry[] {
  const resolveCast = (ids: readonly string[], title: string) =>
    ([...new Set(ids)].filter((id) => id !== "band").slice(0, 4).length
      ? [...new Set(ids)].filter((id) => id !== "band").slice(0, 4)
      : ["neon"]
    ).map((id) => {
      const ident = resolvePerformerIdentity(CAST.find((v) => v.id === id) ?? CAST[0]!, studio404, title);
      return { id: ident.id, artKey: ident.artKey, name: ident.name, color: ident.color, accentB: ident.accentB };
    });

  const entries: CatalogEntry[] = SONGBOOK.map((song) => {
    const p = song.make();
    const stageIds = p.stage?.filter((id) => id !== "band");
    const castIds = stageIds?.length ? stageIds : p.tracks.map((t) => t.id);
    const cast = resolveCast(castIds, p.title);
    const isSolo =
      song.id !== "intro" &&
      (castIds.length <= 2 || /solo|take two|line\?|every button|ribbon/i.test(`${song.tab} ${p.title}`));
    const title = p.title.trim() || song.tab.trim() || song.id;
    const label = song.id === "intro" ? "Start · The First Hello" : song.tab.trim() || title;
    return {
      id: song.id,
      title,
      label,
      category: isSolo ? "solo" : "choir",
      isEnsemble: isEnsembleSong({ id: song.id, title: p.title, tab: song.tab, stage: p.stage }),
      bpm: p.bpm,
      keyLabel: `${p.key} ${p.mode}`,
      cast,
      leadColor: cast[0]?.color ?? "#34D399",
      accentB: cast[1]?.color ?? cast[0]?.accentB ?? "#F5B851",
    };
  });

  entries.push({
    id: "round",
    title: "The Jam Round",
    label: "Start · The Jam Round",
    category: "choir",
    bpm: 108,
    keyLabel: "D major",
    cast: resolveCast(["neon", "clank", "cue", "gruff"], "The Jam Round"),
    leadColor: "#34D399",
    accentB: "#F5B851",
  });

  for (const skit of SKITS) {
    const title = skit.title.trim() || skit.id;
    const cast = resolveCast(skit.scenes.flatMap((sc) => sc.map((l) => l.who)), title);
    entries.push({
      id: skit.id,
      title,
      label: title,
      category: "skit",
      bpm: 0,
      keyLabel: "Spoken Skit",
      cast,
      leadColor: cast[0]?.color ?? "#F5B851",
      accentB: cast[1]?.color ?? "#34D399",
    });
  }

  if (freshSkitTitle) {
    entries.push({
      id: "newskit",
      title: freshSkitTitle,
      label: `New · ${freshSkitTitle}`,
      category: "skit",
      bpm: 0,
      keyLabel: "Spoken Skit",
      cast: resolveCast(["neon", "cue"], freshSkitTitle),
      leadColor: "#34D399",
      accentB: "#F5B851",
    });
  }

  return entries;
}
