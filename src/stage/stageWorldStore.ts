/**
 * Active 3D stage world selection store (`S-8`), decoupled from `src/audio/audio.ts`.
 */
import { create } from "zustand";
import type { StageWorldId } from "./stageWorlds.ts";

export interface StageWorldState {
  world: StageWorldId;
  setWorld: (world: StageWorldId) => void;
}

export const useStageWorld = create<StageWorldState>((set) => ({
  world: "theater",
  setWorld: (world) => set({ world }),
}));
