import { useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight, Search } from "lucide-react";
import { IconMusicStaff } from "./StudioIcons.tsx";
import { getSongWorldId } from "../../choir/songs.ts";
import { useMoppet } from "../choirStores.ts";
import { buildCatalog, type CatalogEntry } from "../SongNavigator.tsx";

type WorldFilter = "studio-404" | "farm" | "skits" | "all";
const WORLD_OPTIONS: readonly { id: WorldFilter; label: string; short: string }[] = [
  { id: "studio-404", label: "Studio 404", short: "404" },
  { id: "farm", label: "Farm / Winter", short: "Farm" },
  { id: "skits", label: "Skits", short: "Skits" },
  { id: "all", label: "All", short: "All" },
];

const FARM_RE = /winter|barn|pasture|pond|hoedown|pig|cow|hayley|maisy|sam|scout|hopper|whiskers|woolly|rusty|puddles|macdonald/i;

function matchesWorld(entry: CatalogEntry, filter: WorldFilter): boolean {
  if (filter === "all") return true;
  if (filter === "skits") return entry.category === "skit";
  const world = (getSongWorldId(entry.id) ?? getSongWorldId(entry.title) ?? "").toLowerCase();
  const isFarm = world.includes("farm") || world.includes("macdonald") || FARM_RE.test(`${entry.id} ${entry.title}`);
  return filter === "farm" ? entry.category !== "skit" && isFarm : entry.category !== "skit" && !isFarm;
}

function groupCatalog(entries: readonly CatalogEntry[]) {
  const skits = entries.filter((e) => e.category === "skit");
  const songs = entries.filter((e) => e.category !== "skit");
  const splitIdx = songs.findIndex((e) => e.id === "rock-royalty-404");
  const main = splitIdx > 0 ? songs.slice(0, splitIdx) : songs;
  const late = splitIdx > 0 ? songs.slice(splitIdx) : [];
  return [
    { heading: "Studio Songs", items: main },
    { heading: "Auditions & Rounds", items: late },
    { heading: "Skits & Roll Calls", items: skits },
  ].filter((g) => g.items.length > 0);
}

function SongOptionRow({ entry, active, onPick }: { entry: CatalogEntry; active: boolean; onPick: (id: string) => void }) {
  const meta = entry.bpm > 0 ? `${Math.round(entry.bpm)} BPM · ${entry.keyLabel}` : entry.keyLabel;
  return (
    <button
      type="button"
      role="option"
      aria-selected={active}
      data-song-id={entry.id}
      onClick={() => onPick(entry.id)}
      className={`group flex w-full items-center gap-2.5 rounded-lg border px-2.5 py-2 text-left transition cursor-pointer ${
        active
          ? "border-[#d9a453]/60 bg-[#2a2117] text-[#f4ecdd]"
          : "border-transparent text-[#dfd5c5] hover:border-[#3a3026] hover:bg-[#211b15]"
      }`}
    >
      <span
        className="flex shrink-0 items-center -space-x-1"
        aria-hidden="true"
      >
        {entry.cast.slice(0, 3).map((c) => (
          <span
            key={c.id}
            className="size-2.5 rounded-full border border-[#14110e]"
            style={{ backgroundColor: c.color }}
          />
        ))}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-xs font-semibold">{entry.label}</span>
        <span className="block truncate font-mono text-[10px] text-[var(--desk-ink-faint)] tabular-nums">{meta}</span>
      </span>
      {active ? (
        <span className="size-2 shrink-0 rounded-full bg-[#f0c16e] shadow-[0_0_6px_#f0c16e]" />
      ) : (
        <span className="rounded border border-[#3a3026] bg-[#14110d] px-1.5 py-0.5 font-mono text-[10px] uppercase tracking-wider text-[var(--desk-ink-faint)]">
          {entry.category}
        </span>
      )}
    </button>
  );
}

function SongPickerPopover(p: {
  groups: readonly { heading: string; items: CatalogEntry[] }[];
  lesson: string;
  query: string;
  setQuery: (q: string) => void;
  onPick: (id: string) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div
      data-testid="song-picker-menu"
      role="listbox"
      aria-label="Song catalog"
      className="absolute top-[calc(100%+6px)] left-0 z-50 flex w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-xl border border-[#564532] bg-[#181410] shadow-[0_18px_46px_rgba(0,0,0,0.68)]"
    >
      <div className="flex items-center gap-2 border-b border-[#342b22] bg-[#120f0c] px-2.5 py-2">
        <Search className="size-3.5 shrink-0 text-[#b7a994]" />
        <input
          ref={inputRef}
          type="search"
          aria-label="Search songs"
          value={p.query}
          onChange={(e) => p.setQuery(e.target.value)}
          placeholder="Search title, key, or BPM…"
          className="min-w-0 flex-1 bg-transparent text-xs text-[#f4ecdd] placeholder:text-[#9c8d79] focus:outline-none"
        />
      </div>
      <div className="max-h-[340px] space-y-3 overflow-y-auto p-2">
        {p.groups.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-[var(--desk-ink-faint)]">No songs match “{p.query}”.</div>
        ) : (
          p.groups.map((g) => (
            <div key={g.heading} className="space-y-0.5">
              <div className="flex items-center justify-between px-2 pb-1 font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-[#d9a453]">
                <span>{g.heading}</span>
                <span>{g.items.length}</span>
              </div>
              {g.items.map((entry) => (
                <SongOptionRow key={entry.id} entry={entry} active={entry.id === p.lesson} onPick={p.onPick} />
              ))}
            </div>
          ))
        )}
      </div>
    </div>
  );
}

function useCatalogMenu(world: WorldFilter, query: string) {
  const lesson = useMoppet((s) => s.lesson);
  const studio404 = useMoppet((s) => s.studio404);
  const freshSkitTitle = useMoppet((s) => s.freshSkit?.title);
  const catalog = useMemo(() => buildCatalog(studio404, freshSkitTitle), [studio404, freshSkitTitle]);
  const current = useMemo(() => catalog.find((e) => e.id === lesson) ?? catalog[0], [catalog, lesson]);
  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = catalog.filter((e) => {
      if (!matchesWorld(e, world)) return false;
      if (!q) return true;
      return `${e.label} ${e.title} ${e.id} ${e.keyLabel} ${Math.round(e.bpm)}`.toLowerCase().includes(q);
    });
    return groupCatalog(list);
  }, [catalog, world, query]);
  const flatItems = useMemo(() => groups.flatMap((g) => g.items), [groups]);
  return { lesson, current, groups, flatItems };
}

function WorldFilterTabs({ world, setWorld }: { world: WorldFilter; setWorld: (w: WorldFilter) => void }) {
  return (
    <div role="group" aria-label="World filter" className="hidden items-center rounded-lg border border-[#3a3026] bg-[#0f0c09] p-0.5 sm:inline-flex">
      {WORLD_OPTIONS.map((w) => (
        <button key={w.id} type="button" aria-pressed={world === w.id} onClick={() => setWorld(w.id)} title={w.label}
          className={`rounded-md px-2 py-1 text-[11px] font-semibold transition cursor-pointer ${world === w.id ? "bg-[#2a2219] text-[#f0c16e] shadow-[inset_0_1px_0_rgba(240,193,110,0.22)]" : "text-[var(--desk-ink-faint)] hover:text-[#f4ecdd]"}`}>
          <span className="xl:hidden">{w.short}</span><span className="hidden xl:inline">{w.label}</span>
        </button>
      ))}
    </div>
  );
}

function useDismissOnOutside(open: boolean, ref: React.RefObject<HTMLDivElement | null>, close: () => void) {
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) close(); };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("mousedown", onDown); window.removeEventListener("keydown", onKey); };
  }, [open, ref, close]);
}

export function SongPickerControl() {
  const [world, setWorld] = useState<WorldFilter>("studio-404");
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const setLesson = useMoppet((s) => s.setLesson);
  const wrapRef = useRef<HTMLDivElement>(null);
  const { lesson, current, groups, flatItems } = useCatalogMenu(world, query);
  useDismissOnOutside(open, wrapRef, () => setOpen(false));
  const meta = current && current.bpm > 0 ? `${Math.round(current.bpm)} BPM · ${current.keyLabel}` : current?.keyLabel ?? "Track";
  const handlePick = (id: string) => { setLesson(id); setOpen(false); setQuery(""); };
  const stepSong = (delta: 1 | -1) => {
    if (flatItems.length === 0) return;
    const idx = flatItems.findIndex((e) => e.id === lesson);
    const nextIdx = idx < 0 ? (delta > 0 ? 0 : flatItems.length - 1) : (idx + delta + flatItems.length) % flatItems.length;
    setLesson(flatItems[nextIdx]!.id);
  };
  const stepBtnCls = "inline-flex h-[34px] w-[24px] shrink-0 items-center justify-center rounded-lg border border-[#45382b] bg-[#110e0b] text-[var(--desk-ink-muted)] transition hover:border-[#d9a453] hover:text-[#f0c16e] disabled:opacity-40 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453]";

  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <WorldFilterTabs world={world} setWorld={setWorld} />
      <div className="flex min-w-0 items-center gap-1">
        <button type="button" data-testid="song-prev" aria-label="Previous song" title="Previous song" disabled={flatItems.length === 0} onClick={() => stepSong(-1)} className={stepBtnCls}>
          <ChevronLeft className="size-3.5" />
        </button>
        <div ref={wrapRef} className="relative min-w-0">
          <button type="button" data-testid="song-picker" aria-label="Song picker" aria-haspopup="listbox" aria-expanded={open} onClick={() => setOpen((v) => !v)}
            className="flex h-[34px] min-w-[152px] max-w-[230px] items-center gap-2 rounded-lg border border-[#45382b] bg-[#110e0b] px-2 text-left transition hover:border-[#d9a453]/70 cursor-pointer focus-visible:outline-2 focus-visible:outline-[#d9a453]">
            <IconMusicStaff className="size-3.5 shrink-0 text-[#d9a453]" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-xs font-semibold leading-tight text-[#f4ecdd]">{current?.label ?? lesson}</span>
              <span className="block truncate font-mono text-[10px] leading-tight text-[var(--desk-ink-faint)] tabular-nums">{meta}</span>
            </span>
            <ChevronDown className={`size-3.5 shrink-0 text-[var(--desk-ink-muted)] transition-transform ${open ? "rotate-180 text-[#f0c16e]" : ""}`} />
          </button>
          {open && <SongPickerPopover groups={groups} lesson={lesson} query={query} setQuery={setQuery} onPick={handlePick} />}
        </div>
        <button type="button" data-testid="song-next" aria-label="Next song" title="Next song" disabled={flatItems.length === 0} onClick={() => stepSong(1)} className={stepBtnCls}>
          <ChevronRight className="size-3.5" />
        </button>
      </div>
    </div>
  );
}
