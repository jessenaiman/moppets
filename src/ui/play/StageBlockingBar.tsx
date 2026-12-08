/**
 * Contextual floating bar for stage mark placement (`PlacePerformanceArea`) and active stage framing (`S-24`).
 */
import { playStudioController } from "../../play/playStudioController.ts";
import type { PlayHudSnapshot, PlayStudioCommand, StageFormationKind, StageShotPreset } from "../../play/playStudioTypes.ts";
import { triggerSakugaStageSlam } from "../sakuga/sakugaCore.ts";

const FORMATIONS: readonly StageFormationKind[] = ["solo", "quartet", "chorus"];
const SHOTS: readonly StageShotPreset[] = ["wide", "medium", "closeup"];
const DARK_BTN = "rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] cursor-pointer";
const send = (cmd: PlayStudioCommand) => playStudioController.dispatch(cmd);

function PlacementBar({ hud }: { readonly hud: PlayHudSnapshot }) {
	const draft = hud.placementDraft;
	if (!draft) return null;

	return (
		<div
			data-testid="stage-placement-controls"
			className="pointer-events-auto absolute bottom-20 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#D9A75C]/70 bg-[#171411]/95 px-3 py-2 shadow-2xl backdrop-blur-md"
		>
			<span className={`text-xs font-semibold ${draft.valid ? "text-[#6BFF9C]" : "text-[#FF9B42]"}`}>
				{draft.valid ? "Spot Clear" : draft.invalidReason ?? "Blocked"}
			</span>
			<button type="button" data-testid="draft-rotate-left" title="Rotate Stage Left ([)" className={DARK_BTN}
				onClick={() => send({ type: "adjustStageDraft", deltaYaw: -0.25 })}>⟲</button>
			<button type="button" data-testid="draft-rotate-right" title="Rotate Stage Right (])" className={DARK_BTN}
				onClick={() => send({ type: "adjustStageDraft", deltaYaw: 0.25 })}>⟳</button>
			<button type="button" data-testid="draft-radius-down" title="Smaller Stage Ring" className={DARK_BTN}
				onClick={() => send({ type: "adjustStageDraft", radius: draft.radius - 0.2 })}>R-</button>
			<button type="button" data-testid="draft-radius-up" title="Wider Stage Ring" className={DARK_BTN}
				onClick={() => send({ type: "adjustStageDraft", radius: draft.radius + 0.2 })}>R+</button>
			{FORMATIONS.map((fk) => (
				<button key={fk} type="button" onClick={() => send({ type: "adjustStageDraft", formationKind: fk })}
					className={`rounded border px-2 py-1 text-[11px] font-medium capitalize cursor-pointer ${
						draft.formationKind === fk ? "border-[#D9A75C] bg-[#2D2316] text-[#FFE099]" : "border-[#3B362E] bg-[#12100E] text-[#C8BFB2]"
					}`}>{fk}</button>
			))}
			{SHOTS.map((sp) => (
				<button key={sp} type="button" onClick={() => send({ type: "adjustStageDraft", shotPreset: sp })}
					className={`rounded border px-2 py-1 text-[11px] font-medium capitalize cursor-pointer ${
						draft.shotPreset === sp ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]" : "border-[#3B362E] bg-[#12100E] text-[#C8BFB2]"
					}`}>{sp}</button>
			))}
			<button type="button" disabled={!draft.valid} data-testid="confirm-place-stage-btn"
				onClick={(e) => { triggerSakugaStageSlam(e.currentTarget); send({ type: "confirmPlaceStage" }); }}
				className="rounded-md border border-[#6BFF9C] bg-[#133020] px-2.5 py-1 text-xs font-semibold text-[#6BFF9C] disabled:opacity-40 cursor-pointer">
				Set Marks Here
			</button>
			<button type="button" disabled={!draft.valid} data-testid="confirm-open-stage-editor-btn"
				onClick={() => send({ type: "confirmPlaceStage", openEditor: true })}
				className="rounded-md border border-[#D9A75C] bg-[#332614] px-2.5 py-1 text-xs font-semibold text-[#FFE099] disabled:opacity-40 cursor-pointer">
				Capture &amp; Open in Stage Editor
			</button>
			<button type="button" onClick={() => send({ type: "cancelPlaceStage" })}
				className="rounded-md border border-[#3B362E] bg-[#12100E] px-2 py-1 text-xs text-[#B8AFA0] cursor-pointer">
				Cancel
			</button>
		</div>
	);
}

function ActiveStageBanner({ hud }: { readonly hud: PlayHudSnapshot }) {
	const stage = hud.activeStage;
	if (!stage || hud.phase === "PlacePerformanceArea" || hud.moveSetMode) return null;

	return (
		<div
			data-testid="active-stage-banner"
			className="pointer-events-auto absolute bottom-20 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#D9A75C]/60 bg-[#171411]/92 px-3 py-1.5 backdrop-blur-md"
		>
			<span className="text-xs font-semibold text-[#FFE099]">{stage.label}</span>
			{SHOTS.map((sp) => (
				<button key={sp} type="button" data-testid={`active-stage-shot-${sp}`}
					onClick={() => send({ type: "setActiveStageShot", shotPreset: sp })}
					className={`rounded border px-2 py-0.5 text-[11px] font-medium capitalize cursor-pointer ${
						stage.shotPreset === sp ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]" : "border-[#3B362E] bg-[#12100E] text-[#C8BFB2]"
					}`}>{sp}</button>
			))}
			<button type="button" data-testid="open-active-stage-editor-btn"
				onClick={() => playStudioController.openActiveStageInEditor()}
				className="rounded border border-[#6BFF9C] bg-[#133020] px-2.5 py-0.5 text-xs font-semibold text-[#6BFF9C] cursor-pointer">
				Open Stage Editor
			</button>
			<button type="button" data-testid="strike-stage-btn"
				onClick={() => send({ type: "strikeActiveStage" })}
				className="rounded border border-[#3B362E] bg-[#141210] px-2 py-0.5 text-xs text-[#E08B73] cursor-pointer">
				Strike
			</button>
			<button type="button" data-testid="delete-stage-bookmark-btn"
				onClick={() => send({ type: "strikeActiveStage", deleteBookmark: true })}
				className="rounded border border-[#4A2520] bg-[#20110F] px-2 py-0.5 text-xs text-[#FF8E7A] cursor-pointer">
				Delete
			</button>
		</div>
	);
}

export function StageBlockingBar({ hud }: { readonly hud: PlayHudSnapshot }) {
	if (hud.phase === "PlacePerformanceArea" && hud.placementDraft) {
		return <PlacementBar hud={hud} />;
	}
	return <ActiveStageBanner hud={hud} />;
}
