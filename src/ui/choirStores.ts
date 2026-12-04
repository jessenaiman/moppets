/**
 * Zustand React hooks bound to the pure domain `StateBox` stores in `src/choir/` (`S-9` Req 4).
 * Keeps `zustand` strictly inside `src/ui/` while preserving selector rendering, `.getState()`,
 * `.setState()`, and `.subscribe()` across all React views.
 */
import { create, type StoreApi, type UseBoundStore } from "zustand";
import type { TelemetryMessage } from "@chimera/worklet/protocol.ts";
import { controllerStore, type ControllerState } from "../choir/controller.ts";
import { ensembleStore, telemetryStore, type EnsembleState } from "../choir/ensemble.ts";
import { liveStore, type LiveState } from "../choir/live.ts";
import { stageActionBusStore, type StageActionBusState } from "../choir/stageActionBus.ts";
import type { StateBox } from "../choir/stateBox.ts";
import { moppetStore, type Lesson, type MoppetState, type TempoScale } from "../choir/store.ts";
import { voiceLevelsStore, type VoiceLevelsState } from "../choir/voiceLevels.ts";

export type { Lesson, MoppetState, TempoScale };

function bindZustandStore<T extends object>(box: StateBox<T>): UseBoundStore<StoreApi<T>> {
  let syncing = false;
  const useBound = create<T>(() => box.getState());
  box.subscribe((next) => {
    if (syncing) return;
    syncing = true;
    try {
      useBound.setState(next, true);
    } finally {
      syncing = false;
    }
  });
  const origSet = useBound.setState;
  useBound.setState = ((partial, replace) => {
    if (syncing) {
      origSet(partial as never, replace as never);
      return;
    }
    syncing = true;
    try {
      box.setState(partial as never);
      origSet(box.getState(), true);
    } finally {
      syncing = false;
    }
  }) as typeof useBound.setState;
  return useBound;
}

export const useMoppet = bindZustandStore<MoppetState>(moppetStore);
export const useEnsemble = bindZustandStore<EnsembleState>(ensembleStore);
export const useTelemetry = bindZustandStore<{ id: string; tele: TelemetryMessage | null }>(telemetryStore);
export const useLive = bindZustandStore<LiveState>(liveStore);
export const useController = bindZustandStore<ControllerState>(controllerStore);
export const useVoiceLevels = bindZustandStore<VoiceLevelsState>(voiceLevelsStore);
export const useStageActionBus = bindZustandStore<StageActionBusState>(stageActionBusStore);
