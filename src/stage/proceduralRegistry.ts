/**
 * Registry of code-authored procedural Three.js character factories (`img2threejs` track).
 */
import type * as THREE from "three";
import { canonicalCastId } from "../choir/castManifest.ts";
import { createCarbonModel } from "./procedural/carbon/createCarbonModel.ts";
import { createClackerModel } from "./procedural/clacker/createClackerModel.ts";
import { createClankModel } from "./procedural/clank/createClankModel";
import { createClickModel, type ProceduralModelOptions } from "./procedural/click/createClickModel.ts";
import { createFuzzModel } from "./procedural/fuzz/createFuzzModel.ts";
import { createGruffModel } from "./procedural/gruff/createGruffModel.ts";
import { createHertzModel } from "./procedural/hertz/createHertzModel.ts";
import { createLeadSingerModel } from "./procedural/leadsinger/createLeadSingerModel.ts";
import { createNeonModel } from "./procedural/neon/createNeonModel.ts";
import { createTabbyModel } from "./procedural/tabby/createTabbyModel.ts";
import { createTallyModel } from "./procedural/tally/createTallyModel.ts";
import { createAnimatedThrumModel } from "./procedural/thrum/thrumAnimations.ts";
import { createWattModel } from "./procedural/watt/createWattModel";
import { createSkiffleWashboardModel } from "./procedural/winter-farm/createTexturedSkiffleProps.ts";
import {
  createPorchGuitarModel,
  createPorchSnareSetModel,
  createWinterFiddleSetModel,
  createWinterSchoolPropKitModel,
} from "./procedural/winter-farm/createWinterFarmProps.ts";
import { createZapModel } from "./procedural/zap/createZapModel.ts";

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

const makeEntry = (
  castId: string,
  label: string,
  sourcePath: string,
  factory: (options?: ProceduralModelOptions) => THREE.Group,
  extra?: Partial<Pick<ProceduralCharacterEntry, "heightDu" | "isPropAsset" | "liveStageDefault">> & {
    readonly hiRes?: boolean;
  },
): ProceduralCharacterEntry => ({
  castId,
  label,
  sourcePath,
  heightDu: extra?.heightDu,
  isPropAsset: extra?.isPropAsset,
  liveStageDefault: extra?.liveStageDefault,
  createModel: (options) =>
    factory({
      castShadow: true,
      receiveShadow: true,
      ...(extra?.hiRes ? { qualityPriority: "reference-fidelity", textureSize: 1024 } : {}),
      ...options,
    }),
});

const PROCEDURAL_CHARACTERS: Readonly<Record<string, ProceduralCharacterEntry>> = {
  tabby: makeEntry("tabby", "Tabby · Cracked-tablet cat", "src/stage/procedural/tabby/createTabbyModel.ts", createTabbyModel, { heightDu: 100, liveStageDefault: true }),
  leadsinger: makeEntry("leadsinger", "LeadSinger · Bare-chassis boombox", "src/stage/procedural/leadsinger/createLeadSingerModel.ts", createLeadSingerModel, { heightDu: 102, liveStageDefault: true }),
  gruff: makeEntry("gruff", "Gruff · Cable mountain bassist", "src/stage/procedural/gruff/createGruffModel.ts", createGruffModel, { heightDu: 200, liveStageDefault: true }),
  clacker: makeEntry("clacker", "Clacker · Tactile keyboard head", "src/stage/procedural/clacker/createClackerModel.ts", createClackerModel, { heightDu: 98, liveStageDefault: true }),
  fuzz: makeEntry("fuzz", "Fuzz · Valve-amp guitarist", "src/stage/procedural/fuzz/createFuzzModel.ts", createFuzzModel, { heightDu: 94, liveStageDefault: true }),
  zap: makeEntry("zap", "Zap · Universal remote director", "src/stage/procedural/zap/createZapModel.ts", createZapModel, { heightDu: 92, liveStageDefault: true }),
  tally: makeEntry("tally", "Tally · Camera ticker narrator", "src/stage/procedural/tally/createTallyModel.ts", createTallyModel, { heightDu: 112, liveStageDefault: true }),
  neon: makeEntry("neon", "Neon · Stage-manager cue box", "src/stage/procedural/neon/createNeonModel.ts", createNeonModel, { heightDu: 112, liveStageDefault: true }),
  hertz: makeEntry("hertz", "Hertz · AV-cart CRT coach", "src/stage/procedural/hertz/createHertzModel.ts", createHertzModel, { heightDu: 150, liveStageDefault: true }),
  carbon: makeEntry("carbon", "Carbon · Forensic auditor", "src/stage/procedural/carbon/createCarbonModel.ts", createCarbonModel, { heightDu: 124, liveStageDefault: true }),
  thrum: makeEntry("thrum", "Thrum · Tape echo", "src/stage/procedural/thrum/thrumAnimations.ts", createAnimatedThrumModel, { heightDu: 106, liveStageDefault: true }),
  clank: makeEntry("clank", "Clank · CRT and tower", "src/stage/procedural/clank/createClankModel.ts", createClankModel, { liveStageDefault: true, hiRes: true }),
  click: makeEntry("click", "Click · Spare Parts metronome", "src/stage/procedural/click/createClickModel.ts", createClickModel, { liveStageDefault: true, hiRes: true }),
  watt: makeEntry("watt", "Watt · Clothed power-strip squirrel", "src/stage/procedural/watt/createWattModel.ts", createWattModel, { liveStageDefault: true, hiRes: true }),
  "winter-fiddle": makeEntry("winter-fiddle", "Winter Barn Spruce Fiddle & Bow (0.59m)", "src/stage/procedural/winter-farm/createWinterFarmProps.ts", createWinterFiddleSetModel, { heightDu: 59, isPropAsset: true }),
  "porch-guitar": makeEntry("porch-guitar", "Porch Dreadnought Guitar (1.02m)", "src/stage/procedural/winter-farm/createWinterFarmProps.ts", createPorchGuitarModel, { heightDu: 102, isPropAsset: true }),
  "farm-prop-kit": makeEntry("farm-prop-kit", "Winter Farm School Prop Kit (1.20m)", "src/stage/procedural/winter-farm/createWinterFarmProps.ts", createWinterSchoolPropKitModel, { heightDu: 120, isPropAsset: true }),
  "porch-snare": makeEntry("porch-snare", "Barn Parade Snare & Hickory Sticks (0.78m)", "src/stage/procedural/winter-farm/createWinterFarmProps.ts", createPorchSnareSetModel, { heightDu: 78, isPropAsset: true }),
  "skiffle-washboard": makeEntry("skiffle-washboard", "Scout's PBR Skiffle Washboard & Brass Lantern (0.64m)", "src/stage/procedural/winter-farm/createTexturedSkiffleProps.ts", createSkiffleWashboardModel, { heightDu: 64, isPropAsset: true }),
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
