/**
 * Cast Performer & Articulation Synchronizer (`SRP`):
 * Maps leader-only Explore walk vs PlacePerformanceArea standees vs Performing/Cued ensemble
 * and drives `StageActorsManager` + `V8AbcTierShowcase3D`.
 */
import type * as THREE from "three";
import { getCastCharacter } from "../choir/castManifest.ts";
import { pose as sampleEnsemblePose } from "../choir/ensemble.ts";
import { livePose } from "../choir/live.ts";
import { resolvePerformerCel } from "../choir/performer.ts";
import { resolveStageVoiceColor } from "../choir/voiceColors.ts";
import type { StageActorsManager, PerformerUpdateInput } from "../stage/actors3D.ts";
import { getShowWorldForStage } from "../stage/mapLocations.ts";
import { poseToVocalArtic } from "../stage/stageGrooveAndFormation.ts";
import { resolveMapWalkPosition } from "../stage/stageSurface.ts";
import type { V8AbcTierShowcase3D } from "../stage/v8AbcTierShowcase3D.ts";
import { resolveDisplayYawForRigMode, resolveDoubleSidedCardstockYaw } from "./playCameraRig.ts";
import { computeStageFormationMarks, resolveLeaderVoiceId } from "./playFormationPlanner.ts";
import { resolveActorProceduralKinematics } from "./playProceduralMotion.ts";
import type { PlayStudioState } from "./playStudioTypes.ts";

export function syncStagePerformers(params: {
  readonly st: PlayStudioState;
  readonly camera: THREE.PerspectiveCamera;
  readonly beat: number;
  readonly ensActive: boolean;
  readonly baseHeight: number;
  readonly foldFlat: boolean;
  readonly cadShellActive: boolean;
  readonly actorsMgr: StageActorsManager;
  readonly abcShowcase: V8AbcTierShowcase3D;
}): void {
  const { st, camera, beat, ensActive, baseHeight, foldFlat, cadShellActive, actorsMgr, abcShowcase } = params;
  const simplifiedTier = st.rigMode === "papercraft";
  const minCastScale = getShowWorldForStage(st.locationId) === "macdonald-farm" ? 0.14 : 0.65;
  const activeLivePose = livePose();

  const buildInput = (p: {
    key: string;
    castId: string;
    voiceId?: string;
    x: number;
    y: number;
    z: number;
    facingYaw: number;
    bankRad: number;
    stridePhase: number;
    speed: number;
    singing: boolean;
    cueRemainingSec: number;
    headYaw: number;
    phaseIndex: number;
    beatOffset?: number;
    humming?: boolean;
    staticCutout?: boolean;
  }): PerformerUpdateInput => {
    const manifest = getCastCharacter(p.castId);
    const isStaticCutout = Boolean(p.staticCutout);
    const ensPose = !isStaticCutout && ensActive && p.voiceId ? sampleEnsemblePose(p.voiceId) : null;
    const cueActive = !isStaticCutout && !ensActive && p.cueRemainingSec > 0;
    const cuePose = cueActive ? activeLivePose : null;
    const sampledPose = ensPose?.singing ? ensPose : cuePose?.singing ? cuePose : null;
    const artic = poseToVocalArtic(sampledPose ?? undefined);
    const vocalActive = Boolean(sampledPose?.singing) || (cueActive && p.cueRemainingSec > 0.05);
    const humActive = !isStaticCutout && !ensActive && !vocalActive && Boolean(p.humming);
    const proc = isStaticCutout
      ? { hopY: 0, squashX: 1, stretchY: 1, leanRad: 0, actionClip: null }
      : resolveActorProceduralKinematics({
          speed: p.speed,
          stridePhase: p.stridePhase,
          bankRad: p.bankRad,
          singing: vocalActive || humActive,
          cueRemainingSec: p.cueRemainingSec,
        });
    const hasDoubleSidedCardstock = p.castId.toLowerCase() === "tabby" && simplifiedTier && !isStaticCutout;
    const displayYaw = hasDoubleSidedCardstock
      ? resolveDoubleSidedCardstockYaw(p.facingYaw, camera.position, p.x, p.z)
      : resolveDisplayYawForRigMode(p.facingYaw, camera.position, p.x, p.z, isStaticCutout ? true : simplifiedTier);
    const actorBeat = isStaticCutout ? 0 : beat + (p.beatOffset ?? 0);
    const mouthOpen = isStaticCutout ? false : sampledPose ? sampledPose.open > 0.06 : vocalActive;
    const level = isStaticCutout
      ? 0
      : sampledPose
        ? Math.max(0.18, sampledPose.level)
        : vocalActive
          ? 0.55 + 0.25 * Math.sin(st.simTimeSec * 9.5)
          : humActive
            ? 0.22
            : 0;
    const actorWorldHeight = baseHeight * Math.max(minCastScale, Math.min(2.2, manifest?.scaleFactor ?? 1));
    const cel = resolvePerformerCel(
      p.castId,
      {
        singing: p.singing || vocalActive || humActive,
        level,
        open: sampledPose ? sampledPose.open : mouthOpen ? 0.65 : 0,
        viseme: sampledPose ? sampledPose.viseme : 0,
      },
      actorBeat,
      isStaticCutout ? 0 : st.simTimeSec,
      p.phaseIndex,
      mouthOpen,
      isStaticCutout,
    );
    return {
      key: p.key,
      castId: p.castId,
      manifest,
      cel,
      accentColor: manifest?.color ?? resolveStageVoiceColor("soprano"),
      worldId: st.locationId,
      x: p.x,
      y: p.y + proc.hopY,
      z: p.z,
      floorY: p.y,
      worldHeight: actorWorldHeight,
      facing: 1,
      rotY: displayYaw,
      squashX: proc.squashX,
      stretchY: proc.stretchY,
      leanRad: proc.leanRad,
      timeSec: isStaticCutout ? 0 : st.simTimeSec,
      beat: actorBeat,
      performing: !isStaticCutout && st.phase === "Performing",
      singing: !isStaticCutout && (vocalActive || humActive),
      level,
      mouthOpen,
      gagActive: false,
      phaseIndex: p.phaseIndex,
      actionClip: proc.actionClip,
      clipProgress01: isStaticCutout ? 0 : (p.stridePhase / (Math.PI * 2)) % 1,
      headYaw: isStaticCutout ? 0 : p.headYaw,
      artic,
      rigPreference: isStaticCutout ? "papercraft" : st.rigMode,
      popupActive: true,
      foldFlat,
      allowFullYaw: true,
      staticCutout: isStaticCutout,
    };
  };

  const leaderCueRem = Math.max(0, st.leader.cueUntilSec - st.simTimeSec);
  const stageChosen = st.activeStageId !== null || st.phase === "Performing";
  const isPlacingStage = st.phase === "PlacePerformanceArea" && Boolean(st.placementDraft);

  let castInputs: PerformerUpdateInput[] = [];
  if (isPlacingStage && st.placementDraft) {
    const draft = st.placementDraft;
    const draftMarks = computeStageFormationMarks({
      locationId: st.locationId,
      actorIds: st.actors.map((a) => a.castId),
      centerX: draft.centerX,
      centerZ: draft.centerZ,
      facingYaw: draft.facingYaw,
      radius: draft.radius,
      formationKind: draft.formationKind,
    });
    castInputs = st.actors.map((a, idx) => {
      const mk = draftMarks[idx];
      const mx = mk?.x ?? a.x, mz = mk?.z ?? a.z;
      const my = mk ? resolveMapWalkPosition(st.locationId, mx, mz).y : a.y;
      return buildInput({
        key: `play-actor-${a.castId}`, castId: a.castId, voiceId: a.voiceId,
        x: mx, y: my, z: mz, facingYaw: mk?.facingYaw ?? draft.facingYaw,
        bankRad: 0, stridePhase: 0, speed: 0, singing: false, cueRemainingSec: 0, headYaw: 0, phaseIndex: idx + 1, staticCutout: true,
      });
    });
  } else if (stageChosen || (!st.soloSubject && st.actors.some((a) => st.simTimeSec < a.cueUntilSec))) {
    castInputs = st.actors.map((a, idx) => {
      const isCued = st.simTimeSec < a.cueUntilSec;
      const freezeCast = !stageChosen && !isCued;
      return buildInput({
        key: `play-actor-${a.castId}`, castId: a.castId, voiceId: a.voiceId,
        x: a.x, y: a.y, z: a.z, facingYaw: a.facingYaw, bankRad: 0,
        stridePhase: freezeCast ? 0 : a.stridePhase, speed: freezeCast ? 0 : a.speed,
        singing: !freezeCast && isCued, cueRemainingSec: freezeCast ? 0 : Math.max(0, a.cueUntilSec - st.simTimeSec),
        headYaw: freezeCast ? 0 : a.headLookYaw, phaseIndex: idx + 1, beatOffset: a.traitBias === "beat-lag" ? -0.18 : 0,
        humming: !freezeCast && a.mood === "humming", staticCutout: freezeCast,
      });
    });
  }

  const leaderInput = buildInput({
    key: `play-leader-${st.leader.castId}`,
    castId: st.leader.castId,
    voiceId: resolveLeaderVoiceId(st.leader.castId, st.activeSongId),
    x: st.leader.x, y: st.leader.y, z: st.leader.z, facingYaw: st.leader.facingYaw, bankRad: st.leader.bankRad,
    stridePhase: st.leader.stridePhase, speed: st.leader.speed, singing: leaderCueRem > 0, cueRemainingSec: leaderCueRem,
    headYaw: 0, phaseIndex: 0, staticCutout: isPlacingStage,
  });

  abcShowcase.update(!cadShellActive && st.abcComparisonEnabled, st.leader.x, st.leader.y, st.leader.z, leaderInput);
  const inputs: PerformerUpdateInput[] = st.abcComparisonEnabled ? [...castInputs] : [leaderInput, ...castInputs];
  actorsMgr.syncAll(cadShellActive ? [] : inputs);
}
