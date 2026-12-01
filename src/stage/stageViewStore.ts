import { create } from "zustand";

export type StageCameraPreset = "authored" | "wide" | "closeup" | "low-angle";
export type StageRigPreference = "auto-3d" | "multiplane-first";
export type StageCaptionMode = "bubbles" | "subtitles" | "off";
export type AppViewMode = "theater" | "studio";

export interface StageViewState {
  cameraMode: StageCameraPreset;
  rigPreference: StageRigPreference;
  variableStageEnabled: boolean;
  captionMode: StageCaptionMode;
  titleCardsEnabled: boolean;
  sheetOnly: boolean;
  resetOrbitTick: number;
  setCameraMode: (mode: StageCameraPreset) => void;
  setRigPreference: (pref: StageRigPreference) => void;
  toggleRigPreference: () => void;
  setVariableStageEnabled: (enabled: boolean) => void;
  setCaptionMode: (mode: StageCaptionMode) => void;
  setTitleCardsEnabled: (enabled: boolean) => void;
  setSheetOnly: (sheetOnly: boolean) => void;
  requestResetOrbit: () => void;
}

export const useStageView = create<StageViewState>((set) => ({
  cameraMode: "authored",
  rigPreference: "auto-3d",
  variableStageEnabled: true,
  captionMode: "bubbles",
  titleCardsEnabled: true,
  sheetOnly: typeof window !== "undefined" && new URLSearchParams(window.location.search).has("sheet"),
  resetOrbitTick: 0,
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setRigPreference: (rigPreference) => set({ rigPreference }),
  toggleRigPreference: () =>
    set((s) => ({ rigPreference: s.rigPreference === "auto-3d" ? "multiplane-first" : "auto-3d" })),
  setVariableStageEnabled: (variableStageEnabled) => set({ variableStageEnabled }),
  setCaptionMode: (captionMode) => set({ captionMode }),
  setTitleCardsEnabled: (titleCardsEnabled) => set({ titleCardsEnabled }),
  setSheetOnly: (sheetOnly) => set({ sheetOnly }),
  requestResetOrbit: () => set((s) => ({ resetOrbitTick: s.resetOrbitTick + 1 })),
}));
