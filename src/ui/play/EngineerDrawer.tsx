/**
 * Slide-over Engineer & Pipeline Drawer (`L` key): Stage, Export, Show, and Debug tabs.
 */
import { playPaperFoldRustle } from "../../audio/paperFoldSfx.ts";
import { playStudioController } from "../../play/playStudioController.ts";
import type { CinemaDebugMode, PlayStudioCommand } from "../../play/playStudioTypes.ts";
import type { StageWorldId } from "../../stage/stageWorlds.ts";
import { dropV8SetStageMarker } from "../../stage/v8DirectorCameraAndMarker.ts";
import { triggerSakugaStageSlam } from "../sakuga/sakugaCore.ts";
import { TierSwitchBar } from "./tactileControls.tsx";
import type { EngineerTabId, PlayStudioSession } from "./usePlayStudioSession.ts";

const TABS: readonly { id: EngineerTabId; label: string }[] = [
	{ id: "stage", label: "Stage" }, { id: "export", label: "Export" }, { id: "show", label: "Show" }, { id: "debug", label: "Debug" },
];
const DEBUG_MODES: readonly { id: CinemaDebugMode; label: string }[] = [
	{ id: "normal", label: "Normal" }, { id: "clay-shadows", label: "Clay + Shadows" },
	{ id: "practical-only", label: "Practical Only" }, { id: "shadow-frustum", label: "Shadow Frustum" },
];
const SCALES: readonly ("auto" | "1x" | "2.5x")[] = ["auto", "1x", "2.5x"];
const btnCls = (on: boolean, tone = "border-[#62F7FF] bg-[#102630] text-[#62F7FF]") =>
	`rounded border px-2.5 py-1.5 text-left text-[11px] font-semibold cursor-pointer ${on ? tone : "border-[#3B362E] bg-[#1A1714] text-[#E6DDD0] hover:border-[#D9A75C]"}`;
const send = (cmd: PlayStudioCommand) => playStudioController.dispatch(cmd);

function StageTab({ session }: { readonly session: PlayStudioSession }) {
	const { hud, directorRig, sheetOpen, setSheetOpen, guidesVisible, setGuidesVisible, setStoryboardNotice } = session;
	const placing = hud.phase === "PlacePerformanceArea";
	return (
		<div className="space-y-3">
			<div className="grid grid-cols-2 gap-1.5">
				<button type="button" data-testid="btn-set-stage" className={btnCls(placing, "border-[#6BFF9C] bg-[#122D1E] text-[#6BFF9C]")}
					onClick={(e) => { triggerSakugaStageSlam(e.currentTarget); send({ type: placing ? "cancelPlaceStage" : "beginPlaceStage" }); }}>
					{placing ? "Cancel Stage" : "Set Stage"}
				</button>
				<button type="button" data-testid="btn-drop-stage-marker" className={btnCls(Boolean(directorRig.marker))}
					onClick={() => { const m = dropV8SetStageMarker(); setStoryboardNotice(`Stage mark: ${m.zoneId} (${m.position[0]}, ${m.position[2]})`); }}>
					{directorRig.marker ? `Mark ${directorRig.marker.zoneId} [G]` : "Stage Mark [G]"}
				</button>
				<button type="button" data-testid="btn-move-set-mode" aria-pressed={hud.moveSetMode} className={btnCls(hud.moveSetMode, "border-[#7EF0B1] bg-[#122D1E] text-[#7EF0B1]")}
					onClick={() => send({ type: "toggleMoveSetMode" })}>Move Set</button>
				<button type="button" data-testid="btn-toggle-sheet-drawer" aria-expanded={sheetOpen} className={btnCls(sheetOpen)}
					onClick={() => setSheetOpen((v) => !v)}>Score [N]</button>
				<button type="button" data-testid="btn-toggle-lineart-guides" aria-pressed={guidesVisible} className={btnCls(guidesVisible)}
					onClick={() => setGuidesVisible((v) => !v)}>Guides [V]</button>
				<button type="button" data-testid="btn-toggle-actors-follow" className={btnCls(hud.followMode === "follow")}
					onClick={() => send({ type: hud.followMode === "follow" ? "holdActors" : "rallyActors" })}>
					{hud.followMode === "follow" ? "Actors: Follow [F]" : "Actors: Hold [F]"}
				</button>
				<button type="button" data-testid="btn-toggle-abc-comparison" aria-pressed={hud.abcComparisonEnabled}
					className={btnCls(hud.abcComparisonEnabled, "border-[#FFE099] bg-[#2C2418] text-[#FFE099]")}
					onClick={() => send({ type: "toggleAbcComparison" })}>
					A/B/C Trio Lineup
				</button>
				<button type="button" data-testid="btn-full-map-tour" aria-pressed={hud.fullMapTourEnabled} className={btnCls(hud.fullMapTourEnabled)}
					onClick={() => send({ type: "toggleFullMapTour" })}>Full Map Tour</button>
			</div>
			<div className="flex items-center justify-between gap-2">
				<span className="text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">Tier [T]</span>
				<TierSwitchBar mode={hud.rigMode} prefix="engineer-tier" />
			</div>
			<div>
				<div className="mb-1 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">Cast Scale Double</div>
				<div className="grid grid-cols-3 gap-1.5">
					{SCALES.map((m) => (
						<button key={m} type="button" data-testid={`scale-${m === "2.5x" ? "25x" : m}`}
							aria-pressed={hud.castScaleMode === m} className={btnCls(hud.castScaleMode === m)}
							onClick={() => send({ type: "setCastScaleMode", mode: m })}>
							{m === "auto" ? "Auto" : m === "1x" ? "1×" : "2.5×"}
						</button>
					))}
				</div>
			</div>
			{hud.savedStagesForLocation.length > 0 && (
				<div>
					<div className="mb-1 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">Saved Stages</div>
					<div className="flex flex-wrap gap-1.5">
						{hud.savedStagesForLocation.map((stg) => (
							<button key={stg.id} type="button" data-testid={`saved-stage-bookmark-${stg.id}`}
								className={btnCls(hud.activeStage?.id === stg.id, "border-[#6BFF9C] bg-[#133020] text-[#6BFF9C]")}
								onClick={() => send({ type: "activateSavedStage", stageId: stg.id })}>
								{stg.label}
							</button>
						))}
					</div>
				</div>
			)}
			<button type="button" data-testid="btn-popup-fold" className={`${btnCls(false)} w-full`}
				onClick={() => { playPaperFoldRustle(); send({ type: "triggerPopUpFold" }); }}>
				Pop-Up Fold Unfold
			</button>
		</div>
	);
}

function ExportTab({ session }: { readonly session: PlayStudioSession }) {
	const { hud, storyboardBusy, runCapturePack, runPrevisShutter } = session;
	const editorHref = `/?editor=1&world=${encodeURIComponent(hud.locationId)}${hud.activeStage ? `&stage=${encodeURIComponent(hud.activeStage.id)}` : ""}`;
	return (
		<div className="flex flex-col gap-2">
			<button type="button" data-testid="btn-capture-storyboard-pack" disabled={storyboardBusy} className={btnCls(storyboardBusy, "border-[#FFE099] bg-[#332712] text-[#FFE099]")} onClick={runCapturePack}>
				{storyboardBusy ? "Capturing Storyboard Pack…" : "Capture Storyboard Pack (16:9 + 9:16)"}
			</button>
			<button type="button" disabled={storyboardBusy} className={btnCls(false)} onClick={runPrevisShutter}>
				{storyboardBusy ? "Running Pre-Vis…" : "Trigger Flow Pre-Vis Shutter [P]"}
			</button>
			<a href={editorHref} data-testid="play-to-stage-editor-link" onClick={() => playStudioController.saveMovableSetBeforeEditorHandoff()}
				className="rounded border border-[#D9A75C]/70 bg-[#241D14] px-3 py-2 text-center text-xs font-semibold text-[#FFE099] no-underline hover:bg-[#33281B]">Open Stage Editor →</a>
		</div>
	);
}

function ShowTab({ session }: { readonly session: PlayStudioSession }) {
	const { hud, isFarmFamily, showLocations } = session;
	return (
		<div className="space-y-3">
			<div data-testid="quick-map-switcher" className="grid grid-cols-2 gap-1.5">
				<button type="button" data-testid="quick-map-studio404" className={btnCls(!isFarmFamily)}
					onClick={() => send({ type: "switchShow", showId: "studio-404" })}>Studio 404</button>
				<button type="button" data-testid="quick-map-farm" className={btnCls(isFarmFamily)}
					onClick={() => send({ type: "switchShow", showId: "macdonald-farm" })}>Old MacDonald’s Farm</button>
			</div>
			<div className="space-y-1">
				<div className="text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">Quick Room Jump</div>
				{showLocations.map((item) => (
					<button key={item.id} type="button" className={`${btnCls(item.id === hud.locationId)} flex w-full items-center justify-between`}
						onClick={() => send({ type: "travelToLocation", locationId: item.id as StageWorldId })}>
						<span className="truncate"><span className="mr-1.5 text-[#D9A75C]">{item.zoneCode}</span>{item.world.shortLabel}</span>
						<span className="text-[10px] text-[#9E9587]">{item.scene3dReady ? "3D" : "Default"}</span>
					</button>
				))}
			</div>
		</div>
	);
}

function DebugTab({ session }: { readonly session: PlayStudioSession }) {
	const { hud, setShaderInspectorOpen } = session;
	return (
		<div className="space-y-2.5">
			<div className="grid grid-cols-2 gap-1.5">
				{DEBUG_MODES.map((m) => (
					<button key={m.id} type="button" className={btnCls(hud.cinemaDebugMode === m.id)}
						onClick={() => send({ type: "setCinemaDebugMode", mode: m.id })}>{m.label}</button>
				))}
				<button type="button" className={btnCls(hud.colliderDebugVisible)}
					onClick={() => send({ type: "toggleColliderDebug" })}>Collider Wireframe</button>
				<button type="button" className={btnCls(hud.duMaquetteVisible)}
					onClick={() => send({ type: "setDuMaquetteVisible", visible: !hud.duMaquetteVisible })}>DU Maquette</button>
			</div>
			<button type="button" className={`${btnCls(false, "")} w-full border-[#D9A75C]/60 bg-[#221B13] text-[#FFE099]`}
				onClick={() => setShaderInspectorOpen(true)}>
				Open Full Shader &amp; Learning Inspector
			</button>
		</div>
	);
}

export function EngineerDrawer({ session }: { readonly session: PlayStudioSession }) {
	const { hud, engineerOpen, setEngineerOpen, engineerTab, setEngineerTab } = session;
	if (!engineerOpen || hud.phase === "MapOverview") return null;

	return (
		<aside data-testid="engineer-drawer" aria-label="Studio 404 Engineer Drawer"
			className="pointer-events-auto fixed top-3 right-3 bottom-20 z-40 flex w-[min(92vw,21.5rem)] flex-col overflow-hidden rounded-xl border border-[#3B362E] bg-[#141210]/96 shadow-2xl backdrop-blur-md">
			<div className="flex items-center justify-between border-b border-[#2E2A23] px-3 py-2">
				<span className="text-xs font-bold tracking-wider text-[#FFE099] uppercase">Engineer Drawer [L]</span>
				<button type="button" onClick={() => setEngineerOpen(false)}
					className="rounded border border-[#3B362E] px-2 py-0.5 text-[11px] text-[#C8BFB2] cursor-pointer">Close</button>
			</div>
			<div className="grid grid-cols-4 gap-1 border-b border-[#2E2A23] px-2.5 py-1.5">
				{TABS.map((t) => (
					<button key={t.id} type="button" onClick={() => setEngineerTab(t.id)}
						className={`rounded py-1 text-[11px] font-semibold cursor-pointer ${
							engineerTab === t.id ? "bg-[#2A2218] text-[#FFE099]" : "text-[#9E9587] hover:text-[#E6DDD0]"
						}`}>{t.label}</button>
				))}
			</div>
			<div className="min-h-0 flex-1 overflow-y-auto p-3">
				{engineerTab === "stage" && <StageTab session={session} />}
				{engineerTab === "export" && <ExportTab session={session} />}
				{engineerTab === "show" && <ShowTab session={session} />}
				{engineerTab === "debug" && <DebugTab session={session} />}
			</div>
			<footer className="space-y-0.5 border-t border-[#2E2A23] bg-[#0F0D0B] px-3 py-2 font-mono text-[10px] text-[#9E9587]">
				<div className="flex items-center justify-between gap-2">
					<span data-testid="play-webgpu-badge" className="truncate">{hud.gpuStatus?.label ?? "Initializing…"}</span>
					<span className="shrink-0 tabular-nums">({hud.leaderX.toFixed(1)}, {hud.leaderZ.toFixed(1)}) · {hud.actorsOnMarksCount}/{hud.actorCount} marks</span>
				</div>
				<div className="truncate text-[#787065]">Space Play · T Tier · C Lens · 1–5 Light · M Map · L Eng · H/Tab Clean</div>
			</footer>
		</aside>
	);
}
