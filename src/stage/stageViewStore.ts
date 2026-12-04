import { create } from "zustand";
import type { PlacedPerformanceStage } from "../play/playStudioTypes.ts";

export type StageCameraPreset = "authored" | "wide" | "medium" | "closeup" | "low-angle";
export type StageRigPreference = "papercraft" | "auto-3d" | "multiplane-first";
export type StageCaptionMode = "bubbles" | "subtitles" | "off";
export type AppViewMode = "theater" | "studio";

export interface StageViewState {
  cameraMode: StageCameraPreset;
  rigPreference: StageRigPreference;
  variableStageEnabled: boolean;
  captionMode: StageCaptionMode;
  titleCardsEnabled: boolean;
  sheetOnly: boolean;
  /** `F` Fold-Flat Studio 404 Blueprint Map toggle (`papercraft-scrollytelling`). */
  foldFlat: boolean;
  /** Optical Tilt-Shift Macro tabletop bokeh toggle. */
  tiltShiftEnabled: boolean;
  /** Local-only (`import.meta.env.DEV`) interactive Stage & Set Blocking Editor toggle. */
  stageEditorOpen: boolean;
  selectedStageItem: string | null;
  resetOrbitTick: number;
  /** Custom map-placed static stage preset captured in `?play` (`S-28` / `D-19`). */
  capturedStage: PlacedPerformanceStage | null;
  setCameraMode: (mode: StageCameraPreset) => void;
  setCapturedStage: (stage: PlacedPerformanceStage | null) => void;
  setRigPreference: (pref: StageRigPreference) => void;
  toggleRigPreference: () => void;
  setVariableStageEnabled: (enabled: boolean) => void;
  setCaptionMode: (mode: StageCaptionMode) => void;
  setTitleCardsEnabled: (enabled: boolean) => void;
  setSheetOnly: (sheetOnly: boolean) => void;
  setFoldFlat: (foldFlat: boolean) => void;
  toggleFoldFlat: () => void;
  setTiltShiftEnabled: (enabled: boolean) => void;
  toggleTiltShift: () => void;
  setStageEditorOpen: (open: boolean) => void;
  toggleStageEditor: () => void;
  setSelectedStageItem: (id: string | null) => void;
  requestResetOrbit: () => void;
}

export const useStageView = create<StageViewState>((set) => ({
  cameraMode: "authored",
  rigPreference: "auto-3d",
  variableStageEnabled: true,
  captionMode: "bubbles",
  titleCardsEnabled: true,
  sheetOnly: typeof window !== "undefined" && new URLSearchParams(window.location.search).has("sheet"),
  foldFlat: false,
  tiltShiftEnabled: true,
  stageEditorOpen: false,
  selectedStageItem: null,
  resetOrbitTick: 0,
  capturedStage: null,
  setCameraMode: (cameraMode) => set({ cameraMode }),
  setCapturedStage: (capturedStage) => set({ capturedStage }),
  setRigPreference: (rigPreference) => set({ rigPreference }),
  toggleRigPreference: () =>
    set((s) => ({
      rigPreference:
        s.rigPreference === "papercraft"
          ? "auto-3d"
          : s.rigPreference === "auto-3d"
            ? "multiplane-first"
            : "papercraft",
    })),
  setVariableStageEnabled: (variableStageEnabled) => set({ variableStageEnabled }),
  setCaptionMode: (captionMode) => set({ captionMode }),
  setTitleCardsEnabled: (titleCardsEnabled) => set({ titleCardsEnabled }),
  setSheetOnly: (sheetOnly) => set({ sheetOnly }),
  setFoldFlat: (foldFlat) => set({ foldFlat }),
  toggleFoldFlat: () => set((s) => ({ foldFlat: !s.foldFlat })),
  setTiltShiftEnabled: (tiltShiftEnabled) => set({ tiltShiftEnabled }),
  toggleTiltShift: () => set((s) => ({ tiltShiftEnabled: !s.tiltShiftEnabled })),
  setStageEditorOpen: (stageEditorOpen) =>
    set((s) => ({ stageEditorOpen, selectedStageItem: stageEditorOpen ? s.selectedStageItem : null })),
  toggleStageEditor: () =>
    set((s) => ({
      stageEditorOpen: !s.stageEditorOpen,
      selectedStageItem: !s.stageEditorOpen ? s.selectedStageItem : null,
    })),
  setSelectedStageItem: (selectedStageItem) => set({ selectedStageItem }),
  requestResetOrbit: () => set((s) => ({ resetOrbitTick: s.resetOrbitTick + 1 })),
}));
