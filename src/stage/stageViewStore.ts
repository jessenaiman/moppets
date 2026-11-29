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
  appView: AppViewMode;
  resetOrbitTick: number;
  setCameraMode: (mode: StageCameraPreset) => void;
  setRigPreference: (pref: StageRigPreference) => void;
  toggleRigPreference: () => void;
  setVariableStageEnabled: (enabled: boolean) => void;
  setCaptionMode: (mode: StageCaptionMode) => void;
  setTitleCardsEnabled: (enabled: boolean) => void;
  setAppView: (view: AppViewMode) => void;
  requestResetOrbit: () => void;
}

function initialAppView(): AppViewMode {
  if (typeof window === "undefined") return "theater";
  const params = new URLSearchParams(window.location.search);
  if (params.has("act") || params.get("view") === "studio") return "studio";
  return "theater";
}

export const useStageView = create<StageViewState>((set) => ({
  cameraMode: "authored",
  rigPreference: "auto-3d",
  variableStageEnabled: true,
  captionMode: "bubbles",
  titleCardsEnabled: true,
  appView: initialAppView(),
  resetOrbitTick: 0,
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setRigPreference: (rigPreference) => set({ rigPreference }),
  toggleRigPreference: () =>
    set((s) => ({ rigPreference: s.rigPreference === "auto-3d" ? "multiplane-first" : "auto-3d" })),
  setVariableStageEnabled: (variableStageEnabled) => set({ variableStageEnabled }),
  setCaptionMode: (captionMode) => set({ captionMode }),
  setTitleCardsEnabled: (titleCardsEnabled) => set({ titleCardsEnabled }),
  setAppView: (appView) => set({ appView }),
  requestResetOrbit: () => set((s) => ({ resetOrbitTick: s.resetOrbitTick + 1 })),
}));
