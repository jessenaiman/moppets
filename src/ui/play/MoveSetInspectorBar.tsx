/**
 * Contextual Move Set inspector bar (`S-44`) for positioning and rotating movable props.
 */
import { playStudioController } from "../../play/playStudioController.ts";
import type { PlayHudSnapshot } from "../../play/playStudioTypes.ts";
import { triggerSakugaDownbeat } from "../sakuga/sakugaCore.ts";

export function MoveSetInspectorBar({ hud }: { readonly hud: PlayHudSnapshot }) {
	if (!hud.moveSetMode || hud.phase === "PlacePerformanceArea" || hud.phase === "MapOverview") {
		return null;
	}
	const selectedModule = hud.movableModules.find((m) => m.id === hud.selectedModuleId) ?? null;
	const dispatch = (cmd: Parameters<typeof playStudioController.dispatch>[0]) => playStudioController.dispatch(cmd);

	return (
		<div
			data-testid="move-set-controls"
			className="pointer-events-auto absolute bottom-20 left-1/2 z-30 flex max-w-[96vw] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-xl border border-[#7EF0B1]/70 bg-[#131815]/95 px-3 py-2 shadow-2xl backdrop-blur-md"
		>
			<span className="text-[11px] font-bold tracking-wider text-[#7EF0B1] uppercase">
				Move Set
			</span>
			<select
				data-testid="move-set-module-select"
				aria-label="Select Movable Set Module"
				value={hud.selectedModuleId ?? ""}
				onChange={(e) => {
					dispatch({ type: "selectMovableModule", moduleId: e.target.value || null });
					e.currentTarget.blur();
				}}
				className="max-w-[12rem] truncate rounded border border-[#2C3F36] bg-[#101C16] px-2 py-1 text-[11px] font-semibold text-[#F4EFE6] cursor-pointer"
			>
				<option value="">
					{hud.movableModules.length > 0 ? "Click floor piece or pick…" : "No movable modules"}
				</option>
				{hud.movableModules.map((mod) => (
					<option key={mod.id} value={mod.id}>
						{mod.label}
					</option>
				))}
			</select>
			{selectedModule && (
				<span className="hidden text-[10px] text-[#9E9587] tabular-nums sm:inline">
					({selectedModule.x.toFixed(2)}, {selectedModule.z.toFixed(2)}) ·{" "}
					{Math.round((selectedModule.rotY * 180) / Math.PI)}°
				</span>
			)}
			<button
				type="button"
				disabled={!selectedModule}
				data-testid="move-set-rotate-left"
				onClick={() =>
					selectedModule &&
					dispatch({ type: "rotateMovableModule", moduleId: selectedModule.id, deltaRad: -(Math.PI / 12) })
				}
				className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] disabled:opacity-40 cursor-pointer"
				title="Rotate Left 15° (Q)"
			>
				⟲ Q
			</button>
			<button
				type="button"
				disabled={!selectedModule}
				data-testid="move-set-rotate-right"
				onClick={() =>
					selectedModule &&
					dispatch({ type: "rotateMovableModule", moduleId: selectedModule.id, deltaRad: Math.PI / 12 })
				}
				className="rounded border border-[#3B362E] bg-[#12100E] px-2 py-1 text-[11px] text-[#E6DDD0] disabled:opacity-40 cursor-pointer"
				title="Rotate Right 15° (E)"
			>
				⟳ E
			</button>
			<button
				type="button"
				data-testid="move-set-snap-toggle"
				aria-pressed={hud.movableSnapEnabled}
				onClick={() => dispatch({ type: "toggleMovableSnap" })}
				className={`rounded border px-2 py-1 text-[11px] font-semibold cursor-pointer ${
					hud.movableSnapEnabled
						? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
						: "border-[#3B362E] bg-[#12100E] text-[#9E9587]"
				}`}
			>
				Snap: {hud.movableSnapEnabled ? "Grid / 15°" : "Free"}
			</button>
			<button
				type="button"
				data-testid="move-set-save-layout"
				onClick={(e) => {
					triggerSakugaDownbeat(e.currentTarget, "#7EF0B1");
					dispatch({ type: "saveMovableLayout" });
				}}
				className="rounded-md border border-[#6BFF9C] bg-[#133020] px-2.5 py-1 text-xs font-semibold text-[#6BFF9C] cursor-pointer"
			>
				Save Layout
			</button>
			<button
				type="button"
				data-testid="move-set-reset-layout"
				onClick={() => dispatch({ type: "resetMovableLayout" })}
				className="rounded-md border border-[#4A2520] bg-[#20110F] px-2 py-1 text-xs text-[#FF8E7A] cursor-pointer"
			>
				Reset Layout
			</button>
			<button
				type="button"
				data-testid="move-set-done"
				onClick={() => dispatch({ type: "toggleMoveSetMode", enabled: false })}
				className="rounded-md border border-[#3B362E] bg-[#12100E] px-2 py-1 text-xs text-[#B8AFA0] cursor-pointer"
			>
				Done (Esc)
			</button>
		</div>
	);
}
