/**
 * Registry of code-authored procedural Three.js character factories (`img2threejs` track).
 * Adding a new procedural character requires only importing its factory and adding one entry here.
 */
import * as THREE from "three";
import { createThrumModel } from "./procedural/thrum/createThrumModel";
import { createClankModel } from "./procedural/clank/createClankModel";
import { createWattModel } from "./procedural/watt/createWattModel";
import { canonicalCastId } from "../choir/castManifest.ts";
import { createClickModel, type ProceduralModelOptions } from "./procedural/click/createClickModel.ts";

export interface ProceduralCharacterEntry {
  readonly castId: string;
  readonly label: string;
  readonly sourcePath: string;
  /** Promote this procedural 3D model ahead of static GLBs on the live stage & scale lineup. */
  readonly liveStageDefault?: boolean;
  readonly createModel: (options?: ProceduralModelOptions) => THREE.Group;
}

const PROCEDURAL_CHARACTERS: Readonly<Record<string, ProceduralCharacterEntry>> = {
  thrum: {
    castId: "thrum", label: "Thrum · Tape echo",
    sourcePath: "src/stage/procedural/thrum/createThrumModel.ts", createModel: createThrumModel,
  },
  clank: {
    castId: "clank",
    label: "Clank · CRT and tower",
    sourcePath: "src/stage/procedural/clank/createClankModel.ts",
    liveStageDefault: true,
    createModel: (options) =>
      createClankModel({
        castShadow: true,
        receiveShadow: true,
        qualityPriority: "reference-fidelity",
        textureSize: 1024,
        ...options,
      }),
  },
  click: {
    castId: "click",
    label: "Click · Spare Parts metronome",
    sourcePath: "src/stage/procedural/click/createClickModel.ts",
    liveStageDefault: true,
    createModel: (options) =>
      createClickModel({
        castShadow: true,
        receiveShadow: true,
        qualityPriority: "reference-fidelity",
        textureSize: 1024,
        ...options,
      }),
  },
  watt: {
    castId: "watt",
    label: "Watt · Clothed power-strip squirrel",
    sourcePath: "src/stage/procedural/watt/createWattModel.ts",
    liveStageDefault: true,
    createModel: (options) =>
      createWattModel({
        castShadow: true,
        receiveShadow: true,
        qualityPriority: "reference-fidelity",
        textureSize: 1024,
        ...options,
      }),
  },
};

export function getProceduralCharacter(id: string): ProceduralCharacterEntry | undefined {
  return PROCEDURAL_CHARACTERS[canonicalCastId(id)];
}

export function hasProceduralCharacter(id: string): boolean {
  return Boolean(getProceduralCharacter(id));
}

export function listProceduralCharacterIds(): string[] {
  return Object.keys(PROCEDURAL_CHARACTERS);
}
