/**
 * Show-world partition constants & pure catalog lookup selectors (`studio-404` vs `macdonald-farm`).
 */
import { SONGBOOK } from "../choir/songbook.ts";
import { SONG_FILES } from "../choir/songs.ts";
import { getSongCastSpec } from "../choir/songCasting.ts";
import { getMapLocation, listMapLocations, type MapLocationSpec } from "../stage/mapLocations.ts";
import type { StageWorldId } from "../stage/stageWorlds.ts";
import { DEFAULT_DIRECTOR_CAST_ID, DEFAULT_STUDIO_ACTOR_ROSTER } from "./playFormationPlanner.ts";
import type { ShowWorldId } from "./playStudioTypes.ts";

export const STUDIO_404_DIRECTOR_CHOICES: readonly string[] = [
  DEFAULT_DIRECTOR_CAST_ID,
  ...DEFAULT_STUDIO_ACTOR_ROSTER.map((r) => r.castId),
  "neon",
  "gruff",
  "chip",
  "zap",
  "clacker",
  "fuzz",
];

export const FARM_DIRECTOR_CHOICES: readonly string[] = [
  "old-macdonald",
  "miss-hayley",
  "sam",
  "maisy",
  "puddles",
  "rusty",
  "scout",
  "whiskers",
  "woolly",
];

export const DEFAULT_DIRECTOR_FOR_SHOW: Readonly<Record<ShowWorldId, string>> = {
  "studio-404": DEFAULT_DIRECTOR_CAST_ID,
  "macdonald-farm": "old-macdonald",
};

export const DEFAULT_SONG_FOR_SHOW: Readonly<Record<ShowWorldId, string>> = {
  "studio-404": "intro",
  "macdonald-farm": "hayley-winter-fiddle",
};

export const getShowForLocation = (locationId: StageWorldId): ShowWorldId => {
  const loc = getMapLocation(locationId);
  return loc.family === "farm" || locationId === "farm-world-map" ? "macdonald-farm" : "studio-404";
};

export const getLocationsForShow = (showId: ShowWorldId): readonly MapLocationSpec[] =>
  listMapLocations().filter((loc) => getShowForLocation(loc.id) === showId);

export const getDirectorChoicesForShow = (showId: ShowWorldId): readonly string[] =>
  showId === "macdonald-farm" ? FARM_DIRECTOR_CHOICES : STUDIO_404_DIRECTOR_CHOICES;

export const getSongShowId = (songId: string): ShowWorldId => {
  const entry = SONG_FILES.find((f) => f.id === songId);
  if (!entry) return "studio-404";
  const title = entry.kind === "song" ? entry.song.title : entry.kind === "skit" ? entry.skit.title : undefined;
  const spec = getSongCastSpec(title);
  if (spec?.worldId) {
    const loc = getMapLocation(spec.worldId as StageWorldId);
    if (loc && (loc.family === "farm" || spec.worldId === "farm-world-map")) {
      return "macdonald-farm";
    }
  }
  return "studio-404";
};

export const getSongsForShow = (showId: ShowWorldId): readonly (typeof SONGBOOK)[number][] =>
  SONGBOOK.filter((entry) => getSongShowId(entry.id) === showId);
