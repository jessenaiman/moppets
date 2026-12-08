/**
 * Slide-out Music, Score & DAW Drawer (`N` key) with seek scrubber.
 */
import { seek } from "../../choir/ensemble.ts";
import { playStudioController } from "../../play/playStudioController.ts";
import type { PlayHudSnapshot } from "../../play/playStudioTypes.ts";
import { useEnsemble, useMoppet } from "../choirStores.ts";
import { ResponsiveSheetMusic } from "../studio/ResponsiveSheetMusic.tsx";

export function ScoreStandDrawer({
	open,
	onClose,
	hud,
}: {
	readonly open: boolean;
	readonly onClose: () => void;
	readonly hud: PlayHudSnapshot;
}) {
	const ensembleStatus = useEnsemble((s) => s.status);
	const ensembleTime = useEnsemble((s) => s.time);
	const ensembleDuration = useEnsemble((s) => s.duration);
	const pieceTitle = useMoppet((s) => s.piece.title);

	if (!open) return null;

	const playing = hud.rehearsingSong || ensembleStatus === "playing";
	const maxDuration = Math.max(0.1, ensembleDuration);

	return (
		<aside
			data-testid="play-sheet-drawer"
			aria-label="Music, Score & DAW Drawer"
			className="pointer-events-auto fixed top-3 left-3 bottom-20 z-40 flex w-[min(94vw,42rem)] flex-col overflow-hidden rounded-xl border border-[#3B362E] bg-[#141210]/96 p-3 shadow-2xl backdrop-blur-md"
		>
			<div className="mb-2 flex flex-wrap items-center justify-between gap-2 border-b border-[#2E2A23] pb-2">
				<div className="flex items-center gap-2">
					<span className="text-xs font-bold tracking-wider text-[#FFE099] uppercase">
						Music &amp; Score Stand
					</span>
					<span className="text-[11px] text-[#C8BFB2]">{pieceTitle}</span>
				</div>
				<div className="flex items-center gap-1.5">
					<button
						type="button"
						data-testid="drawer-play-stop-btn"
						onClick={() =>
							playStudioController.dispatch({
								type: playing ? "stopStagePerformance" : "startStagePerformance",
							})
						}
						className={`rounded border px-2.5 py-0.5 text-xs font-semibold cursor-pointer ${
							playing
								? "border-[#FF9B42] bg-[#301D10] text-[#FFBE78]"
								: "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
						}`}
					>
						{playing ? "Stop" : "Play"}
					</button>
					<button
						type="button"
						data-testid="drawer-close-sheet-btn"
						onClick={onClose}
						className="rounded border border-[#3B362E] px-2 py-0.5 text-[11px] text-[#C8BFB2] cursor-pointer"
					>
						Close (N)
					</button>
				</div>
			</div>

			<div className="mb-2 flex items-center gap-2 rounded-lg border border-[#2B2722] bg-[#191613] px-2.5 py-1.5 text-[11px] text-[#D8CFC2]">
				<span className="tabular-nums text-[#7EF0B1]">
					{ensembleTime.toFixed(1)}s / {maxDuration.toFixed(1)}s
				</span>
				<input
					type="range"
					aria-label="Seek Score Time"
					min={0}
					max={maxDuration}
					step={0.1}
					value={Math.min(ensembleTime, maxDuration)}
					onChange={(e) => seek(Number(e.target.value))}
					className="h-1.5 flex-1 accent-[#D9A75C] cursor-pointer"
				/>
				<span className="text-[10px] tracking-wider text-[#9E9587] uppercase">{ensembleStatus}</span>
			</div>

			<div className="flex min-h-0 flex-1 overflow-y-auto rounded-lg border border-[#2B2722]">
				<ResponsiveSheetMusic />
			</div>
		</aside>
	);
}
