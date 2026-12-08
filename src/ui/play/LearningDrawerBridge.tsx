/**
 * Thin bridge mapping `PlayHudSnapshot` and `playStudioController.dispatch` into `StudioLearningDrawer`.
 */
import { playPaperFoldRustle } from "../../audio/paperFoldSfx.ts";
import { playStudioController } from "../../play/playStudioController.ts";
import type { PlayHudSnapshot, PlayStudioCommand } from "../../play/playStudioTypes.ts";
import { StudioLearningDrawer } from "../studio/StudioLearningDrawer.tsx";

const send = (cmd: PlayStudioCommand) => playStudioController.dispatch(cmd);

export function LearningDrawerBridge({
	open,
	onClose,
	hud,
}: {
	readonly open: boolean;
	readonly onClose: () => void;
	readonly hud: PlayHudSnapshot;
}) {
	return (
		<StudioLearningDrawer
			open={open}
			onClose={onClose}
			preset={hud.cinemaLightingPreset}
			debugMode={hud.cinemaDebugMode}
			telemetry={hud.cinemaTelemetry}
			onSelectPreset={(preset) => send({ type: "setCinemaLightingPreset", preset })}
			onSelectDebugMode={(mode) => send({ type: "setCinemaDebugMode", mode })}
			moveSetMode={hud.moveSetMode}
			colliderDebugVisible={hud.colliderDebugVisible}
			movableModuleCount={hud.movableModules.length}
			onToggleMoveSetMode={() => send({ type: "toggleMoveSetMode" })}
			onToggleColliderDebug={() => send({ type: "toggleColliderDebug" })}
			roughOverlayEnabled={hud.roughOverlayEnabled}
			pomEnabled={hud.pomEnabled}
			pomDepth={hud.pomDepth}
			hazeIntensity={hud.hazeIntensity}
			godRayIntensity={hud.godRayIntensity}
			smokeIntensity={hud.smokeIntensity}
			materialDebugMode={hud.materialDebugMode}
			materialsTelemetry={hud.materialsTelemetry}
			onSetRoughOverlayEnabled={(enabled) => send({ type: "setRoughOverlayEnabled", enabled })}
			onSetPomEnabled={(enabled) => send({ type: "setPomEnabled", enabled })}
			onSetPomDepth={(depth) => send({ type: "setPomDepth", depth })}
			onSetHazeIntensity={(intensity) => send({ type: "setHazeIntensity", intensity })}
			onSetGodRayIntensity={(intensity) => send({ type: "setGodRayIntensity", intensity })}
			onSetSmokeIntensity={(intensity) => send({ type: "setSmokeIntensity", intensity })}
			onSetMaterialDebugMode={(mode) => send({ type: "setMaterialDebugMode", mode })}
			cameraRigMode={hud.cameraRigMode}
			postEnabled={hud.postEnabled}
			bloomIntensity={hud.bloomIntensity}
			dofEnabled={hud.dofEnabled}
			dofStrength={hud.dofStrength}
			cinemaPostTelemetry={hud.cinemaPostTelemetry}
			onSelectCameraRigMode={(mode) => send({ type: "setCameraRigMode", mode })}
			onSetPostEnabled={(enabled) => send({ type: "setPostEnabled", enabled })}
			onSetBloomIntensity={(intensity) => send({ type: "setBloomIntensity", intensity })}
			onSetDofEnabled={(enabled) => send({ type: "setDofEnabled", enabled })}
			onSetDofStrength={(strength) => send({ type: "setDofStrength", strength })}
			duMaquetteVisible={hud.duMaquetteVisible}
			duFitDebugVisible={hud.duFitDebugVisible}
			duMaquetteTelemetry={hud.duMaquetteTelemetry}
			onSetDuMaquetteVisible={(visible) => send({ type: "setDuMaquetteVisible", visible })}
			onSetDuFitDebugVisible={(visible) => send({ type: "setDuFitDebugVisible", visible })}
			filmMaskDebugMode={hud.filmMaskDebugMode}
			filmMaskChromaMode={hud.filmMaskChromaMode}
			filmMaskSocketGlow={hud.filmMaskSocketGlow}
			filmMaskChromaDespill={hud.filmMaskChromaDespill}
			filmMaskTelemetry={hud.filmMaskTelemetry}
			onSetFilmMaskDebugMode={(mode) => send({ type: "setFilmMaskDebugMode", mode })}
			onSetFilmMaskChromaMode={(mode) => send({ type: "setFilmMaskChromaMode", mode })}
			onSetFilmMaskSocketGlow={(glow) => send({ type: "setFilmMaskSocketGlow", glow })}
			onSetFilmMaskChromaDespill={(despill) => send({ type: "setFilmMaskChromaDespill", despill })}
			onTriggerPopUpFold={() => {
				playPaperFoldRustle();
				send({ type: "triggerPopUpFold" });
			}}
		/>
	);
}
