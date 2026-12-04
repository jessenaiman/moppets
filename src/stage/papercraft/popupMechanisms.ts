/**
 * Pop-Up Book Stage Mechanisms + GSAP Disney 12-Principle Choreography (`popupMechanisms.ts`).
 *
 * Combines `Raymondbuilt/papercraft-scrollytelling` physical cardstock constraints (`YXZ` Euler
 * hinge order, deterministic `foldLayer` tabletop stacking, `-89.8°` floor stop) with GSAP's
 * `gsap.timeline()` tween engine (`/gsap-greensock` skill: Anticipation, Squash & Stretch,
 * Follow-Through/Overlapping Action, Slow-In/Slow-Out, and Exaggeration).
 */
import gsap from "gsap";
import * as THREE from "three";

const FLOOR_STOP_RAD = -Math.PI * 0.499;
const FLAT_REST_RAD = -Math.PI * 0.496;

export interface PopupHingeOptions {
  readonly foldLayer?: number;
  readonly baseY?: number;
  readonly restAngle?: number;
  readonly initiallyUp?: boolean;
}

/**
 * 1. `PopupHinge` (`WaveHinge` + GSAP `gsap.timeline()`):
 * Folds a 2.5D cardstock performer or set flat cleanly onto `y = 0.048 + foldLayer * 0.018`
 * and snaps it upright with Disney Anticipation + Overshoot (`back.out(1.85)`).
 */
export class PopupHinge {
  readonly hingeNode: THREE.Object3D;
  foldLayer: number;
  baseY: number;
  restAngle: number;

  private isUpState: boolean;
  private foldFlatForced = false;
  private tl: gsap.core.Timeline | null = null;
  private beatTl: gsap.core.Timeline | null = null;
  private animProxy: { angle: number; y: number; sx: number; sy: number };

  constructor(hingeNode: THREE.Object3D, options: PopupHingeOptions = {}) {
    this.hingeNode = hingeNode;
    this.hingeNode.rotation.order = "YXZ";
    this.foldLayer = options.foldLayer ?? 0;
    this.baseY = options.baseY ?? 0;
    this.restAngle = options.restAngle ?? 0;
    this.isUpState = options.initiallyUp ?? true;

    const startAngle = this.isUpState ? this.restAngle : FLAT_REST_RAD;
    const startY = this.isUpState ? this.baseY : this.flatStackY();
    this.animProxy = { angle: startAngle, y: startY, sx: 1, sy: 1 };
    this.applyProxy();
  }

  get isUp(): boolean {
    return this.isUpState && !this.foldFlatForced;
  }

  get squashStretch(): { sx: number; sy: number } {
    return { sx: this.animProxy.sx, sy: this.animProxy.sy };
  }

  flatStackY(): number {
    return this.baseY + 0.042 + (this.foldLayer % 10) * 0.016;
  }

  setBaseY(y: number): void {
    if (Math.abs(y - this.baseY) < 0.0005) return;
    this.baseY = y;
    if (!this.tl?.isActive()) {
      this.animProxy.y = this.isUp ? this.baseY : this.flatStackY();
      this.applyProxy();
    }
  }

  /** Drive upright vs folded-flat state via GSAP timeline (or snap immediately during offline seek). */
  setState(wantUp: boolean, foldFlat: boolean, immediate = false): void {
    const effectiveUp = wantUp && !foldFlat;
    const prevEffective = this.isUpState && !this.foldFlatForced;
    this.isUpState = wantUp;
    this.foldFlatForced = foldFlat;

    if (immediate) {
      this.tl?.kill();
      this.tl = null;
      this.animProxy.angle = effectiveUp ? this.restAngle : FLAT_REST_RAD;
      this.animProxy.y = effectiveUp ? this.baseY : this.flatStackY();
      this.animProxy.sx = 1;
      this.animProxy.sy = 1;
      this.applyProxy();
      return;
    }

    if (effectiveUp === prevEffective) return;

    this.tl?.kill();
    const tl = gsap.timeline({
      onUpdate: () => this.applyProxy(),
    });
    this.tl = tl;

    if (effectiveUp) {
      // Disney Anticipation + Exaggeration + Squash & Stretch pop-up snap!
      tl.to(this.animProxy, {
        y: this.baseY,
        sx: 1.12,
        sy: 0.86,
        duration: 0.08,
        ease: "power2.in",
      })
        .to(
          this.animProxy,
          {
            angle: this.restAngle,
            duration: 0.42,
            ease: "back.out(1.85)",
          },
          "<0.03",
        )
        .to(
          this.animProxy,
          {
            sx: 0.94,
            sy: 1.07,
            duration: 0.16,
            ease: "power2.out",
          },
          "<0.08",
        )
        .to(this.animProxy, {
          sx: 1,
          sy: 1,
          duration: 0.22,
          ease: "power2.inOut",
        });
    } else {
      // Smooth Slow-In/Slow-Out cardstock fold onto deterministic `foldLayer` stack
      tl.to(this.animProxy, {
        sx: 1.04,
        sy: 0.96,
        duration: 0.08,
        ease: "power1.out",
      }).to(
        this.animProxy,
        {
          angle: FLAT_REST_RAD,
          y: this.flatStackY(),
          sx: 1,
          sy: 1,
          duration: 0.38,
          ease: "power2.inOut",
        },
        "<0.02",
      );
    }
  }

  /**
   * Disney Squash & Stretch + Follow-Through / Secondary Action impulse on musical note/drum hits
   * or interactive clicks.
   */
  impulse(strength = 1.0, secondaryTab?: THREE.Object3D | null): void {
    if (!this.isUp) return;
    const amp = THREE.MathUtils.clamp(strength, 0.2, 1.6);
    this.beatTl?.kill();
    const tl = gsap.timeline({
      onUpdate: () => this.applyProxy(),
    });
    this.beatTl = tl;

    tl.to(this.animProxy, {
      sx: 1 + 0.11 * amp,
      sy: 1 - 0.09 * amp,
      duration: 0.065,
      ease: "power2.out",
    })
      .to(this.animProxy, {
        sx: 1 - 0.05 * amp,
        sy: 1 + 0.065 * amp,
        duration: 0.12,
        ease: "power2.out",
      })
      .to(this.animProxy, {
        sx: 1,
        sy: 1,
        duration: 0.18,
        ease: "sine.inOut",
      });

    if (secondaryTab) {
      gsap.killTweensOf(secondaryTab.rotation);
      gsap
        .timeline()
        .to(secondaryTab.rotation, {
          z: 0.28 * amp,
          duration: 0.09,
          ease: "power2.out",
        })
        .to(secondaryTab.rotation, {
          z: -0.08 * amp,
          duration: 0.16,
          ease: "power2.inOut",
        })
        .to(secondaryTab.rotation, {
          z: 0,
          duration: 0.22,
          ease: "elastic.out(1, 0.55)",
        });
    }
  }

  private applyProxy(): void {
    const clampedAngle = Math.max(FLOOR_STOP_RAD, this.animProxy.angle);
    this.hingeNode.rotation.x = clampedAngle;
    this.hingeNode.position.y = this.animProxy.y;
  }

  dispose(): void {
    this.tl?.kill();
    this.beatTl?.kill();
  }
}

/**
 * 2. `GateFoldRig` (`GateFold` + GSAP):
 * Swings Studio 404's Stage-Left Control Booth (`Zone 02`) and Stage-Right Caretaker Workbench (`Zone 04`)
 * open into 3D stage framing, and folds both wings coplanar (`0 rad` + flat X-hinge) in Blueprint (`F`) mode.
 */
export class GateFoldRig {
  private foldedFlat: boolean | null = null;
  private tl: gsap.core.Timeline | null = null;
  private readonly state: { leftYaw: number; rightYaw: number; foldX: number; y: number };

  constructor(
    private readonly leftWing: THREE.Object3D,
    private readonly rightWing: THREE.Object3D,
    private readonly options: {
      readonly openLeftYaw?: number;
      readonly openRightYaw?: number;
      readonly foldLayer?: number;
    } = {},
  ) {
    this.leftWing.rotation.order = "YXZ";
    this.rightWing.rotation.order = "YXZ";
    this.state = {
      leftYaw: options.openLeftYaw ?? 0.34,
      rightYaw: options.openRightYaw ?? -0.34,
      foldX: 0,
      y: 0,
    };
    this.apply();
  }

  sync(foldFlat: boolean, immediate = false): void {
    if (this.foldedFlat === foldFlat && !immediate) return;
    this.foldedFlat = foldFlat;
    this.tl?.kill();

    const targetLeftYaw = foldFlat ? 0 : (this.options.openLeftYaw ?? 0.34);
    const targetRightYaw = foldFlat ? 0 : (this.options.openRightYaw ?? -0.34);
    const targetFoldX = foldFlat ? FLAT_REST_RAD : 0;
    const targetY = foldFlat ? 0.048 + (this.options.foldLayer ?? 2) * 0.018 : 0;

    if (immediate) {
      this.state.leftYaw = targetLeftYaw;
      this.state.rightYaw = targetRightYaw;
      this.state.foldX = targetFoldX;
      this.state.y = targetY;
      this.apply();
      return;
    }

    this.tl = gsap.timeline({ onUpdate: () => this.apply() });
    this.tl.to(this.state, {
      leftYaw: targetLeftYaw,
      rightYaw: targetRightYaw,
      foldX: targetFoldX,
      y: targetY,
      duration: 0.52,
      ease: foldFlat ? "power2.inOut" : "back.out(1.45)",
    });
  }

  private apply(): void {
    const fx = Math.max(FLOOR_STOP_RAD, this.state.foldX);
    this.leftWing.rotation.x = fx;
    this.leftWing.rotation.y = this.state.leftYaw;
    this.leftWing.position.y = this.state.y;

    this.rightWing.rotation.x = fx;
    this.rightWing.rotation.y = this.state.rightYaw;
    this.rightWing.position.y = this.state.y;
  }

  dispose(): void {
    this.tl?.kill();
  }
}

/**
 * 3. `PullTabRailRig` (`PullTabRail` + GSAP):
 * Recessed linear sliding stage track with a physical kraft finger-tab handle.
 */
export class PullTabRailRig {
  readonly group = new THREE.Group();
  readonly carriage = new THREE.Group();
  private targetX = 0;

  constructor(width = 5.4, zPos = 0.62) {
    this.group.position.set(0, 0.006, zPos);

    const slotMat = new THREE.MeshStandardMaterial({
      color: "#1b1410",
      roughness: 0.92,
      metalness: 0.05,
    });
    const slot = new THREE.Mesh(new THREE.PlaneGeometry(width, 0.075), slotMat);
    slot.rotation.x = -Math.PI / 2;
    this.group.add(slot);

    const brassTrimMat = new THREE.MeshStandardMaterial({
      color: "#c89a54",
      roughness: 0.45,
      metalness: 0.62,
    });
    for (const side of [-1, 1] as const) {
      const rail = new THREE.Mesh(new THREE.BoxGeometry(width + 0.08, 0.008, 0.014), brassTrimMat);
      rail.position.set(0, 0.004, side * 0.042);
      this.group.add(rail);
    }

    const tabMat = new THREE.MeshStandardMaterial({
      color: "#e6cfa8",
      roughness: 0.88,
      metalness: 0.02,
    });
    const tab = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.014, 0.16), tabMat);
    tab.position.set(0, 0.009, 0.06);
    this.carriage.add(tab);
    this.group.add(this.carriage);
  }

  glideTo(x: number, immediate = false): void {
    const clamped = THREE.MathUtils.clamp(x, -2.5, 2.5);
    if (Math.abs(clamped - this.targetX) < 0.02 && !immediate) return;
    this.targetX = clamped;
    gsap.killTweensOf(this.carriage.position);
    if (immediate) {
      this.carriage.position.x = clamped;
    } else {
      gsap.to(this.carriage.position, {
        x: clamped,
        duration: 0.35,
        ease: "power2.out",
      });
    }
  }

  dispose(): void {
    gsap.killTweensOf(this.carriage.position);
    this.group.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        const m = o as THREE.Mesh;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
  }
}
