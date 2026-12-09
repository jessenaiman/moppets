/**
 * Stage Canvas Keyboard & Pointer Input Driver (`SRP`):
 * WASD/Arrows movement tokens, Q/E 360-degree turn tokens, F Fold-Flat, G Cast Cue,
 * plus movable-prop drag raycasting and PlacePerformanceArea ground clicks (no floor warps).
 */
import * as THREE from "three";
import { playStudioController } from "./playStudioController.ts";
import type { StageCanvasOrbitDriver } from "./stageCanvasOrbitDriver.ts";
import { dedupeMovableModules, type StudioWorldRigWithCinema } from "./stageCanvasTypes.ts";

const normalizeMoveToken = (e: KeyboardEvent): string | null => {
  if (e.code === "KeyW" || e.code === "ArrowUp" || e.key === "w" || e.key === "W" || e.key === "ArrowUp") return "FWD";
  if (e.code === "KeyS" || e.code === "ArrowDown" || e.key === "s" || e.key === "S" || e.key === "ArrowDown") return "BACK";
  if (e.code === "KeyA" || e.code === "ArrowLeft" || e.key === "a" || e.key === "A" || e.key === "ArrowLeft") return "LEFT";
  if (e.code === "KeyD" || e.code === "ArrowRight" || e.key === "d" || e.key === "D" || e.key === "ArrowRight") return "RIGHT";
  if (e.code === "ShiftLeft" || e.code === "ShiftRight" || e.key === "Shift") return "SPRINT";
  return null;
};

export interface StageCanvasInputHandle {
  readonly pressed: Set<string>;
  readonly isDraggingModule: () => boolean;
  detach(): void;
}

export function attachStageCanvasInput(params: {
  readonly dom: HTMLCanvasElement;
  readonly camera: THREE.PerspectiveCamera;
  readonly orbitDriver: StageCanvasOrbitDriver;
  readonly worldRig: StudioWorldRigWithCinema;
  readonly onToggleFoldFlat: () => void;
}): StageCanvasInputHandle {
  const { dom, camera, orbitDriver, worldRig, onToggleFoldFlat } = params;
  const pressed = new Set<string>();
  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  const hitPt = new THREE.Vector3();
  let draggingModuleId: string | null = null;
  let dragOffsetX = 0;
  let dragOffsetZ = 0;
  let lastModuleSyncMs = 0;
  let downPtr = { x: 0, y: 0 };

  const syncMoveKeys = () => {
    const fwd = (pressed.has("FWD") ? 1 : 0) - (pressed.has("BACK") ? 1 : 0);
    const right = (pressed.has("RIGHT") ? 1 : 0) - (pressed.has("LEFT") ? 1 : 0);
    playStudioController.dispatch({ type: "setMoveInput", forward: fwd, right, sprint: pressed.has("SPRINT") });
  };

  const onKeyDown = (e: KeyboardEvent) => {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    const moveTok = normalizeMoveToken(e);
    if (moveTok) {
      pressed.add(moveTok);
      syncMoveKeys();
      return;
    }
    if (e.code === "KeyQ" || e.code === "KeyE") {
      const cur = playStudioController.getState();
      if (cur.moveSetMode && cur.selectedModuleId) {
        if (!e.repeat) {
          playStudioController.dispatch({
            type: "rotateMovableModule",
            moduleId: cur.selectedModuleId,
            deltaRad: e.code === "KeyQ" ? -(Math.PI / 12) : Math.PI / 12,
          });
        }
      } else {
        pressed.add(e.code === "KeyQ" ? "TURN_L" : "TURN_R");
      }
      return;
    }
    if (e.repeat) return;
    if (e.code === "KeyM") playStudioController.dispatch({ type: "toggleMapOverview" });
    else if (e.code === "KeyF") onToggleFoldFlat();
    else if (e.code === "KeyT") playStudioController.dispatch({ type: "toggleRigMode" });
    else if (e.code === "KeyG") playStudioController.dispatch({ type: "triggerActorCue" });
    else if (e.code === "BracketLeft") playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: -0.22 });
    else if (e.code === "BracketRight") playStudioController.dispatch({ type: "adjustStageDraft", deltaYaw: 0.22 });
    else if (e.code === "Escape") {
      const cur = playStudioController.getState();
      playStudioController.dispatch(
        cur.moveSetMode ? { type: "toggleMoveSetMode", enabled: false } : { type: "cancelPlaceStage" },
      );
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    const moveTok = normalizeMoveToken(e);
    if (moveTok && pressed.delete(moveTok)) syncMoveKeys();
    if (e.code === "KeyQ") pressed.delete("TURN_L");
    if (e.code === "KeyE") pressed.delete("TURN_R");
  };

  const onWindowBlur = () => {
    if (pressed.size > 0) {
      pressed.clear();
      syncMoveKeys();
    }
  };

  const updateRay = (e: PointerEvent) => {
    const rect = dom.getBoundingClientRect();
    ndc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
    ndc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
  };

  const onPointerDown = (e: PointerEvent) => {
    downPtr = { x: e.clientX, y: e.clientY };
    const st = playStudioController.getState();
    if (!st.moveSetMode || !worldRig.movableSet) return;
    updateRay(e);
    const hitMod = worldRig.movableSet.pickModuleAtRay(raycaster);
    if (!hitMod) return;
    orbitDriver.controls.enabled = false;
    worldRig.movableSet.selectModule(hitMod.id);
    draggingModuleId = hitMod.id;
    const hitFloor = raycaster.ray.intersectPlane(groundPlane, hitPt);
    dragOffsetX = hitFloor ? hitMod.x - hitPt.x : 0;
    dragOffsetZ = hitFloor ? hitMod.z - hitPt.z : 0;
    dom.setPointerCapture(e.pointerId);
    playStudioController.setMovableModules(dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)), hitMod.id);
  };

  const onPointerMove = (e: PointerEvent) => {
    if (!draggingModuleId || !worldRig.movableSet) return;
    updateRay(e);
    if (!raycaster.ray.intersectPlane(groundPlane, hitPt)) return;
    const st = playStudioController.getState();
    worldRig.movableSet.moveModule(draggingModuleId, hitPt.x + dragOffsetX, hitPt.z + dragOffsetZ, { snap: st.movableSnapEnabled });
    const nowMs = performance.now();
    if (nowMs - lastModuleSyncMs > 90) {
      lastModuleSyncMs = nowMs;
      playStudioController.setMovableModules(dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)), draggingModuleId);
    }
  };

  const onPointerUp = (e: PointerEvent) => {
    if (dom.hasPointerCapture(e.pointerId)) dom.releasePointerCapture(e.pointerId);
    if (draggingModuleId && worldRig.movableSet) {
      const st = playStudioController.getState();
      worldRig.movableSet.dropModule(draggingModuleId);
      const finishedId = draggingModuleId;
      draggingModuleId = null;
      orbitDriver.controls.enabled = true;
      playStudioController.setMovableModules(dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)), finishedId);
      return;
    }
    if (Math.hypot(e.clientX - downPtr.x, e.clientY - downPtr.y) > 4) return;
    updateRay(e);
    if (!raycaster.ray.intersectPlane(groundPlane, hitPt)) return;
    const st = playStudioController.getState();
    if (st.moveSetMode && worldRig.movableSet) {
      worldRig.movableSet.selectModule(null);
      playStudioController.setMovableModules(dedupeMovableModules(worldRig.movableSet.listModules(st.locationId)), null);
    } else if (st.phase === "PlacePerformanceArea") {
      playStudioController.dispatch({ type: "adjustStageDraft", setCenter: { x: hitPt.x, z: hitPt.z } });
    }
  };

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);
  window.addEventListener("blur", onWindowBlur);
  dom.addEventListener("pointerdown", onPointerDown);
  dom.addEventListener("pointermove", onPointerMove);
  dom.addEventListener("pointerup", onPointerUp);

  return {
    pressed,
    isDraggingModule: () => draggingModuleId !== null,
    detach: () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onWindowBlur);
      dom.removeEventListener("pointerdown", onPointerDown);
      dom.removeEventListener("pointermove", onPointerMove);
      dom.removeEventListener("pointerup", onPointerUp);
    },
  };
}
