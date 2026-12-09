/**
 * Unified stage actor lifecycle manager & factory (`StageActorsManager`, `createStageActor3D`).
 * Supports the default 2.5D Comic-Lineart Cardboard Pop-Up tier (`PapercraftPerformer3D`) alongside
 * legacy Procedural, GLB, Multiplane, and Atlas tiers.
 */
import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { canonicalCastId } from "../../choir/castManifest.ts";
import { PapercraftPerformer3D } from "../papercraft/papercraftPerformer3D.ts";
import { getProceduralCharacter } from "../proceduralRegistry.ts";
import { hasGltfFailed, loadCachedGltf, type PerformerUpdateInput, type StageActor3D } from "./actorShared.ts";
import { AtlasPerformer3D } from "./fmvCutoutActor3D.ts";
import { GlbPerformer3D } from "./glbPerformer3D.ts";
import { MultiplanePerformer3D } from "./multiplaneActor3D.ts";
import { ProceduralPerformer3D } from "./proceduralPerformer3D.ts";
import { createCharacterVfx } from "../vfx/characterVfx.ts";

type StageActorTier = "papercraft" | "procedural" | "glb" | "multiplane" | "atlas";

interface ManagedActorSlot {
  readonly key: string;
  voiceId: string;
  castId: string;
  tier: StageActorTier;
  specKey: string;
  actor: StageActor3D;
}

export function createStageActor3D(
  tier: StageActorTier,
  inp: PerformerUpdateInput,
  loadedGltf?: GLTF | null,
): StageActor3D {
  if (tier === "papercraft") {
    return new PapercraftPerformer3D(
      inp.castId,
      inp.manifest?.displayName ?? inp.castId,
      inp.accentColor,
      inp.phaseIndex,
      inp.manifest?.bibleAudit?.bibleHeroUrl ?? inp.manifest?.portraitUrl,
    );
  }
  if (tier === "procedural") {
    const proc = getProceduralCharacter(inp.castId);
    if (proc) {
      return new ProceduralPerformer3D(proc.createModel(), proc.castId);
    }
  }
  if (tier === "glb" && inp.manifest?.model3d && loadedGltf) {
    const p = new GlbPerformer3D(inp.manifest.model3d, loadedGltf);
    const layer = createCharacterVfx(canonicalCastId(inp.castId), p.vfxRigRoot);
    if (layer) p.attachVfx(layer);
    return p;
  }
  if (tier === "multiplane" && inp.manifest?.multiplane) {
    return new MultiplanePerformer3D(inp.manifest.multiplane);
  }
  return new AtlasPerformer3D(inp.worldId);
}

export class StageActorsManager {
  readonly root = new THREE.Group();
  private readonly slots = new Map<string, ManagedActorSlot>();
  private readonly headAnchors = new Map<string, { voiceId: string; castId: string; pos: THREE.Vector3 }>();

  constructor(private readonly scene: THREE.Scene) {
    scene.add(this.root);
  }

  /** Trigger a tactile GSAP cardstock pop-up bounce when the user clicks a performer on stage. */
  triggerActorImpulse(castIdOrKey: string | null): boolean {
    const canon = castIdOrKey ? canonicalCastId(castIdOrKey) : null;
    let hit = false;
    for (const slot of this.slots.values()) {
      if (!canon || slot.key === castIdOrKey || slot.castId === castIdOrKey || canonicalCastId(slot.castId) === canon) {
        if (slot.actor instanceof PapercraftPerformer3D) {
          slot.actor.triggerClickImpulse();
          hit = true;
          if (canon) return true;
        }
      }
    }
    return hit;
  }

  /** Trigger a GSAP Pop-Up Hinge snap take on a target performer (or all visible performers when null). */
  triggerActorPopupTake(castIdOrKey: string | null): boolean {
    const canon = castIdOrKey ? canonicalCastId(castIdOrKey) : null;
    let hit = false;
    for (const slot of this.slots.values()) {
      if (!canon || slot.key === castIdOrKey || slot.castId === castIdOrKey || canonicalCastId(slot.castId) === canon) {
        if (slot.actor instanceof PapercraftPerformer3D) {
          slot.actor.triggerPopupTakePreview();
          hit = true;
          if (canon) return true;
        }
      }
    }
    return hit;
  }

  /** Sync every visible performer cleanly, returning active render tier summary for HUD badge. */
  syncAll(inputs: readonly PerformerUpdateInput[]): {
    papercraftCount: number;
    glbCount: number;
    multiplaneCount: number;
    atlasCount: number;
  } {
    const activeKeys = new Set<string>();
    let papercraftCount = 0;
    let glbCount = 0;
    let multiplaneCount = 0;
    let atlasCount = 0;

    for (const inp of inputs) {
      activeKeys.add(inp.key);
      const voiceId = inp.key.includes(":") ? inp.key.slice(0, inp.key.indexOf(":")) : inp.key;
      const baseFloorY = inp.floorY ?? 0;
      const restingHopY = Math.max(0, inp.y - baseFloorY);
      let anchorEntry = this.headAnchors.get(inp.key);
      if (!anchorEntry) {
        anchorEntry = { voiceId, castId: inp.castId, pos: new THREE.Vector3() };
        this.headAnchors.set(inp.key, anchorEntry);
      } else {
        anchorEntry.voiceId = voiceId;
        anchorEntry.castId = inp.castId;
      }
      anchorEntry.pos.set(inp.x, baseFloorY + restingHopY + inp.worldHeight * 0.96, inp.z);

      const m = inp.manifest;
      const isProcMode = inp.rigPreference === "procedural-3d";
      const isBlbMode = inp.rigPreference === "blender-glb";
      const wantsPapercraft = inp.rigPreference === "papercraft" && inp.cel.action !== "boxes";
      const proceduralEntry =
        !wantsPapercraft &&
        !isBlbMode &&
        inp.rigPreference !== "performance-atlas" &&
        inp.rigPreference !== "multiplane-first" &&
        inp.cel.action !== "boxes"
          ? getProceduralCharacter(inp.castId)
          : undefined;
      const wantsProcedural = Boolean(proceduralEntry && (isProcMode || proceduralEntry.liveStageDefault));
      const wantsMultiplane =
        !wantsPapercraft &&
        !wantsProcedural &&
        !isBlbMode &&
        inp.rigPreference !== "performance-atlas" &&
        Boolean(m?.multiplane) &&
        (inp.rigPreference === "multiplane-first" || !m?.model3d);
      const wantsGlb =
        !wantsPapercraft &&
        !wantsProcedural &&
        inp.rigPreference !== "performance-atlas" &&
        Boolean(m?.model3d) &&
        !wantsMultiplane;

      let chosenTier: StageActorTier = isProcMode ? "papercraft" : "atlas";
      let specKey = `${chosenTier}:${inp.castId}`;
      let loadedGltf: GLTF | null = null;

      if (wantsPapercraft) {
        chosenTier = "papercraft";
        specKey = `papercraft:${inp.castId}:${inp.accentColor}${inp.cutoutRev ? `:r${inp.cutoutRev}` : ""}`;
      } else if (wantsProcedural && proceduralEntry) {
        chosenTier = "procedural";
        specKey = `procedural:${proceduralEntry.castId}`;
      } else if (wantsGlb && m?.model3d) {
        loadedGltf = loadCachedGltf(m.model3d.url);
        if (loadedGltf) {
          chosenTier = "glb";
          specKey = `glb:${m.model3d.url}`;
        } else if (!hasGltfFailed(m.model3d.url)) {
          const existing = this.slots.get(inp.key);
          if (!existing) continue;
          chosenTier = existing.tier;
          specKey = existing.specKey;
        } else if (m.multiplane) {
          chosenTier = "multiplane";
          specKey = `mp:${m.multiplane.id}`;
        }
      } else if (wantsMultiplane && m?.multiplane) {
        chosenTier = "multiplane";
        specKey = `mp:${m.multiplane.id}`;
      }

      let slot = this.slots.get(inp.key);
      if (slot && (slot.tier !== chosenTier || slot.specKey !== specKey)) {
        this.removeSlot(slot);
        slot = undefined;
      }

      if (!slot) {
        const actor = createStageActor3D(chosenTier, inp, loadedGltf);
        this.root.add(actor.group);
        slot = { key: inp.key, voiceId, castId: inp.castId, tier: chosenTier, specKey, actor };
        this.slots.set(inp.key, slot);
      } else {
        slot.voiceId = voiceId;
        slot.castId = inp.castId;
      }

      if (inp.hidden) {
        slot.actor.group.visible = false;
      } else {
        slot.actor.group.visible = true;
        slot.actor.update(inp);
      }
      if (slot.tier === "papercraft") papercraftCount++;
      else if (slot.tier === "glb" || slot.tier === "procedural") glbCount++;
      else if (slot.tier === "multiplane") multiplaneCount++;
      else atlasCount++;
    }

    for (const [k, slot] of this.slots.entries()) {
      if (!activeKeys.has(k)) {
        this.removeSlot(slot);
        this.slots.delete(k);
      }
    }
    for (const k of this.headAnchors.keys()) {
      if (!activeKeys.has(k)) this.headAnchors.delete(k);
    }

    return { papercraftCount, glbCount, multiplaneCount, atlasCount };
  }

  getHeadWorldPos(key: string, out: THREE.Vector3): boolean {
    const canon = canonicalCastId(key);
    const exact = this.slots.get(key);
    if (exact) {
      exact.actor.getHeadWorldPos(out);
      return true;
    }
    for (const slot of this.slots.values()) {
      if (
        slot.voiceId === key ||
        slot.castId === key ||
        slot.castId === canon ||
        canonicalCastId(slot.voiceId) === canon
      ) {
        slot.actor.getHeadWorldPos(out);
        return true;
      }
    }
    const anchorExact = this.headAnchors.get(key);
    if (anchorExact) {
      out.copy(anchorExact.pos);
      return true;
    }
    for (const anchor of this.headAnchors.values()) {
      if (
        anchor.voiceId === key ||
        anchor.castId === key ||
        anchor.castId === canon ||
        canonicalCastId(anchor.voiceId) === canon
      ) {
        out.copy(anchor.pos);
        return true;
      }
    }
    return false;
  }

  private removeSlot(slot: ManagedActorSlot): void {
    this.root.remove(slot.actor.group);
    slot.actor.dispose();
  }

  dispose(): void {
    for (const slot of this.slots.entries()) {
      this.removeSlot(slot[1]);
    }
    this.slots.clear();
    this.scene.remove(this.root);
  }
}
