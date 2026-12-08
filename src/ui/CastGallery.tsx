/**
 * Studio 404 Character Bible Gallery (`?cast`, `S-5`, `D-9`):
 * Reads 100% of all 20 Studio 404 characters, portraits, roles, CHIMERA voice parameters,
 * solo showcases, and verified Character Bible WebP clips from the single unified Bible manifest.
 */
import { useSyncExternalStore } from "react";
import { BIBLE_SOLO_ORDER } from "../choir/bibleSolos.ts";
import { CAST_MANIFEST } from "../choir/castManifest.ts";
import { FARM_CAST_CHARACTERS } from "../choir/farmCastManifest.ts";
import { noteName } from "../choir/music.ts";
import { SKITS } from "../choir/skits.ts";
import { SONGBOOK } from "../choir/songbook.ts";
import { resolveSongCastId } from "../choir/songCasting.ts";
import { CAST } from "../choir/voices.ts";
import { listProceduralProps } from "../stage/proceduralRegistry.ts";
import { REAL_SETPIECE_GLBS } from "../stage/stageWorlds.ts";
import {
  getAssetSlotSnapshot,
  resolveCastPortraitUrl,
  subscribeAllAssetSlots,
} from "../stage/studio404AssetSlots.ts";

function findFeaturedActForCast(castId: string): {
  readonly songId?: string;
  readonly songTitle?: string;
  readonly skitId?: string;
  readonly skitTitle?: string;
} {
  let songId: string | undefined;
  let songTitle: string | undefined;
  for (const entry of SONGBOOK) {
    const piece = entry.make();
    const ids = piece.stage?.filter((x) => x !== "band") ?? piece.tracks.map((t) => t.id);
    if (ids.some((vid) => resolveSongCastId(vid, true, piece.title) === castId)) {
      songId = entry.id;
      songTitle = entry.song.title;
      break;
    }
  }
  let skitId: string | undefined;
  let skitTitle: string | undefined;
  for (const skit of SKITS) {
    if (skit.scenes.some((scene) => scene.some((line) => resolveSongCastId(line.who, true, skit.title) === castId))) {
      skitId = skit.id;
      skitTitle = skit.title;
      break;
    }
  }
  return { songId, songTitle, skitId, skitTitle };
}

export function CastGallery() {
  useSyncExternalStore(subscribeAllAssetSlots, getAssetSlotSnapshot, getAssetSlotSnapshot);
  return (
    <main className="min-h-screen bg-[#17110f] px-4 py-5 text-[#fff4df] sm:px-8" data-testid="cast-gallery">
      <div className="mx-auto max-w-6xl">
        <header className="mb-5 flex flex-wrap items-baseline justify-between gap-3">
          <div>
            <h1 className="text-3xl font-bold">Studio 404 Character Bibles</h1>
            <p className="mt-1 text-xs text-[#c7b194]">
              {BIBLE_SOLO_ORDER.length} canonical characters · single Character Bible manifest + live CHIMERA voices
            </p>
          </div>
          <div className="flex gap-4 text-sm underline">
            <a href="/">Live Console</a>
            <a href="?inspector">3D Inspector</a>
            <a href="?scale">Size Chart</a>
            <a href="?watch=tabby-solo">Theater</a>
            <a href="?kids">Kids Farm (Separate)</a>
          </div>
        </header>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {BIBLE_SOLO_ORDER.map((entry) => {
            const ch = CAST_MANIFEST.characters[entry.castId];
            if (!ch) return null;
            const voice = CAST.find((v) => v.id === entry.voiceId);
            const act = findFeaturedActForCast(entry.castId);
            const featuredId = act.songId ?? entry.lessonId;
            const featuredTitle = act.songTitle ?? entry.songTitle;
            const heroUrl = resolveCastPortraitUrl(ch.id, ch.portraitUrl);
            const regText = voice
              ? `${noteName(voice.register[0])}–${noteName(voice.register[1])} · ${(voice.size ?? 1).toFixed(2)}× airway`
              : `${ch.heightDu} DU`;

            return (
              <article
                key={ch.id}
                data-cast-card={ch.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#705342] bg-[#241a15]"
              >
                <a
                  href={`?watch=${encodeURIComponent(entry.lessonId)}`}
                  aria-label={`Watch ${ch.displayName} in ${entry.songTitle}`}
                  className="block flex-1 p-3 hover:bg-[#2d211b] transition-colors"
                >
                  <div className="flex aspect-square w-full items-center justify-center rounded-lg bg-black/35 p-2">
                    <img
                      src={heroUrl}
                      alt={ch.displayName}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: ch.color, boxShadow: `0 0 8px ${ch.color}` }}
                    />
                    <h2 className="text-lg font-bold text-[#fff4df]">{ch.displayName}</h2>
                  </div>
                  <p className="mt-0.5 text-xs text-[#d6c2a5]">{ch.role}</p>
                  <p className="mt-1 font-mono text-[11px] text-[#8fe8cf]">{regText}</p>
                  <span className="mt-2 block text-xs font-semibold text-[#efd8a6]">
                    ▶ {entry.songTitle}
                  </span>
                </a>

                <div className="flex items-center justify-between gap-2 border-t border-[#59473d] px-3 py-1.5 text-[11px] text-[#c7b194]">
                  <a href={`?watch=${encodeURIComponent(featuredId)}`} className="truncate underline hover:text-white">
                    {featuredTitle}
                  </a>
                  <div className="flex shrink-0 items-center gap-2">
                    <a
                      href={`?inspector=${encodeURIComponent(ch.id)}`}
                      className="font-semibold text-[#D9A75C] underline hover:text-white"
                    >
                      3D
                    </a>
                    <span className="font-mono text-[10px] text-emerald-300">
                      {Object.keys(ch.clips).length} clips
                    </span>
                  </div>
                </div>

                <details className="border-t border-[#59473d] px-3 py-2 text-xs">
                  <summary className="cursor-pointer text-[#e3bd7f]">Bible clips ({Object.keys(ch.clips).length})</summary>
                  <ul className="mt-2 space-y-1.5">
                    {Object.entries(ch.clips).map(([clipKey, clip]) => (
                      <li key={clipKey} className="flex items-center justify-between gap-2">
                        <a href={clip.url} target="_blank" rel="noreferrer" className="underline hover:text-white">
                          {clipKey}
                        </a>
                        <span className="font-mono text-[10px] text-[#b9a386]">
                          {clip.frames}f · {clip.cols}×{clip.rows}
                        </span>
                      </li>
                    ))}
                  </ul>
                </details>
              </article>
            );
          })}
        </div>

        <section className="mt-10" data-testid="farm-3d-cast-gallery">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <h2 className="text-2xl font-bold text-[#fff4df]">Winter Farm School & Critters (3D GLB)</h2>
              <p className="mt-0.5 text-xs text-[#c7b194]">
                {Object.keys(FARM_CAST_CHARACTERS).length} validated 3D performers · click any card to open directly in the 3D Inspector
              </p>
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {Object.values(FARM_CAST_CHARACTERS).map((ch) => {
              const act = findFeaturedActForCast(ch.id);
              const watchHref = act.songId
                ? `?watch=${encodeURIComponent(act.songId)}`
                : act.skitId
                  ? `?watch=${encodeURIComponent(act.skitId)}`
                  : `?inspector=${encodeURIComponent(ch.id)}`;
              return (
              <article
                key={ch.id}
                data-cast-card={ch.id}
                className="flex flex-col overflow-hidden rounded-xl border border-[#705342] bg-[#241a15]"
              >
                <a
                  href={watchHref}
                  aria-label={act ? `Watch ${ch.displayName} in ${act.songTitle}` : `Inspect ${ch.displayName}`}
                  className="block flex-1 p-3 hover:bg-[#2d211b] transition-colors"
                >
                  <div className="flex aspect-square w-full items-center justify-center rounded-lg bg-black/35 p-2">
                    <img
                      src={resolveCastPortraitUrl(ch.id, ch.portraitUrl)}
                      alt={ch.displayName}
                      loading="lazy"
                      className="max-h-full max-w-full object-contain"
                    />
                  </div>
                  <div className="mt-2.5 flex items-center gap-1.5">
                    <span
                      className="size-2.5 shrink-0 rounded-full"
                      style={{ backgroundColor: ch.color, boxShadow: `0 0 8px ${ch.color}` }}
                    />
                    <h3 className="text-base font-bold text-[#fff4df]">{ch.displayName}</h3>
                  </div>
                  <p className="mt-0.5 text-xs text-[#d6c2a5]">{ch.role}</p>
                  <p className="mt-1 font-mono text-[11px] text-[#8fe8cf]">{ch.heightDu} DU · 3D GLB</p>
                  {act.songTitle && (
                    <span className="mt-2 block text-xs font-semibold text-[#efd8a6]">
                      ▶ {act.songTitle}
                    </span>
                  )}
                </a>
                <div className="flex items-center justify-between gap-2 border-t border-[#59473d] px-3 py-1.5 text-[11px] text-[#c7b194]">
                  {act?.skitId ? (
                    <a href={`?watch=${encodeURIComponent(act.skitId)}`} className="truncate underline hover:text-white">
                      Skit: {act.skitTitle}
                    </a>
                  ) : (
                    <a href={watchHref} className="truncate underline hover:text-white">
                      {act?.songTitle ?? "Stage"}
                    </a>
                  )}
                  <div className="flex shrink-0 items-center gap-2">
                    <a href={`?inspector=${encodeURIComponent(ch.id)}`} className="font-semibold text-[#D9A75C] underline hover:text-white">
                      3D
                    </a>
                    <span className="font-mono text-[10px] text-emerald-300">GLB</span>
                  </div>
                </div>
              </article>
              );
            })}
          </div>
        </section>

        <section className="mt-10" data-testid="props-and-worlds-3d-gallery">
          <div className="mb-3">
            <h2 className="text-2xl font-bold text-[#fff4df]">3D Stage Buildings & Craft PBR Props</h2>
            <p className="mt-0.5 text-xs text-[#c7b194]">
              Procedural PBR instruments + Winter Farm & Studio 404 3D architecture
            </p>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {listProceduralProps().map((prop) => (
              <a
                key={prop.castId}
                href={`?inspector=${encodeURIComponent(prop.castId)}`}
                className="flex flex-col justify-between rounded-xl border border-[#705342] bg-[#241a15] p-3 text-[#fff4df] no-underline hover:border-[#D9A75C] hover:bg-[#2d211b]"
              >
                <div className="text-sm font-bold">{prop.label}</div>
                <div className="mt-2 font-mono text-[11px] text-[#D9A75C]">Procedural PBR · Inspect 3D →</div>
              </a>
            ))}
            {Object.entries(REAL_SETPIECE_GLBS).map(([id, item]) => (
              <a
                key={id}
                href={`?inspector=${encodeURIComponent(id)}`}
                className="flex flex-col justify-between rounded-xl border border-[#705342] bg-[#241a15] p-3 text-[#fff4df] no-underline hover:border-[#D9A75C] hover:bg-[#2d211b]"
              >
                <div className="text-sm font-bold">{item.label}</div>
                <div className="mt-2 font-mono text-[11px] text-[#8fe8cf]">3D GLB Setpiece · Inspect 3D →</div>
              </a>
            ))}
          </div>
        </section>
      </div>
    </main>
  );
}
