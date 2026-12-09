/**
 * Collapsible Pillar 3 Learning & Debug Drawer (`S-45`).
 *
 * Surfaces live Visual Debug Mode switches (`Normal`, `Clay + Shadows`,
 * `Practical Lights Only`, `Shadow Frustum`), real-time Three.js lighting &
 * shadow telemetry from `CinemaLightingRigController`, and plain-English
 * Learn Pillar 3 mini-cards explaining what each technique is doing on screen.
 */
import { useState, useSyncExternalStore } from "react";
import {
  ASSET_SLOT_ORDER,
  STUDIO404_ASSET_SLOTS,
  getAssetSlotSnapshot,
  resetAllAssetSlots,
  setSlotVariant,
  subscribeAllAssetSlots,
} from "../../stage/studio404AssetSlots.ts";
import type {
  CinemaCameraRigMode,
  CinemaDebugMode,
  CinemaLightingPresetId,
  CinemaLightingTelemetry,
  CinemaPostTelemetry,
  FilmMaskDebugMode,
  FilmMaskTelemetry,
  MaterialDebugMode,
  Studio404DuMaquetteTelemetry,
  StudioMaterialsAtmosphereTelemetry,
} from "../../play/playStudioTypes.ts";

export interface StudioLearningDrawerProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly preset: CinemaLightingPresetId;
  readonly debugMode: CinemaDebugMode;
  readonly telemetry: CinemaLightingTelemetry | null;
  readonly onSelectPreset: (preset: CinemaLightingPresetId) => void;
  readonly onSelectDebugMode: (mode: CinemaDebugMode) => void;
  readonly moveSetMode?: boolean;
  readonly colliderDebugVisible?: boolean;
  readonly movableModuleCount?: number;
  readonly onToggleMoveSetMode?: () => void;
  readonly onToggleColliderDebug?: () => void;
  readonly roughOverlayEnabled?: boolean;
  readonly pomEnabled?: boolean;
  readonly pomDepth?: number;
  readonly hazeIntensity?: number;
  readonly godRayIntensity?: number;
  readonly smokeIntensity?: number;
  readonly materialDebugMode?: MaterialDebugMode;
  readonly materialsTelemetry?: StudioMaterialsAtmosphereTelemetry | null;
  readonly onSetRoughOverlayEnabled?: (enabled: boolean) => void;
  readonly onSetPomEnabled?: (enabled: boolean) => void;
  readonly onSetPomDepth?: (depth: number) => void;
  readonly onSetHazeIntensity?: (intensity: number) => void;
  readonly onSetGodRayIntensity?: (intensity: number) => void;
  readonly onSetSmokeIntensity?: (intensity: number) => void;
  readonly onSetMaterialDebugMode?: (mode: MaterialDebugMode) => void;
  readonly cameraRigMode?: CinemaCameraRigMode;
  readonly postEnabled?: boolean;
  readonly bloomIntensity?: number;
  readonly dofEnabled?: boolean;
  readonly dofStrength?: number;
  readonly cinemaPostTelemetry?: CinemaPostTelemetry | null;
  readonly onSelectCameraRigMode?: (mode: CinemaCameraRigMode) => void;
  readonly onSetPostEnabled?: (enabled: boolean) => void;
  readonly onSetBloomIntensity?: (intensity: number) => void;
  readonly onSetDofEnabled?: (enabled: boolean) => void;
  readonly onSetDofStrength?: (strength: number) => void;
  readonly duMaquetteVisible?: boolean;
  readonly duFitDebugVisible?: boolean;
  readonly duMaquetteTelemetry?: Studio404DuMaquetteTelemetry | null;
  readonly onSetDuMaquetteVisible?: (visible: boolean) => void;
  readonly onSetDuFitDebugVisible?: (visible: boolean) => void;
  readonly filmMaskDebugMode?: FilmMaskDebugMode;
  readonly filmMaskChromaMode?: "green" | "blue";
  readonly filmMaskSocketGlow?: number;
  readonly filmMaskChromaDespill?: number;
  readonly filmMaskTelemetry?: FilmMaskTelemetry | null;
  readonly onSetFilmMaskDebugMode?: (mode: FilmMaskDebugMode) => void;
  readonly onSetFilmMaskChromaMode?: (mode: "green" | "blue") => void;
  readonly onSetFilmMaskSocketGlow?: (glow: number) => void;
  readonly onSetFilmMaskChromaDespill?: (despill: number) => void;
  readonly onTriggerPopUpFold?: () => void;
}

export const CINEMA_PRESET_OPTIONS: readonly {
  readonly id: CinemaLightingPresetId;
  readonly label: string;
  readonly shortLabel: string;
  readonly dotColor: string;
}[] = [
  { id: "daylight", label: "Daylight", shortLabel: "Daylight", dotColor: "#FFE8A8" },
  { id: "golden-hour", label: "Golden Hour", shortLabel: "Golden", dotColor: "#FFB35C" },
  { id: "blue-hour", label: "Blue Hour", shortLabel: "Blue Hr", dotColor: "#7AC3FF" },
  { id: "night-stage", label: "Night Stage", shortLabel: "Night", dotColor: "#A98CFF" },
  { id: "blackout-hold", label: "Blackout Hold", shortLabel: "Blackout", dotColor: "#34D399" },
];

const DEBUG_MODE_OPTIONS: readonly {
  readonly id: CinemaDebugMode;
  readonly label: string;
  readonly hint: string;
}[] = [
  { id: "normal", label: "Normal", hint: "Full lit diorama" },
  { id: "clay-shadows", label: "Clay + Shadows", hint: "Matte light & AO check" },
  { id: "practical-only", label: "Practical Lights Only", hint: "Isolate set fixtures" },
  { id: "shadow-frustum", label: "Shadow Frustum", hint: "Show shadow camera box" },
];

const LEARN_PILLAR_3_CARDS: readonly {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly inspectMode: CinemaDebugMode;
  readonly inspectLabel: string;
  readonly summary: string;
}[] = [
  {
    id: "single-sun-key",
    title: "Single-Sun Key & Bounce Ratio",
    badge: "Key + Hemi",
    inspectMode: "normal",
    inspectLabel: "View Normal",
    summary:
      "One directional key light (sun or studio Fresnel) sets clear light-and-shadow direction, balanced with a Hemisphere sky/ground bounce and subtle PMREM fill so 2D cutouts and 3D props keep depth without flattening or blowing out.",
  },
  {
    id: "texel-snapped-shadows",
    title: "Texel-Snapped Shadow Frustum",
    badge: "Anti-Shimmer",
    inspectMode: "shadow-frustum",
    inspectLabel: "Show Frustum",
    summary:
      "A tight orthographic shadow camera follows the active set and snaps its center to whole shadow-map texels so edges never shimmer during movement. Calibrated bias and normalBias prevent peter-panning (detached shadows) and shadow acne.",
  },
  {
    id: "movable-practicals",
    title: "Movable Practical Fixtures",
    badge: "Set-Parented",
    inspectMode: "practical-only",
    inspectLabel: "Isolate Practicals",
    summary:
      "Warm stage lamps, footlights, glowing windows, and barn lanterns live inside each location or placed stage group—so pools of practical light move right along with the set and spill onto nearby cardboard flats and actors.",
  },
  {
    id: "contact-ao-grounding",
    title: "Contact AO Grounding",
    badge: "Floor Anchor",
    inspectMode: "clay-shadows",
    inspectLabel: "Inspect Clay",
    summary:
      "Subtle floor contact-occlusion decals sit directly under 2D cardboard cutout bases and 3D props to darken the crease where object meets floor, anchoring every piece visually so nothing ever appears to float.",
  },
];

const LEARN_MOVABLE_SET_CARDS: readonly {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
}[] = [
  {
    id: "floor-plane-raycast",
    title: "Floor-Plane Raycasting",
    badge: "XZ Drag",
    summary:
      "Clicking a flat or 3D prop projects your pointer ray onto the y = 0 stage floor plane so set pieces glide smoothly across [x, z] without drifting toward or away from the camera.",
  },
  {
    id: "spring-damped-settling",
    title: "Spring-Damped Set Settling",
    badge: "Grounded",
    summary:
      "Releasing a dragged cutout or prop engages a critically damped spring that settles its position, yaw, and contact-AO decal onto the floor with zero floating geometry.",
  },
  {
    id: "dynamic-collider-rebake",
    title: "Dynamic Collider Re-baking",
    badge: "Walkable",
    summary:
      "Every move or rotation immediately updates the stage's obstacle colliders so the Director and ensemble actors steer cleanly around the rearranged set.",
  },
];

const MATERIAL_DEBUG_OPTIONS: readonly {
  readonly id: MaterialDebugMode;
  readonly label: string;
}[] = [
  { id: "normal", label: "Normal" },
  { id: "pom-height", label: "POM Height" },
  { id: "roughness", label: "Roughness" },
];

const LEARN_PILLAR_4_CARDS: readonly {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
}[] = [
  {
    id: "roughjs-procedural",
    title: "Rough.js Sketchy Flats",
    badge: "CanvasTexture",
    summary:
      "Rough.js procedurally draws hand-inked hatch lines, die-cut cardboard edges, and washi-tape labels onto CanvasTextures so backdrops look like tactile handcrafted sets.",
  },
  {
    id: "pom-raymarching",
    title: "Parallax Occlusion Mapping",
    badge: "GLSL Relief",
    summary:
      "Height-field raymarching steps along the view ray inside WebGL2 fragment shaders to carve deep brick, acoustic tile, and barn-wood relief with self-shadowing on flat panels.",
  },
  {
    id: "depth-aerial-haze",
    title: "Depth Aerial Haze & VFX",
    badge: "Atmosphere",
    summary:
      "Distance-based aerial haze separates foreground, midground, and background flats while shadowed studio god-rays and drifting smoke wisps add living depth.",
  },
];

export const CAMERA_RIG_OPTIONS: readonly {
  readonly id: CinemaCameraRigMode;
  readonly label: string;
  readonly shortLabel: string;
}[] = [
  { id: "director-follow", label: "Walk Character", shortLabel: "Walk" },
  { id: "free-cam", label: "Free Camera", shortLabel: "Free" },
  { id: "tabletop-overview", label: "Tabletop Overview", shortLabel: "Tabletop" },
  { id: "cinema-dolly", label: "Cinema Dolly", shortLabel: "Cinema Dolly" },
  { id: "moppet-eye", label: "Moppet Eye (6\")", shortLabel: "Moppet 6\"" },
];

const LEARN_PILLAR_5_CARDS: readonly {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
}[] = [
  {
    id: "camera-rig-handoffs",
    title: "Camera Rig Handoffs",
    badge: "Slerp + Damped",
    summary:
      "Director Follow, Tabletop Overview, and Cinema Dolly blend smoothly with exponential position damping and quaternion slerp so switching angles never snaps or jitters.",
  },
  {
    id: "agx-tone-mapping",
    title: "AgX Scene-Referred Tone Mapping",
    badge: "AgX",
    summary:
      "AgX preserves natural highlight roll-off so bright practical lamps and neon accents stay vibrant while matte cardboard flats never wash out.",
  },
  {
    id: "selective-hdr-bloom",
    title: "Selective HDR Bloom",
    badge: "Thresholded",
    summary:
      "Only bright emissive lamps, CRT screens, and sunlit highlights bloom softly, keeping paper textures and character outlines crisp.",
  },
  {
    id: "miniature-shallow-dof",
    title: "Miniature Tilt-Shift DoF",
    badge: "Tilt-Shift",
    summary:
      "An optical focus band keeps the active performance stage razor-sharp while gently blurring distant studio walls for a handcrafted tabletop miniature feel.",
  },
];

const LEARN_DU_MAQUETTE_CARDS: readonly {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
}[] = [
  {
    id: "du-cardboard-first",
    title: "Why DU-Scaled Cardboard First?",
    badge: "100 DU = 254 mm",
    summary:
      "Building every soundstage zone and action space as exact DU-scaled cardboard boxes before hero props proves sightlines, doorway clearances, and character scale (70 DU Moonbell to 200 DU Gruff) with zero guesswork.",
  },
  {
    id: "action-spaces-fit",
    title: "4 Moppet Action Spaces",
    badge: "ACT-01..04",
    summary:
      "Curtain Wings, Front Apron footlights, Scene Dock rolling flat wagons, and Floor-Pocket Cable Subways sit flush on Y = 0 with paper-brad pivots and zero floating or clipping geometry.",
  },
];

const FILM_MASK_OPTIONS: readonly {
  readonly id: FilmMaskDebugMode;
  readonly label: string;
}[] = [
  { id: "composite", label: "Composite Live" },
  { id: "chroma-key", label: "Green Chroma Key" },
  { id: "pink-sockets", label: "Pink Socket Matte" },
  { id: "blackout-sockets", label: "Blackout Sockets" },
];

const LEARN_FILM_MASK_CARDS: readonly {
  readonly id: string;
  readonly title: string;
  readonly badge: string;
  readonly summary: string;
}[] = [
  {
    id: "chroma-key-despill",
    title: "Mode G / Mode B Chroma Despill",
    badge: "#00FF00 / #0000FF",
    summary:
      "Primary chroma keying punches out green or blue stage cards with soft edge falloff and spill suppression so dark slate and timber show zero colored halo.",
  },
  {
    id: "pink-socket-matte",
    title: "#FF00FF Reactive Pink Sockets",
    badge: "sockets.json",
    summary:
      "Pure #FF00FF magenta cutouts act as secondary-alpha sockets—stripped clean and replaced with live CHIMERA audio-reactive CRTs, ON AIR lamps, and VU bars that glow solo in Blackout Hold.",
  },
  {
    id: "ffmpeg-video-cli",
    title: "Matching FFmpeg Video Compositor",
    badge: "MP4 Pipeline",
    summary:
      "Run node tools/film-mask-video-composite.mjs to apply the exact same chromakey, despill, and colorkey=0xFF00FF socket overlay to exported .mp4 footage.",
  },
];

function formatPresetLabel(id: CinemaLightingPresetId): string {
  return CINEMA_PRESET_OPTIONS.find((p) => p.id === id)?.label ?? id;
}

function formatDebugLabel(mode: CinemaDebugMode): string {
  return DEBUG_MODE_OPTIONS.find((m) => m.id === mode)?.label ?? mode;
}

export function StudioLearningDrawer({
  open,
  onClose,
  preset,
  debugMode,
  telemetry,
  onSelectPreset,
  onSelectDebugMode,
  moveSetMode = false,
  colliderDebugVisible = false,
  movableModuleCount = 0,
  onToggleMoveSetMode,
  onToggleColliderDebug,
  roughOverlayEnabled = true,
  pomEnabled = true,
  pomDepth = 0.055,
  hazeIntensity = 0.48,
  godRayIntensity = 0.55,
  smokeIntensity = 0.45,
  materialDebugMode = "normal",
  materialsTelemetry = null,
  onSetRoughOverlayEnabled,
  onSetPomEnabled,
  onSetPomDepth,
  onSetHazeIntensity,
  onSetGodRayIntensity,
  onSetSmokeIntensity,
  onSetMaterialDebugMode,
  cameraRigMode = "director-follow",
  postEnabled = true,
  bloomIntensity = 0.35,
  dofEnabled = true,
  dofStrength = 0.45,
  cinemaPostTelemetry = null,
  onSelectCameraRigMode,
  onSetPostEnabled,
  onSetBloomIntensity,
  onSetDofEnabled,
  onSetDofStrength,
  duMaquetteVisible = true,
  duFitDebugVisible = false,
  duMaquetteTelemetry = null,
  onSetDuMaquetteVisible,
  onSetDuFitDebugVisible,
  filmMaskDebugMode = "composite",
  filmMaskChromaMode = "green",
  filmMaskSocketGlow = 1.25,
  filmMaskChromaDespill = 0.85,
  filmMaskTelemetry = null,
  onSetFilmMaskDebugMode,
  onSetFilmMaskChromaMode,
  onSetFilmMaskSocketGlow,
  onSetFilmMaskChromaDespill,
  onTriggerPopUpFold,
}: StudioLearningDrawerProps) {
  const [pillar4Open, setPillar4Open] = useState(true);
  const [pillar5Open, setPillar5Open] = useState(true);
  const [duSectionOpen, setDuSectionOpen] = useState(true);
  const [filmMaskOpen, setFilmMaskOpen] = useState(true);
  const slotSnapshot = useSyncExternalStore(
    subscribeAllAssetSlots,
    getAssetSlotSnapshot,
    getAssetSlotSnapshot,
  );
  if (!open) return null;

  const activePreset = telemetry?.preset ?? preset;
  const activeDebug = telemetry?.debugMode ?? debugMode;
  const frustumHalf = telemetry ? telemetry.shadowFrustumSize * 0.5 : null;
  const texelCm = telemetry ? telemetry.shadowTexelWorldSize * 100 : null;

  return (
    <aside
      data-testid="studio-learning-drawer"
      aria-label="Pillar 3 Cinema Lighting Learning and Debug Drawer"
      className="pointer-events-auto absolute top-14 right-2.5 z-40 flex max-h-[calc(100vh-7.5rem)] w-[min(88vw,17.25rem)] flex-col overflow-hidden rounded-xl border border-[#3B362E] bg-[#141210]/94 shadow-2xl backdrop-blur-md"
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 border-b border-[#2C2822] px-2.5 py-2">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="size-2 shrink-0 rounded-full bg-[#FFB35C]" />
          <div className="min-w-0">
            <div className="text-[11px] font-bold tracking-wider text-[#FFE099] uppercase">
              Pillar 3 · Learn &amp; Debug
            </div>
            <div className="text-[10px] text-[#9E9587]">
              Lighting, Practicals &amp; Shadows
            </div>
          </div>
        </div>
        <button
          type="button"
          data-testid="btn-close-learning-drawer"
          onClick={onClose}
          className="shrink-0 whitespace-nowrap rounded border border-[#3B362E] bg-[#1C1916] px-2 py-0.5 text-[10px] font-semibold text-[#C8BFB2] hover:border-[#D9A75C] hover:text-[#FFE099] cursor-pointer"
        >
          Close (L)
        </button>
      </div>

      {/* Scrollable body */}
      <div className="flex-1 space-y-2.5 overflow-y-auto p-2.5">
        {/* Time-of-Day Preset quick mirror inside drawer */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-bold tracking-wider text-[#D9A75C] uppercase">
              Time-of-Day Preset
            </span>
            <span className="text-[10px] text-[#9E9587]">{formatPresetLabel(activePreset)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {CINEMA_PRESET_OPTIONS.map((opt) => {
              const active = preset === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`drawer-preset-${opt.id}`}
                  onClick={() => onSelectPreset(opt.id)}
                  className={`flex items-center gap-1.5 rounded-lg border px-2 py-1 text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                    active
                      ? "border-[#D9A75C] bg-[#2B2216] text-[#FFE099]"
                      : "border-[#2D2923] bg-[#1A1714] text-[#D8CFC2] hover:border-[#6B5D47]"
                  }`}
                >
                  <span
                    className="size-2 shrink-0 rounded-full"
                    style={{ backgroundColor: opt.dotColor }}
                  />
                  <span className="truncate">{opt.label}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Visual Debug Mode buttons */}
        <section>
          <div className="mb-1.5 flex items-center justify-between">
            <span className="text-[10px] font-bold tracking-wider text-[#62F7FF] uppercase">
              Visual Debug Mode
            </span>
            <span className="text-[10px] text-[#9E9587]">{formatDebugLabel(activeDebug)}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {DEBUG_MODE_OPTIONS.map((opt) => {
              const active = debugMode === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  data-testid={`cinema-debug-${opt.id}`}
                  aria-pressed={active}
                  onClick={() => onSelectDebugMode(opt.id)}
                  className={`rounded-lg border px-2 py-1.5 text-left transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-[#62F7FF] cursor-pointer ${
                    active
                      ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF] ring-1 ring-[#62F7FF]/45"
                      : "border-[#2D2923] bg-[#1A1714] text-[#E6DDD0] hover:border-[#62F7FF]/50"
                  }`}
                >
                  <div className="text-[11px] font-semibold leading-tight">{opt.label}</div>
                  <div
                    className={`mt-0.5 text-[9px] leading-tight ${
                      active ? "text-[#9CEEFF]" : "text-[#9E9587]"
                    }`}
                  >
                    {opt.hint}
                  </div>
                </button>
              );
            })}
          </div>
        </section>

        {/* Live Swappable Asset Slots (non-locking Flow & isolated layer A/B preview) */}
        <section
          data-testid="asset-slot-switcher"
          className="rounded-lg border border-[#3B362E] bg-[#161310] p-2.5"
        >
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold tracking-wider text-[#FFE099] uppercase">
              Swappable Asset Slots
            </span>
            <button
              type="button"
              data-testid="asset-slots-reset"
              onClick={resetAllAssetSlots}
              className="rounded border border-[#3B362E] bg-[#1D1915] px-1.5 py-0.5 text-[9px] text-[#C8BFB2] hover:border-[#FFB35C]/60 hover:text-[#FFE099] cursor-pointer"
            >
              Defaults
            </button>
          </div>
          <div className="space-y-2">
            {ASSET_SLOT_ORDER.map((slotId) => {
              const slot = STUDIO404_ASSET_SLOTS[slotId];
              const activeId = slotSnapshot[slotId];
              return (
                <div key={slotId} className="space-y-1">
                  <div className="text-[10px] font-semibold text-[#D6CEC2]">{slot.label}</div>
                  <div className="flex flex-wrap gap-1">
                    {slot.variants.map((variant) => {
                      const active = activeId === variant.id;
                      return (
                        <button
                          key={variant.id}
                          type="button"
                          title={variant.hint}
                          data-testid={`asset-slot-${slotId}-${variant.id}`}
                          aria-pressed={active}
                          onClick={() => setSlotVariant(slotId, variant.id)}
                          className={`rounded border px-2 py-1 text-[10px] font-medium transition-colors cursor-pointer ${
                            active
                              ? "border-[#FFB35C] bg-[#2B1F11] text-[#FFE099] ring-1 ring-[#FFB35C]/40"
                              : "border-[#2D2923] bg-[#1A1714] text-[#B8AFA2] hover:border-[#FFB35C]/50 hover:text-[#F4EFE6]"
                          }`}
                        >
                          {variant.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Live Telemetry Readout */}
        <section
          data-testid="cinema-telemetry-readout"
          className="rounded-lg border border-[#2D2923] bg-[#110F0D] p-2.5"
        >
          <div className="mb-2 flex items-center justify-between">
            <span className="text-[10px] font-bold tracking-wider text-[#7EF0B1] uppercase">
              Live Rig Telemetry
            </span>
            <span className="text-[10px] text-[#9E9587] tabular-nums">
              {telemetry ? telemetry.worldId : "awaiting frame…"}
            </span>
          </div>

          <dl className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px] tabular-nums">
            <div>
              <dt className="text-[9px] uppercase text-[#8C8375]">Active Preset</dt>
              <dd data-testid="telemetry-preset" className="font-semibold text-[#FFE099]">
                {formatPresetLabel(activePreset)}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] uppercase text-[#8C8375]">Practical Lights</dt>
              <dd data-testid="telemetry-practicals" className="font-semibold text-[#7EF0B1]">
                {telemetry ? `${telemetry.activePracticalCount} active` : "—"}
                {telemetry ? (
                  <span className="ml-1 text-[10px] font-normal text-[#9E9587]">
                    · {telemetry.contactGroundingCount} AO
                  </span>
                ) : null}
              </dd>
            </div>

            <div>
              <dt className="text-[9px] uppercase text-[#8C8375]">Shadow Frustum</dt>
              <dd data-testid="telemetry-frustum" className="font-semibold text-[#F4EFE6]">
                {telemetry && frustumHalf !== null
                  ? `±${frustumHalf.toFixed(1)}m (${telemetry.shadowMapSize}px)`
                  : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] uppercase text-[#8C8375]">Texel / Range</dt>
              <dd className="font-medium text-[#D8CFC2]">
                {telemetry && texelCm !== null
                  ? `${texelCm.toFixed(2)} cm · ${telemetry.shadowNear.toFixed(1)}–${telemetry.shadowFar.toFixed(0)}m`
                  : "—"}
              </dd>
            </div>

            <div>
              <dt className="text-[9px] uppercase text-[#8C8375]">Shadow Bias</dt>
              <dd data-testid="telemetry-bias" className="font-semibold text-[#62F7FF]">
                {telemetry ? telemetry.shadowBias.toFixed(5) : "—"}
              </dd>
            </div>
            <div>
              <dt className="text-[9px] uppercase text-[#8C8375]">Normal Bias</dt>
              <dd data-testid="telemetry-normal-bias" className="font-semibold text-[#62F7FF]">
                {telemetry ? telemetry.shadowNormalBias.toFixed(3) : "—"}
              </dd>
            </div>

            <div className="col-span-2 border-t border-[#23201C] pt-1.5">
              <dt className="text-[9px] uppercase text-[#8C8375]">Key / Hemi / Env Intensity</dt>
              <dd className="mt-0.5 flex items-center justify-between text-[10px] text-[#D8CFC2]">
                <span>
                  {telemetry
                    ? `Key ${telemetry.keyIntensity.toFixed(2)} · Hemi ${telemetry.hemiIntensity.toFixed(2)} · Env ${telemetry.envIntensity.toFixed(2)}`
                    : "Waiting for lighting rig telemetry…"}
                </span>
              </dd>
              {telemetry && (
                <div className="mt-0.5 text-[9px] text-[#8C8375]">
                  Key dir ({telemetry.keyDirection.x.toFixed(2)}, {telemetry.keyDirection.y.toFixed(2)},{" "}
                  {telemetry.keyDirection.z.toFixed(2)})
                </div>
              )}
            </div>
          </dl>
        </section>

        {/* Plain-English Learn Pillar 3 Mini-Cards */}
        <section data-testid="cinema-learn-cards" className="space-y-2">
          <div className="text-[10px] font-bold tracking-wider text-[#D9A75C] uppercase">
            Learn Pillar 3 · What’s Running Live
          </div>
          {LEARN_PILLAR_3_CARDS.map((card) => {
            const highlighted = activeDebug === card.inspectMode && activeDebug !== "normal";
            return (
              <article
                key={card.id}
                data-testid={`learn-card-${card.id}`}
                className={`rounded-lg border p-2.5 transition-colors ${
                  highlighted
                    ? "border-[#62F7FF]/70 bg-[#11222A]/90"
                    : "border-[#2A2620] bg-[#191613]/90"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold text-[#F4EFE6]">{card.title}</h3>
                  <span className="shrink-0 rounded bg-[#26211B] px-1.5 py-0.5 text-[9px] font-semibold text-[#D9A75C]">
                    {card.badge}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#C8BFB2]">{card.summary}</p>
                <div className="mt-1.5 flex justify-end">
                  <button
                    type="button"
                    onClick={() => onSelectDebugMode(card.inspectMode)}
                    className={`rounded border px-2 py-0.5 text-[10px] font-semibold cursor-pointer ${
                      debugMode === card.inspectMode
                        ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                        : "border-[#3B362E] bg-[#141210] text-[#FFE099] hover:border-[#D9A75C]"
                    }`}
                  >
                    {debugMode === card.inspectMode ? "Active" : card.inspectLabel}
                  </button>
                </div>
              </article>
            );
          })}
        </section>

        {/* Movable Set (S-44) Debug & Plain-English Cards */}
        <section data-testid="movable-set-learning-section" className="space-y-2 border-t border-[#2C2822] pt-2.5">
          <div className="flex items-center justify-between">
            <span className="text-[10px] font-bold tracking-wider text-[#7EF0B1] uppercase">
              Movable Set (S-44)
            </span>
            <span className="text-[10px] text-[#9E9587] tabular-nums">
              {movableModuleCount} modules
            </span>
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {onToggleMoveSetMode && (
              <button
                type="button"
                data-testid="drawer-toggle-move-set"
                aria-pressed={moveSetMode}
                onClick={onToggleMoveSetMode}
                className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                  moveSetMode
                    ? "border-[#7EF0B1] bg-[#133020] text-[#7EF0B1]"
                    : "border-[#2D2923] bg-[#1A1714] text-[#E6DDD0] hover:border-[#7EF0B1]/50"
                }`}
              >
                <div className="text-[11px] font-semibold leading-tight">Move Set (G)</div>
                <div className={`mt-0.5 text-[9px] leading-tight ${moveSetMode ? "text-[#A7F5CA]" : "text-[#9E9587]"}`}>
                  {moveSetMode ? "Drag XZ · Q/E rot" : "Arrange flats & props"}
                </div>
              </button>
            )}
            {onToggleColliderDebug && (
              <button
                type="button"
                data-testid="toggle-collider-debug"
                aria-pressed={colliderDebugVisible}
                onClick={onToggleColliderDebug}
                className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                  colliderDebugVisible
                    ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                    : "border-[#2D2923] bg-[#1A1714] text-[#E6DDD0] hover:border-[#62F7FF]/50"
                }`}
              >
                <div className="text-[11px] font-semibold leading-tight">Bounds &amp; Colliders</div>
                <div className={`mt-0.5 text-[9px] leading-tight ${colliderDebugVisible ? "text-[#9CEEFF]" : "text-[#9E9587]"}`}>
                  {colliderDebugVisible ? "Wireframes shown" : "Show floor colliders"}
                </div>
              </button>
            )}
          </div>

          <div className="space-y-2">
            {LEARN_MOVABLE_SET_CARDS.map((card) => (
              <article
                key={card.id}
                data-testid={`learn-card-${card.id}`}
                className="rounded-lg border border-[#2A2620] bg-[#191613]/90 p-2.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-[11px] font-bold text-[#F4EFE6]">{card.title}</h3>
                  <span className="shrink-0 rounded bg-[#26211B] px-1.5 py-0.5 text-[9px] font-semibold text-[#7EF0B1]">
                    {card.badge}
                  </span>
                </div>
                <p className="mt-1 text-[11px] leading-relaxed text-[#C8BFB2]">{card.summary}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Pillar 4: Materials, POM & Atmosphere (S-46) */}
        <section data-testid="materials-atmosphere-section" className="space-y-2 border-t border-[#2C2822] pt-2.5">
          <button
            type="button"
            data-testid="btn-toggle-pillar4-section"
            aria-expanded={pillar4Open}
            onClick={() => setPillar4Open((v) => !v)}
            className="flex w-full items-center justify-between text-left cursor-pointer"
          >
            <span className="text-[10px] font-bold tracking-wider text-[#FFB35C] uppercase">
              Materials, POM &amp; Atmosphere (S-46)
            </span>
            <span className="text-[10px] text-[#9E9587]">{pillar4Open ? "▾" : "▸"}</span>
          </button>

          {pillar4Open && (
            <div className="space-y-2.5">
              {/* Rough.js & POM toggles */}
              <div className="grid grid-cols-2 gap-1.5">
                {onSetRoughOverlayEnabled && (
                  <button
                    type="button"
                    data-testid="toggle-rough-overlay"
                    aria-pressed={roughOverlayEnabled}
                    onClick={() => onSetRoughOverlayEnabled(!roughOverlayEnabled)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      roughOverlayEnabled
                        ? "border-[#FFB35C] bg-[#2B2216] text-[#FFE099]"
                        : "border-[#2D2923] bg-[#1A1714] text-[#9E9587]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">Rough.js Flats</div>
                    <div className="mt-0.5 text-[9px] leading-tight opacity-85">
                      {roughOverlayEnabled ? "Sketchy ink on" : "Clean paper"}
                    </div>
                  </button>
                )}
                {onSetPomEnabled && (
                  <button
                    type="button"
                    data-testid="toggle-pom-relief"
                    aria-pressed={pomEnabled}
                    onClick={() => onSetPomEnabled(!pomEnabled)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      pomEnabled
                        ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                        : "border-[#2D2923] bg-[#1A1714] text-[#9E9587]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">POM Relief</div>
                    <div className="mt-0.5 text-[9px] leading-tight opacity-85">
                      {pomEnabled ? "GLSL raymarch on" : "Flat albedo"}
                    </div>
                  </button>
                )}
              </div>

              {/* POM Depth Slider */}
              {onSetPomDepth && (
                <label className="block rounded-lg border border-[#2A2620] bg-[#110F0D] px-2.5 py-1.5">
                  <div className="flex items-center justify-between text-[10px]">
                    <span className="font-semibold text-[#D8CFC2]">Relief Depth</span>
                    <span className="tabular-nums text-[#62F7FF]">{pomDepth.toFixed(3)}</span>
                  </div>
                  <input
                    type="range"
                    data-testid="slider-pom-depth"
                    min={0}
                    max={0.12}
                    step={0.005}
                    value={pomDepth}
                    disabled={!pomEnabled}
                    onChange={(e) => onSetPomDepth(parseFloat(e.target.value))}
                    className="mt-1 h-1.5 w-full cursor-pointer accent-[#62F7FF] disabled:opacity-40"
                  />
                </label>
              )}

              {/* Material Debug Channel */}
              {onSetMaterialDebugMode && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">
                      Material Debug
                    </span>
                    <span className="text-[9px] text-[#9E9587]">
                      {materialsTelemetry?.materialDebugMode ?? materialDebugMode}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {MATERIAL_DEBUG_OPTIONS.map((opt) => {
                      const active = materialDebugMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`material-debug-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => onSetMaterialDebugMode(opt.id)}
                          className={`rounded border px-1.5 py-1 text-[10px] font-semibold cursor-pointer ${
                            active
                              ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                              : "border-[#2D2923] bg-[#1A1714] text-[#C8BFB2] hover:border-[#62F7FF]/50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Atmosphere Sliders */}
              <div className="space-y-1.5 rounded-lg border border-[#2A2620] bg-[#110F0D] p-2">
                {onSetHazeIntensity && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">Aerial Haze</span>
                      <span className="tabular-nums text-[#FFE099]">{Math.round(hazeIntensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-haze-intensity"
                      min={0}
                      max={1}
                      step={0.05}
                      value={hazeIntensity}
                      onChange={(e) => onSetHazeIntensity(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#D9A75C]"
                    />
                  </label>
                )}
                {onSetGodRayIntensity && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">Stage God-Rays</span>
                      <span className="tabular-nums text-[#FFE099]">{Math.round(godRayIntensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-godray-intensity"
                      min={0}
                      max={1}
                      step={0.05}
                      value={godRayIntensity}
                      onChange={(e) => onSetGodRayIntensity(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#D9A75C]"
                    />
                  </label>
                )}
                {onSetSmokeIntensity && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">Smoke Wisps</span>
                      <span className="tabular-nums text-[#FFE099]">{Math.round(smokeIntensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-smoke-intensity"
                      min={0}
                      max={1}
                      step={0.05}
                      value={smokeIntensity}
                      onChange={(e) => onSetSmokeIntensity(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#D9A75C]"
                    />
                  </label>
                )}
              </div>

              {/* Plain-English Learn Pillar 4 Mini-Cards */}
              <div className="space-y-2" data-testid="pillar4-learn-cards">
                {LEARN_PILLAR_4_CARDS.map((card) => (
                  <article
                    key={card.id}
                    data-testid={`learn-card-${card.id}`}
                    className="rounded-lg border border-[#2A2620] bg-[#191613]/90 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-bold text-[#F4EFE6]">{card.title}</h3>
                      <span className="shrink-0 rounded bg-[#26211B] px-1.5 py-0.5 text-[9px] font-semibold text-[#FFB35C]">
                        {card.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#C8BFB2]">{card.summary}</p>
                  </article>
                ))}
                <div
                  data-testid="cutout-intake-tip"
                  className="rounded-lg border border-[#2C3F36] bg-[#101C16]/90 px-2.5 py-1.5 text-[10px] leading-snug text-[#A7F5CA]"
                >
                  <span className="font-bold text-[#7EF0B1]">Cutout Intake:</span>{" "}
                  <code className="text-[#FFE099]">rembg i in.jpg out.png</code> /{" "}
                  <code className="text-[#FFE099]">tools/colab-asset-dispatch.mjs</code>
                </div>
              </div>
            </div>
          )}
        </section>

        {/* Pillar 5: Camera & Cinema Pipeline (S-47) */}
        <section data-testid="cinema-post-section" className="space-y-2 border-t border-[#2C2822] pt-2.5">
          <button
            type="button"
            data-testid="btn-toggle-pillar5-section"
            aria-expanded={pillar5Open}
            onClick={() => setPillar5Open((v) => !v)}
            className="flex w-full items-center justify-between text-left cursor-pointer"
          >
            <span className="text-[10px] font-bold tracking-wider text-[#62F7FF] uppercase">
              Camera &amp; Cinema Pipeline (S-47)
            </span>
            <span className="text-[10px] text-[#9E9587]">{pillar5Open ? "▾" : "▸"}</span>
          </button>

          {pillar5Open && (
            <div className="space-y-2.5">
              {/* Camera Rig buttons */}
              {onSelectCameraRigMode && (
                <div>
                  <div className="mb-1 flex items-center justify-between">
                    <span className="text-[10px] font-bold tracking-wider text-[#9E9587] uppercase">
                      Camera Rig (C)
                    </span>
                    <span className="text-[9px] text-[#62F7FF]">
                      {CAMERA_RIG_OPTIONS.find((r) => r.id === cameraRigMode)?.shortLabel ?? cameraRigMode}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {CAMERA_RIG_OPTIONS.map((opt) => {
                      const active = cameraRigMode === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          data-testid={`drawer-cam-rig-${opt.id}`}
                          aria-pressed={active}
                          onClick={() => onSelectCameraRigMode(opt.id)}
                          className={`rounded border px-1.5 py-1 text-[10px] font-semibold leading-tight cursor-pointer ${
                            active
                              ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                              : "border-[#2D2923] bg-[#1A1714] text-[#C8BFB2] hover:border-[#62F7FF]/50"
                          }`}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Post FX On/Off (No-Post Baseline) + Miniature DoF toggles */}
              <div className="grid grid-cols-2 gap-1.5">
                {onSetPostEnabled && (
                  <button
                    type="button"
                    data-testid="toggle-post-enabled"
                    aria-pressed={postEnabled}
                    onClick={() => onSetPostEnabled(!postEnabled)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      postEnabled
                        ? "border-[#7EF0B1] bg-[#133020] text-[#7EF0B1]"
                        : "border-[#FF9B42] bg-[#2D1C10] text-[#FFBE78]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">
                      {postEnabled ? "Post FX: On" : "No-Post Base"}
                    </div>
                    <div className="mt-0.5 text-[9px] leading-tight opacity-85">
                      {postEnabled ? "AgX + Bloom/DoF" : "Raw baseline"}
                    </div>
                  </button>
                )}
                {onSetDofEnabled && (
                  <button
                    type="button"
                    data-testid="toggle-dof-enabled"
                    aria-pressed={dofEnabled}
                    disabled={!postEnabled}
                    onClick={() => onSetDofEnabled(!dofEnabled)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-colors disabled:opacity-40 cursor-pointer ${
                      dofEnabled && postEnabled
                        ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                        : "border-[#2D2923] bg-[#1A1714] text-[#9E9587]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">Tilt-Shift DoF</div>
                    <div className="mt-0.5 text-[9px] leading-tight opacity-85">
                      {dofEnabled ? "Miniature blur" : "Full sharpness"}
                    </div>
                  </button>
                )}
              </div>

              {/* Selective Bloom & DoF Strength Sliders */}
              <div className="space-y-1.5 rounded-lg border border-[#2A2620] bg-[#110F0D] p-2">
                {onSetBloomIntensity && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">Selective Bloom</span>
                      <span className="tabular-nums text-[#FFE099]">{Math.round(bloomIntensity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-bloom-intensity"
                      min={0}
                      max={1}
                      step={0.05}
                      value={bloomIntensity}
                      disabled={!postEnabled}
                      onChange={(e) => onSetBloomIntensity(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#D9A75C] disabled:opacity-40"
                    />
                  </label>
                )}
                {onSetDofStrength && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">DoF Strength</span>
                      <span className="tabular-nums text-[#62F7FF]">{Math.round(dofStrength * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-dof-strength"
                      min={0}
                      max={1}
                      step={0.05}
                      value={dofStrength}
                      disabled={!postEnabled || !dofEnabled}
                      onChange={(e) => onSetDofStrength(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#62F7FF] disabled:opacity-40"
                    />
                  </label>
                )}
              </div>

              {/* Tone Mapper & Live Cinema Post Telemetry */}
              <div
                data-testid="cinema-post-telemetry"
                className="flex items-center justify-between rounded-lg border border-[#2D2923] bg-[#110F0D] px-2.5 py-1.5 text-[10px] tabular-nums"
              >
                <span className="text-[#9E9587]">
                  Tone Mapper:{" "}
                  <strong className="text-[#FFE099]">
                    {cinemaPostTelemetry?.toneMapper ?? "AgX"}
                  </strong>
                </span>
                <span className="text-[#7EF0B1]">
                  {cinemaPostTelemetry ? `Exp ${cinemaPostTelemetry.exposure.toFixed(2)}` : "Calibrated"}
                </span>
              </div>

              {/* Plain-English Learn Pillar 5 Mini-Cards */}
              <div className="space-y-2" data-testid="pillar5-learn-cards">
                {LEARN_PILLAR_5_CARDS.map((card) => (
                  <article
                    key={card.id}
                    data-testid={`learn-card-${card.id}`}
                    className="rounded-lg border border-[#2A2620] bg-[#191613]/90 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-bold text-[#F4EFE6]">{card.title}</h3>
                      <span className="shrink-0 rounded bg-[#26211B] px-1.5 py-0.5 text-[9px] font-semibold text-[#62F7FF]">
                        {card.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#C8BFB2]">{card.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* DU Cardboard Fit (S-48) */}
        <section data-testid="du-maquette-section" className="space-y-2 border-t border-[#2C2822] pt-2.5">
          <button
            type="button"
            data-testid="btn-toggle-du-section"
            aria-expanded={duSectionOpen}
            onClick={() => setDuSectionOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left cursor-pointer"
          >
            <span className="text-[10px] font-bold tracking-wider text-[#F6D38E] uppercase">
              DU Cardboard Fit (S-48)
            </span>
            <span className="text-[10px] text-[#9E9587]">{duSectionOpen ? "▾" : "▸"}</span>
          </button>

          {duSectionOpen && (
            <div className="space-y-2.5">
              <div className="grid grid-cols-2 gap-1.5">
                {onSetDuFitDebugVisible && (
                  <button
                    type="button"
                    data-testid="toggle-du-fit-debug"
                    aria-pressed={duFitDebugVisible}
                    onClick={() => onSetDuFitDebugVisible(!duFitDebugVisible)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      duFitDebugVisible
                        ? "border-[#62F7FF] bg-[#102630] text-[#62F7FF]"
                        : "border-[#2D2923] bg-[#1A1714] text-[#E6DDD0] hover:border-[#62F7FF]/50"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">DU Fit &amp; Grid</div>
                    <div className="mt-0.5 text-[9px] leading-tight opacity-85">
                      {duFitDebugVisible ? "100 DU ruler on" : "Clearance ruler"}
                    </div>
                  </button>
                )}
                {onSetDuMaquetteVisible && (
                  <button
                    type="button"
                    data-testid="toggle-du-maquette"
                    aria-pressed={duMaquetteVisible}
                    onClick={() => onSetDuMaquetteVisible(!duMaquetteVisible)}
                    className={`rounded-lg border px-2 py-1.5 text-left transition-colors cursor-pointer ${
                      duMaquetteVisible
                        ? "border-[#D9A75C] bg-[#2B2216] text-[#FFE099]"
                        : "border-[#2D2923] bg-[#1A1714] text-[#9E9587]"
                    }`}
                  >
                    <div className="text-[11px] font-semibold leading-tight">Cardboard Set</div>
                    <div className="mt-0.5 text-[9px] leading-tight opacity-85">
                      {duMaquetteVisible ? "LOC + ACT shown" : "Maquette hidden"}
                    </div>
                  </button>
                )}
              </div>

              {onTriggerPopUpFold && (
                <button
                  type="button"
                  data-testid="drawer-popup-fold"
                  onClick={onTriggerPopUpFold}
                  className="w-full rounded-lg border border-[#D9A75C]/60 bg-[#241D14] px-2.5 py-1.5 text-left text-[11px] font-semibold text-[#FFE099] hover:border-[#FFE099] cursor-pointer"
                >
                  Pop-Up Fold · Hinged Cardstock Unfold
                </button>
              )}

              <div
                data-testid="du-maquette-telemetry"
                className="rounded-lg border border-[#2D2923] bg-[#110F0D] p-2 text-[10px] tabular-nums"
              >
                <div className="flex items-center justify-between text-[#FFE099]">
                  <span className="font-semibold">
                    {duMaquetteTelemetry ? `${duMaquetteTelemetry.zoneCount} Zones · ${duMaquetteTelemetry.actionSpaceCount} Action` : "11 Zones · 4 Action"}
                  </span>
                  <span className="text-[#7EF0B1]">
                    {duMaquetteTelemetry ? `${duMaquetteTelemetry.movableWagonCount} Wagons` : "—"}
                  </span>
                </div>
                <div className="mt-0.5 text-[9px] text-[#9E9587]">
                  Ruler: 100 DU = {duMaquetteTelemetry ? `${Math.round(duMaquetteTelemetry.metersPer100Du * 1000)} mm` : "254 mm"} · 70/100/200 DU bars
                </div>
              </div>

              <div className="space-y-2" data-testid="du-maquette-learn-cards">
                {LEARN_DU_MAQUETTE_CARDS.map((card) => (
                  <article
                    key={card.id}
                    data-testid={`learn-card-${card.id}`}
                    className="rounded-lg border border-[#2A2620] bg-[#191613]/90 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-bold text-[#F4EFE6]">{card.title}</h3>
                      <span className="shrink-0 rounded bg-[#26211B] px-1.5 py-0.5 text-[9px] font-semibold text-[#F6D38E]">
                        {card.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#C8BFB2]">{card.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>

        {/* Film Masks: Green & Pink (S-49) */}
        <section data-testid="film-mask-section" className="space-y-2 border-t border-[#2C2822] pt-2.5">
          <button
            type="button"
            data-testid="btn-toggle-film-mask-section"
            aria-expanded={filmMaskOpen}
            onClick={() => setFilmMaskOpen((v) => !v)}
            className="flex w-full items-center justify-between text-left cursor-pointer"
          >
            <span className="text-[10px] font-bold tracking-wider text-[#F472B6] uppercase">
              Film Masks: Green &amp; Pink (S-49)
            </span>
            <span className="text-[10px] text-[#9E9587]">{filmMaskOpen ? "▾" : "▸"}</span>
          </button>

          {filmMaskOpen && (
            <div className="space-y-2.5">
              {onSetFilmMaskChromaMode && (
                <div className="flex items-center justify-between gap-1.5">
                  <div className="grid flex-1 grid-cols-2 gap-1">
                    <button
                      type="button"
                      data-testid="film-mask-chroma-green"
                      aria-pressed={filmMaskChromaMode === "green"}
                      onClick={() => onSetFilmMaskChromaMode("green")}
                      className={`rounded-md border px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                        filmMaskChromaMode === "green"
                          ? "border-[#00FF00] bg-[#0D2B14] text-[#7EF0B1]"
                          : "border-[#2D2923] bg-[#1A1714] text-[#9E9587] hover:border-[#00FF00]/40"
                      }`}
                    >
                      #00FF00 Mode G
                    </button>
                    <button
                      type="button"
                      data-testid="film-mask-chroma-blue"
                      aria-pressed={filmMaskChromaMode === "blue"}
                      onClick={() => onSetFilmMaskChromaMode("blue")}
                      className={`rounded-md border px-2 py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                        filmMaskChromaMode === "blue"
                          ? "border-[#62A8FF] bg-[#0E2038] text-[#93C5FD]"
                          : "border-[#2D2923] bg-[#1A1714] text-[#9E9587] hover:border-[#62A8FF]/40"
                      }`}
                    >
                      #0000FF Mode B
                    </button>
                  </div>
                  <span
                    data-testid="film-mask-socket-count-badge"
                    className="shrink-0 rounded border border-[#F472B6]/40 bg-[#2D1422] px-1.5 py-1 text-[9px] font-bold text-[#FBCFE8] tabular-nums"
                  >
                    {filmMaskTelemetry?.socketCount ?? 6} sockets
                  </span>
                </div>
              )}

              {onSetFilmMaskDebugMode && (
                <div className="grid grid-cols-2 gap-1.5">
                  {FILM_MASK_OPTIONS.map((opt) => {
                    const active = filmMaskDebugMode === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        data-testid={`film-mask-${opt.id}`}
                        aria-pressed={active}
                        onClick={() => onSetFilmMaskDebugMode(opt.id)}
                        className={`rounded-lg border px-2 py-1.5 text-left text-[10px] font-semibold leading-tight transition-colors cursor-pointer ${
                          active
                            ? "border-[#F472B6] bg-[#2D1422] text-[#FBCFE8]"
                            : "border-[#2D2923] bg-[#1A1714] text-[#D8CFC2] hover:border-[#F472B6]/50"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              )}

              <div className="space-y-1.5 rounded-lg border border-[#2A2620] bg-[#110F0D] p-2">
                {onSetFilmMaskSocketGlow && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">Socket Glow</span>
                      <span className="tabular-nums text-[#F472B6]">{filmMaskSocketGlow.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-socket-glow"
                      min={0}
                      max={2}
                      step={0.05}
                      value={filmMaskSocketGlow}
                      onChange={(e) => onSetFilmMaskSocketGlow(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#F472B6]"
                    />
                  </label>
                )}
                {onSetFilmMaskChromaDespill && (
                  <label className="block">
                    <div className="flex items-center justify-between text-[10px]">
                      <span className="text-[#D8CFC2]">Chroma Despill</span>
                      <span className="tabular-nums text-[#7EF0B1]">{Math.round(filmMaskChromaDespill * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      data-testid="slider-chroma-despill"
                      min={0}
                      max={1}
                      step={0.05}
                      value={filmMaskChromaDespill}
                      onChange={(e) => onSetFilmMaskChromaDespill(parseFloat(e.target.value))}
                      className="mt-0.5 h-1.5 w-full cursor-pointer accent-[#7EF0B1]"
                    />
                  </label>
                )}
              </div>

              <div
                data-testid="film-mask-telemetry"
                className="rounded-lg border border-[#2D2923] bg-[#110F0D] p-2 text-[10px] tabular-nums"
              >
                <div className="flex items-center justify-between text-[#FBCFE8]">
                  <span className="font-semibold">
                    {filmMaskTelemetry ? `${filmMaskTelemetry.socketCount} Sockets · ${filmMaskTelemetry.chromaMode.toUpperCase()}` : "4 Sockets · GREEN"}
                  </span>
                  <span className="text-[#7EF0B1]">
                    RMS {filmMaskTelemetry ? filmMaskTelemetry.audioRms.toFixed(2) : "0.25"}
                  </span>
                </div>
                <div className="mt-0.5 text-[9px] text-[#9E9587]">
                  View: {filmMaskTelemetry?.debugMode ?? filmMaskDebugMode}
                </div>
              </div>

              <div className="space-y-2" data-testid="film-mask-learn-cards">
                {LEARN_FILM_MASK_CARDS.map((card) => (
                  <article
                    key={card.id}
                    data-testid={`learn-card-${card.id}`}
                    className="rounded-lg border border-[#2A2620] bg-[#191613]/90 p-2.5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-[11px] font-bold text-[#F4EFE6]">{card.title}</h3>
                      <span className="shrink-0 rounded bg-[#26211B] px-1.5 py-0.5 text-[9px] font-semibold text-[#F472B6]">
                        {card.badge}
                      </span>
                    </div>
                    <p className="mt-1 text-[11px] leading-relaxed text-[#C8BFB2]">{card.summary}</p>
                  </article>
                ))}
              </div>
            </div>
          )}
        </section>
      </div>
    </aside>
  );
}
