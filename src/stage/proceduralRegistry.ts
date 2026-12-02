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
import {
  createPorchGuitarModel,
  createPorchSnareSetModel,
  createWinterFiddleSetModel,
  createWinterSchoolPropKitModel,
} from "./procedural/winter-farm/createWinterFarmProps.ts";
import { createSkiffleWashboardModel } from "./procedural/winter-farm/createTexturedSkiffleProps.ts";

export interface ProceduralCharacterEntry {
  readonly castId: string;
  readonly label: string;
  readonly sourcePath: string;
  readonly heightDu?: number;
  readonly isPropAsset?: boolean;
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
  "winter-fiddle": {
    castId: "winter-fiddle",
    label: "Winter Barn Spruce Fiddle & Bow (0.59m)",
    sourcePath: "src/stage/procedural/winter-farm/createWinterFarmProps.ts",
    heightDu: 59,
    isPropAsset: true,
    createModel: (options) => createWinterFiddleSetModel({ castShadow: true, receiveShadow: true, ...options }),
  },
  "porch-guitar": {
    castId: "porch-guitar",
    label: "Porch Dreadnought Guitar (1.02m)",
    sourcePath: "src/stage/procedural/winter-farm/createWinterFarmProps.ts",
    heightDu: 102,
    isPropAsset: true,
    createModel: (options) => createPorchGuitarModel({ castShadow: true, receiveShadow: true, ...options }),
  },
  "farm-prop-kit": {
    castId: "farm-prop-kit",
    label: "Winter Farm School Prop Kit (1.20m)",
    sourcePath: "src/stage/procedural/winter-farm/createWinterFarmProps.ts",
    heightDu: 120,
    isPropAsset: true,
    createModel: (options) => createWinterSchoolPropKitModel({ castShadow: true, receiveShadow: true, ...options }),
  },
  "porch-snare": {
    castId: "porch-snare",
    label: "Barn Parade Snare & Hickory Sticks (0.78m)",
    sourcePath: "src/stage/procedural/winter-farm/createWinterFarmProps.ts",
    heightDu: 78,
    isPropAsset: true,
    createModel: (options) => createPorchSnareSetModel({ castShadow: true, receiveShadow: true, ...options }),
  },
  "skiffle-washboard": {
    castId: "skiffle-washboard",
    label: "Scout's PBR Skiffle Washboard & Brass Lantern (0.64m)",
    sourcePath: "src/stage/procedural/winter-farm/createTexturedSkiffleProps.ts",
    heightDu: 64,
    isPropAsset: true,
    createModel: (options) => createSkiffleWashboardModel({ castShadow: true, receiveShadow: true, ...options }),
  },
};

export function getProceduralCharacter(id: string): ProceduralCharacterEntry | undefined {
  return PROCEDURAL_CHARACTERS[id] ?? PROCEDURAL_CHARACTERS[canonicalCastId(id)];
}

export function listProceduralProps(): ProceduralCharacterEntry[] {
  return Object.values(PROCEDURAL_CHARACTERS).filter((e) => e.isPropAsset);
}

export function hasProceduralCharacter(id: string): boolean {
  return Boolean(getProceduralCharacter(id));
}

export function listProceduralCharacterIds(): string[] {
  return Object.keys(PROCEDURAL_CHARACTERS);
}
