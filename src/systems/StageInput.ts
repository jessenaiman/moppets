/**
 * Clean Stage Input Controller (`threejs-gameplay-systems`).
 * - WASD / Arrows for 1-hero connected walking
 * - Left-drag (> 5 px) ALWAYS orbits camera; click (<= 5 px) walks hero to floor
 * - Performer drag active during blocking / Shift+Drag without stealing roam orbit
 * - Standard MDN Web Gamepad API (`navigator.getGamepads()`, `mapping === 'standard'`,
 *   0.15 deadzone, left stick move, right stick orbit, buttons[0] Sing, buttons[1] Stop)
 *   polled once per RAF frame inside the single Loop.
 */
import * as THREE from "three";

export interface StageInputCallbacks {
  onTogglePlay(): void;
  onGamepadSing(): void;
  onGamepadStop(): void;
  onToggleFold(): void;
  onToggleCinema(): void;
  onToggleScore(): void;
  onPickPerformer(ndc: THREE.Vector2, shiftKey: boolean): string | null;
  onDragPerformer(performerId: string, ndc: THREE.Vector2): void;
  onDragEnd(performerId: string): void;
  onGroundClick(ndc: THREE.Vector2): void;
  setOrbitEnabled(enabled: boolean): void;
}

const GAMEPAD_DEADZONE = 0.15;

function applyRadialDeadzone(x: number, y: number, out: THREE.Vector2, dz = GAMEPAD_DEADZONE): void {
  const len = Math.hypot(x, y);
  if (len <= dz) {
    out.set(0, 0);
    return;
  }
  const norm = Math.min(1, (len - dz) / (1 - dz));
  out.set((x / len) * norm, (y / len) * norm);
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || target.isContentEditable;
}

export class StageInput {
  private readonly keys = new Set<string>();
  private readonly ndc = new THREE.Vector2();
  private readonly gamepadMove = new THREE.Vector2();
  private readonly gamepadOrbit = new THREE.Vector2();
  private gamepadConnected = false;
  private prevBtn0 = false;
  private prevBtn1 = false;
  private movementLocked = false;

  private draggingId: string | null = null;
  private dragPointerId: number | null = null;
  private downPointerId: number | null = null;
  private downX = 0;
  private downY = 0;
  private maxDragDist = 0;

  private readonly onKeyDown = (event: KeyboardEvent) => {
    if (isEditableTarget(event.target)) return;
    this.keys.add(event.code);

    if (event.repeat) return;
    if (event.code === "Space") {
      event.preventDefault();
      this.callbacks.onTogglePlay();
    } else if (event.code === "KeyF") {
      this.callbacks.onToggleFold();
    } else if (event.code === "KeyH") {
      this.callbacks.onToggleCinema();
    } else if (event.code === "KeyN") {
      this.callbacks.onToggleScore();
    }
  };

  private readonly onKeyUp = (event: KeyboardEvent) => {
    this.keys.delete(event.code);
  };

  private readonly onBlur = () => {
    this.keys.clear();
    this.downPointerId = null;
    this.maxDragDist = 0;
    this.endDrag();
  };

  private readonly onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0) return;
    this.downPointerId = event.pointerId;
    this.downX = event.clientX;
    this.downY = event.clientY;
    this.maxDragDist = 0;
    this.writeNdc(event);

    const picked = this.callbacks.onPickPerformer(this.ndc, event.shiftKey);
    if (!picked) return;
    this.draggingId = picked;
    this.dragPointerId = event.pointerId;
    this.callbacks.setOrbitEnabled(false);
    try {
      this.canvas.setPointerCapture(event.pointerId);
    } catch {
      // ignore synthetic events
    }
  };

  private readonly onPointerMove = (event: PointerEvent) => {
    if (event.pointerId === this.downPointerId) {
      const d = Math.hypot(event.clientX - this.downX, event.clientY - this.downY);
      if (d > this.maxDragDist) this.maxDragDist = d;
    }
    if (!this.draggingId || event.pointerId !== this.dragPointerId) return;
    this.writeNdc(event);
    this.callbacks.onDragPerformer(this.draggingId, this.ndc);
  };

  private readonly onPointerUp = (event: PointerEvent) => {
    if (event.pointerId === this.dragPointerId) {
      this.endDrag();
      this.downPointerId = null;
      this.maxDragDist = 0;
      return;
    }
    if (event.pointerId === this.downPointerId) {
      const endDist = Math.hypot(event.clientX - this.downX, event.clientY - this.downY);
      const maxMoved = Math.max(this.maxDragDist, endDist);
      this.downPointerId = null;
      this.maxDragDist = 0;
      // Separate left-drag orbit (>5 px) strictly from click-to-walk (<=5 px).
      if (!this.movementLocked && maxMoved <= 5) {
        this.writeNdc(event);
        this.callbacks.onGroundClick(this.ndc);
      }
    }
  };

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly callbacks: StageInputCallbacks,
  ) {
    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("blur", this.onBlur);
    this.canvas.addEventListener("pointerdown", this.onPointerDown);
    this.canvas.addEventListener("pointermove", this.onPointerMove);
    this.canvas.addEventListener("pointerup", this.onPointerUp);
    this.canvas.addEventListener("pointercancel", this.onPointerUp);
  }

  isGamepadConnected(): boolean {
    return this.gamepadConnected;
  }

  /** Poll standard MDN Web Gamepad API once per RAF frame. */
  pollGamepad(orbitOut: THREE.Vector2): void {
    this.gamepadMove.set(0, 0);
    orbitOut.set(0, 0);

    const pads = typeof navigator !== "undefined" && typeof navigator.getGamepads === "function"
      ? navigator.getGamepads()
      : null;
    if (!pads) {
      this.gamepadConnected = false;
      this.prevBtn0 = false;
      this.prevBtn1 = false;
      return;
    }

    let activePad: Gamepad | null = null;
    for (let i = 0; i < pads.length; i++) {
      const p = pads[i];
      if (p && p.connected && p.mapping === "standard") {
        activePad = p;
        break;
      }
    }

    if (!activePad) {
      this.gamepadConnected = false;
      this.prevBtn0 = false;
      this.prevBtn1 = false;
      return;
    }

    this.gamepadConnected = true;
    applyRadialDeadzone(activePad.axes[0] ?? 0, activePad.axes[1] ?? 0, this.gamepadMove);
    applyRadialDeadzone(activePad.axes[2] ?? 0, activePad.axes[3] ?? 0, this.gamepadOrbit);
    orbitOut.copy(this.gamepadOrbit);

    const btn0 = Boolean(activePad.buttons[0]?.pressed);
    const btn1 = Boolean(activePad.buttons[1]?.pressed);
    if (btn0 && !this.prevBtn0) {
      this.callbacks.onGamepadSing();
    }
    if (btn1 && !this.prevBtn1) {
      this.callbacks.onGamepadStop();
    }
    this.prevBtn0 = btn0;
    this.prevBtn1 = btn1;
  }

  /** Locks or unlocks WASD/arrow/gamepad/click-walk displacement (e.g. during Sing performance). */
  setMovementLocked(locked: boolean): void {
    this.movementLocked = locked;
  }

  isMovementLocked(): boolean {
    return this.movementLocked;
  }

  readMovement(out: THREE.Vector2): THREE.Vector2 {
    out.set(0, 0);
    if (this.movementLocked) {
      return out;
    }
    if (this.keys.has("KeyA") || this.keys.has("ArrowLeft")) out.x -= 1;
    if (this.keys.has("KeyD") || this.keys.has("ArrowRight")) out.x += 1;
    if (this.keys.has("KeyW") || this.keys.has("ArrowUp")) out.y -= 1;
    if (this.keys.has("KeyS") || this.keys.has("ArrowDown")) out.y += 1;
    out.x += this.gamepadMove.x;
    out.y += this.gamepadMove.y;
    if (out.lengthSq() > 1) out.normalize();
    return out;
  }

  private writeNdc(event: PointerEvent): void {
    const rect = this.canvas.getBoundingClientRect();
    const w = Math.max(1, rect.width);
    const h = Math.max(1, rect.height);
    this.ndc.set(
      ((event.clientX - rect.left) / w) * 2 - 1,
      -((event.clientY - rect.top) / h) * 2 + 1,
    );
  }

  private endDrag(): void {
    if (!this.draggingId) return;
    const id = this.draggingId;
    this.draggingId = null;
    this.dragPointerId = null;
    this.callbacks.setOrbitEnabled(true);
    this.callbacks.onDragEnd(id);
  }

  dispose(): void {
    this.endDrag();
    window.removeEventListener("keydown", this.onKeyDown);
    window.removeEventListener("keyup", this.onKeyUp);
    window.removeEventListener("blur", this.onBlur);
    this.canvas.removeEventListener("pointerdown", this.onPointerDown);
    this.canvas.removeEventListener("pointermove", this.onPointerMove);
    this.canvas.removeEventListener("pointerup", this.onPointerUp);
    this.canvas.removeEventListener("pointercancel", this.onPointerUp);
  }
}
