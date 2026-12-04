/**
 * Local-Only Desktop Stage & Pop-Up Set Blocking Store (`localStageBlockingStore.ts`).
 *
 * Holds interactive `[baseX, baseZ, rotY, onRiser]` performer marks and `broadcastMic`
 * placements edited directly in `LiveStage3D` when `import.meta.env.DEV` is active,
 * and saves them cleanly to `src/choir/songStaging.json` via `/__songs/save-staging`.
 */
import { create } from "zustand";
import { getSongCastSpec } from "../choir/songCasting.ts";

export interface EditablePerformerMark {
  readonly baseX: number;
  readonly baseZ: number;
  readonly onRiser: boolean;
  readonly rotY?: number;
  readonly foldLayer?: number;
  readonly heightScale?: number;
  readonly instrument?: "kit" | "piano" | "boxes";
  readonly topY?: number;
  readonly sideTickerRig?: boolean;
}

export interface EditableSongStaging {
  readonly performerMarks: Readonly<Record<string, EditablePerformerMark>>;
  readonly broadcastMic?: { readonly x: number; readonly z: number; readonly scale: number };
  readonly pullTabStopX?: number;
}

export interface GsapStagePreviewRequest {
  readonly seq: number;
  readonly kind: "popup-take" | "impulse";
  readonly targetId: string | null;
}

interface LocalStageBlockingState {
  readonly bySong: Readonly<Record<string, EditableSongStaging>>;
  readonly saveStatus: string;
  readonly previewPullTabX: number | null;
  readonly gsapPreviewReq: GsapStagePreviewRequest | null;
  readonly cutoutReloadRevByCast: Readonly<Record<string, number>>;
  setPerformerMark: (
    songTitle: string,
    castId: string,
    patch: Partial<EditablePerformerMark>,
    fallback: { baseX: number; baseZ: number; onRiser: boolean },
  ) => void;
  setBroadcastMic: (songTitle: string, mic: { x: number; z: number; scale: number }) => void;
  setPullTabStopX: (songTitle: string, stopX: number | undefined) => void;
  setPreviewPullTabX: (stopX: number | null) => void;
  triggerGsapPreview: (kind: "popup-take" | "impulse", targetId: string | null) => void;
  notifyCutoutHotReload: (castId: string, rev: number) => void;
  saveSongToDisk: (songTitle: string) => Promise<void>;
  resetSongMarks: (songTitle: string) => Promise<void>;
}

const round2 = (v: number) => Math.round(v * 100) / 100;

export const useLocalStageBlocking = create<LocalStageBlockingState>((set, get) => ({
  bySong: {},
  saveStatus: "",
  previewPullTabX: null,
  gsapPreviewReq: null,
  cutoutReloadRevByCast: {},

  setPerformerMark: (songTitle, castId, patch, fallback) => {
    set((state) => {
      const baseSpec = getSongCastSpec(songTitle);
      const curSong = state.bySong[songTitle] ?? {
        performerMarks: { ...(baseSpec?.performerMarks ?? {}) },
        broadcastMic: baseSpec?.broadcastMic,
        pullTabStopX: baseSpec?.pullTabStopX,
      };
      const prevMark = curSong.performerMarks[castId] ?? fallback;
      const nextMark: EditablePerformerMark = {
        ...prevMark,
        ...patch,
        baseX: round2(patch.baseX ?? prevMark.baseX),
        baseZ: round2(patch.baseZ ?? prevMark.baseZ),
        onRiser: patch.onRiser ?? prevMark.onRiser,
        ...(patch.rotY !== undefined || prevMark.rotY !== undefined
          ? { rotY: round2(patch.rotY ?? prevMark.rotY ?? 0) }
          : {}),
        ...(patch.foldLayer !== undefined || prevMark.foldLayer !== undefined
          ? { foldLayer: Math.max(0, Math.min(9, Math.round(patch.foldLayer ?? prevMark.foldLayer ?? 0))) }
          : {}),
      };
      return {
        saveStatus: "Unsaved stage marks",
        bySong: {
          ...state.bySong,
          [songTitle]: {
            ...curSong,
            performerMarks: {
              ...curSong.performerMarks,
              [castId]: nextMark,
            },
          },
        },
      };
    });
  },

  setBroadcastMic: (songTitle, mic) => {
    set((state) => {
      const baseSpec = getSongCastSpec(songTitle);
      const curSong = state.bySong[songTitle] ?? {
        performerMarks: { ...(baseSpec?.performerMarks ?? {}) },
        broadcastMic: baseSpec?.broadcastMic,
        pullTabStopX: baseSpec?.pullTabStopX,
      };
      return {
        saveStatus: "Unsaved stage marks",
        bySong: {
          ...state.bySong,
          [songTitle]: {
            ...curSong,
            broadcastMic: {
              x: round2(mic.x),
              z: round2(mic.z),
              scale: round2(mic.scale),
            },
          },
        },
      };
    });
  },

  setPullTabStopX: (songTitle, stopX) => {
    set((state) => {
      const baseSpec = getSongCastSpec(songTitle);
      const curSong = state.bySong[songTitle] ?? {
        performerMarks: { ...(baseSpec?.performerMarks ?? {}) },
        broadcastMic: baseSpec?.broadcastMic,
        pullTabStopX: baseSpec?.pullTabStopX,
      };
      const nextSong: EditableSongStaging = {
        performerMarks: curSong.performerMarks,
        ...(curSong.broadcastMic ? { broadcastMic: curSong.broadcastMic } : {}),
        ...(typeof stopX === "number" && Number.isFinite(stopX) ? { pullTabStopX: round2(stopX) } : {}),
      };
      return {
        saveStatus: "Unsaved stage marks",
        bySong: {
          ...state.bySong,
          [songTitle]: nextSong,
        },
      };
    });
  },

  setPreviewPullTabX: (previewPullTabX) => set({ previewPullTabX }),

  triggerGsapPreview: (kind, targetId) =>
    set((state) => ({
      gsapPreviewReq: {
        seq: (state.gsapPreviewReq?.seq ?? 0) + 1,
        kind,
        targetId,
      },
    })),

  notifyCutoutHotReload: (castId, rev) =>
    set((state) => ({
      cutoutReloadRevByCast: {
        ...state.cutoutReloadRevByCast,
        [castId]: rev,
      },
    })),

  saveSongToDisk: async (songTitle) => {
    if (!import.meta.env.DEV) return;
    const entry = get().bySong[songTitle];
    if (!entry) {
      set({ saveStatus: "Nothing changed yet" });
      return;
    }
    set({ saveStatus: "Saving…" });
    try {
      const res = await fetch("/__songs/save-staging", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          songTitle,
          performerMarks: entry.performerMarks,
          broadcastMic: entry.broadcastMic ?? null,
          pullTabStopX: entry.pullTabStopX ?? null,
        }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error ?? `HTTP ${res.status}`);
      set({ saveStatus: "Saved to songStaging.json" });
    } catch (e) {
      set({ saveStatus: `Save failed: ${e instanceof Error ? e.message : String(e)}` });
    }
  },

  resetSongMarks: async (songTitle) => {
    set((state) => {
      const next = { ...state.bySong };
      delete next[songTitle];
      return { bySong: next, previewPullTabX: null, saveStatus: "Reset marks" };
    });
    if (!import.meta.env.DEV) return;
    try {
      await fetch("/__songs/save-staging", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ songTitle, reset: true }),
      });
    } catch {
      // ignore offline
    }
  },
}));
