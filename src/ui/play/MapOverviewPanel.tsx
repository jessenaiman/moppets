/**
 * Interactive Blueprint Radar Map Overlay (`M` key) with zone warps and collapsible Dev Rooms.
 */
import { playStudioController } from "../../play/playStudioController.ts";
import type { StageWorldId } from "../../stage/stageWorlds.ts";
import {
	Farm16ZonesPanel,
	PlayZoneRadarSvg,
	Studio404MasterSpacesPanel,
} from "../PlayMapRadarAndThumbstick.tsx";
import type { PlayStudioSession } from "./usePlayStudioSession.ts";

export function MapOverviewPanel({ session }: { readonly session: PlayStudioSession }) {
	const { hud, loc, isFarmFamily, devRoomsOpen, setDevRoomsOpen, showLocations } = session;
	if (hud.phase !== "MapOverview") return null;

	return (
		<div
			data-testid="interactive-map-overlay"
			className="pointer-events-auto fixed top-3 right-3 z-40 max-h-[calc(100vh-6.5rem)] w-[min(88vw,19.5rem)] overflow-y-auto rounded-xl border border-[#3B362E] bg-[#151310]/94 p-3 shadow-2xl backdrop-blur-md"
		>
			<div className="mb-2 flex items-center justify-between">
				<span className="text-xs font-bold tracking-wider text-[#D9A75C] uppercase">
					{isFarmFamily ? "Old MacDonald’s Farm Map" : "Studio 404 · Moppets & Misfits Map"}
				</span>
				<button
					type="button"
					onClick={() => playStudioController.dispatch({ type: "toggleMapOverview" })}
					className="rounded border border-[#3B362E] px-2 py-0.5 text-[10px] text-[#C8BFB2] cursor-pointer"
				>
					Close (M)
				</button>
			</div>

			<PlayZoneRadarSvg loc={loc} hud={hud} />
			<Farm16ZonesPanel hud={hud} />

			<div className="mb-2 border-t border-[#2B2722] pt-2">
				<div className="mb-1.5 flex items-center justify-between text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">
					<span>{isFarmFamily ? "Valley Rooms" : "Walkable Rooms"}</span>
					<span>{showLocations.length}</span>
				</div>
				<div data-testid="walkable-rooms-list" className="flex flex-col gap-1">
					{showLocations.map((item) => {
						const active = item.id === hud.locationId;
						return (
							<button
								key={item.id}
								type="button"
								data-testid={`map-warp-${item.id}`}
								onClick={() =>
									playStudioController.dispatch({
										type: "travelToLocation",
										locationId: item.id as StageWorldId,
									})
								}
								className={`flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-left text-xs cursor-pointer ${
									active
										? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
										: "border-[#2B2722] bg-[#1A1714] text-[#F4EFE6] hover:border-[#D9A75C]"
								}`}
							>
								<span className="truncate">
									<span className="mr-1.5 text-[10px] font-bold text-[#D9A75C]">{item.zoneCode}</span>
									{item.world.shortLabel}
								</span>
								<span className="text-[10px] text-[#9E9587]">
									{item.scene3dReady ? "3D" : "Default"}
								</span>
							</button>
						);
					})}
				</div>
			</div>

			{!isFarmFamily && hud.fullMapSpaces.length > 0 && (
				<div className="border-t border-[#2B2722] pt-2">
					<button
						type="button"
						data-testid="toggle-dev-rooms"
						aria-expanded={devRoomsOpen}
						onClick={() => setDevRoomsOpen((v) => !v)}
						className="flex w-full items-center justify-between rounded-lg border border-[#2F2A24] bg-[#191613] px-2.5 py-1.5 text-[10px] font-bold tracking-wider text-[#9E9587] uppercase hover:border-[#D9A75C] hover:text-[#FFE099] cursor-pointer"
					>
						<span>Z-01 CAD Camera Presets</span>
						<span>{devRoomsOpen ? "Hide" : `Show (${hud.fullMapSpaces.length})`}</span>
					</button>

					{devRoomsOpen && (
						<div data-testid="dev-rooms-list" className="mt-2 space-y-2">
							<p className="text-[10px] leading-snug text-[#9E9587]">
								Moves camera/mark within the Z-01 CAD layout only (does not switch <code>?world=</code> room).
							</p>
							<Studio404MasterSpacesPanel hud={hud} />
						</div>
					)}
				</div>
			)}
		</div>
	);
}
