import type * as THREE from "three";
import type { VocalArticSample } from "../../choir/vocalTiming";

export type StageMotion = "idle" | "walk" | "perform";
export interface StudioModel {
  root: THREE.Group;
  motions: readonly { id: string; label: string }[];
  animate: (dt: number, action: StageMotion, motion?: string, cue?: string) => void;
  articulate?: (sample: VocalArticSample | undefined, level: number) => void;
  walkSpeed?: number;
}

function controlled(root: THREE.Group, clips: Record<StageMotion, string>): StudioModel {
  const controller = root.userData.sculptRuntime.animationController;
  return {
    root,
    motions: controller.actions,
    animate(dt, action, motion) {
      const clip = motion || clips[action];
      if (controller.active !== clip) controller.play(clip);
      root.userData.tick(dt);
    },
  };
}

export const studioModels = {
  async tabby(): Promise<StudioModel> {
    // Build the same dressed assembly as the img2threejs inspector. The
    // navigation system owns translation, so walking uses its in-place take.
    const [{ createTabbyModel }, { costume, prepareCostume }, { speechMask, earSprings }, { crossing }] = await Promise.all([
      import("./tabby/createTabbyModel.ts"), import("./tabby/costume.js"), import("./tabby/expressions.ts"),
      import("./tabby/stride.ts"),
    ]);
    const root = createTabbyModel();
    costume(root, await prepareCostume());
    const model = controlled(root, { idle: "listen", walk: "crossing", perform: "wave" });
    const ears = earSprings(root);
    // The two inspector guides draw rig overlays, not stage performances.
    const motions = model.motions.filter(({ id }) => id !== "rigArm" && id !== "rigLeg");
    const cues = new Map(motions.map(({ id, label }) => [label.toLowerCase(), id]));
    return {
      root, motions, articulate: speechMask(root),
      walkSpeed: crossing.distance / crossing.period,
      animate(dt, action, preview, cue) {
        ears(dt, () => model.animate(dt, action, preview || (cue && cues.get(cue.toLowerCase()))));
      },
    };
  },
  async watt() {
    const { createWattModel } = await import("./watt/createWattModel.ts");
    return controlled(createWattModel(), { idle: "idle", walk: "walk-cycle", perform: "sing-visemes" });
  },
  async zap() {
    const [{ createZapModel }, { loadDrape }] = await Promise.all([
      import("./zap/createZapModel.ts"), import("./zap/vestDynamics.ts"),
    ]);
    await loadDrape();
    return controlled(createZapModel(), { idle: "show", walk: "wave", perform: "signal" });
  },
  async gruff(): Promise<StudioModel> {
    const { createGruffModel } = await import("./gruff/createGruffModel.ts");
    const gruff = createGruffModel();
    gruff.animate(0, false, true, 0);
    let time = 0;
    return {
      root: gruff.root,
      motions: [{ id: "bass", label: "Washtub bass" }, { id: "stand", label: "Stand" }],
      animate(dt, action, motion) {
        time += dt;
        gruff.animate(time, action !== "walk" && motion !== "stand", true, 0);
      },
    };
  },
};
