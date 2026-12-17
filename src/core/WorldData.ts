/**
 * Generic World Data Contract — strict Engine vs. Creative Data split (`moppet-choir-e9b.37`, `e9b.43`).
 * Zero character IDs, room IDs, coordinates, or colors are hardcoded in TypeScript.
 */
export type PerformerRenderMode = "papercraft" | "glb";
export type LightingPresetId = "arena_2900k" | "standby_5600k" | "blackout_0" | "lobby_2800k";
export type Vec3Tuple = readonly [number, number, number];

export interface WorldFresnelSpec {
  readonly position: Vec3Tuple;
  readonly target: Vec3Tuple;
  readonly angle?: number;
  readonly penumbra?: number;
  readonly distance?: number;
  readonly decay?: number;
}

export interface WorldPracticalSpec {
  readonly id: string;
  readonly position: Vec3Tuple;
  readonly color: string;
  readonly intensity: number;
  readonly distance: number;
  readonly decay?: number;
}

export interface WorldLightingPresetOverride {
  readonly background?: string;
  readonly exposure?: number;
  readonly environmentIntensity?: number;
  readonly fresnelColor?: string;
  readonly fresnelIntensity?: number;
  readonly fillColor?: string;
  readonly fillIntensity?: number;
  readonly hemiSkyColor?: string;
  readonly hemiGroundColor?: string;
  readonly hemiIntensity?: number;
  readonly practicalScale?: number;
  readonly bloomStrength?: number;
  readonly bloomThreshold?: number;
  readonly bloomRadius?: number;
  readonly fresnelLensEmissive?: number;
  readonly socketEmissiveScale?: number;
  readonly paperShadowLeak?: string;
  readonly paperWrap?: number;
  readonly aoTint?: string;
  readonly aoIntensity?: number;
}

export interface WorldLightingConfig {
  /** Background circle of confusion in pixels at 720p. Omit for a deep-focus set. */
  readonly backgroundBlur?: number;
  readonly defaultPreset?: LightingPresetId;
  readonly background: string;
  readonly exposure: number;
  readonly environmentIntensity: number;
  readonly key: {
    readonly color: string;
    readonly intensity: number;
    readonly position: Vec3Tuple;
    readonly shadowMapSize: number;
    readonly shadowExtent: number;
    readonly shadowBias: number;
    readonly shadowNormalBias: number;
  };
  readonly fill: {
    readonly color: string;
    readonly intensity: number;
    readonly position: Vec3Tuple;
  };
  readonly hemisphere: {
    readonly skyColor: string;
    readonly groundColor: string;
    readonly intensity: number;
  };
  readonly fresnels?: readonly WorldFresnelSpec[];
  readonly practicals?: readonly WorldPracticalSpec[];
  readonly bloom?: {
    readonly strength: number;
    readonly radius: number;
    readonly threshold: number;
  };
  readonly presets?: Readonly<Partial<Record<LightingPresetId, WorldLightingPresetOverride>>>;
  readonly paperShadowLeak: string;
  readonly paperWrap: number;
}

export interface WorldCameraSpec {
  readonly id: string;
  readonly label: string;
  readonly roomId?: string;
  readonly fov: number;
  readonly position: Vec3Tuple;
  readonly target: Vec3Tuple;
  readonly anchorName?: string;
}

export interface WorldRoomTransform {
  readonly origin: Vec3Tuple;
  readonly rotationY: number;
}

export interface WorldMaterialPbrSpec {
  /** Project tiles in metres on merged architectural surfaces, leaving atlas UVs alone. */
  readonly worldUv?: boolean;
  readonly castsShadow?: boolean;
  readonly albedo?: string;
  readonly normal?: string;
  readonly roughness?: string;
  readonly repeat?: readonly [number, number];
  readonly tint?: string;
  readonly roughnessFactor?: number;
  readonly metalnessFactor?: number;
  readonly normalScale?: number;
  readonly envMapIntensity?: number;
}

export interface WorldRoomSpec {
  readonly archiveFittings?: string;
  readonly dialogueShot?: {
    readonly center: Vec3Tuple;
    readonly camera: Vec3Tuple;
    readonly spacing: number;
    readonly fov: number;
  };
  readonly id: string;
  readonly label: string;
  readonly zoneCode: string;
  readonly glb: string;
  readonly neighbors?: readonly string[];
  readonly center: Vec3Tuple;
  readonly spawn?: Vec3Tuple;
  readonly walkBounds: {
    readonly minX: number;
    readonly maxX: number;
    readonly minZ: number;
    readonly maxZ: number;
  };
  readonly defaultCameraId?: string;
  readonly followOffset?: Vec3Tuple;
  readonly followFov?: number;
  readonly followLookHeight?: number;
  readonly keyLight?: WorldFresnelSpec;
  readonly heroYaw?: number;
  readonly wideCamera?: {
    readonly fov: number;
    readonly position: Vec3Tuple;
    readonly target: Vec3Tuple;
  };
}

export interface WorldPropSpec {
  readonly id: string;
  readonly label: string;
  readonly roomId: string;
  readonly glb: string;
  readonly anchorName?: string;
  readonly position: Vec3Tuple;
  readonly yaw: number;
  readonly scale: number;
}

export interface WorldCastRotoscopeSpec {
  readonly walk?: readonly string[];
  readonly sing?: readonly string[];
}

export interface WorldCastSpec {
  readonly model?: keyof typeof import("../stage/cast/studioModels.ts").studioModels;
  readonly authoredRig?: boolean;
  readonly mouthNode?: string;
  readonly id: string;
  readonly displayName: string;
  readonly role: string;
  readonly color: string;
  readonly heightDu: number;
  readonly defaultMode: PerformerRenderMode;
  readonly cutoutUrl: string;
  readonly cutoutBackUrl?: string;
  readonly rotoscope?: WorldCastRotoscopeSpec;
  readonly glbUrl?: string;
  readonly roomId: string;
  readonly anchorName?: string;
  readonly position: Vec3Tuple;
  readonly yaw: number;
  readonly onStageDefault: boolean;
}

export interface WorldManifest {
  readonly version: number;
  readonly id: string;
  readonly title: string;
  readonly defaultRoomId: string;
  readonly defaultHeroId: string;
  readonly heroSpawn?: Vec3Tuple;
  readonly navmeshUrl?: string;
  readonly socketsUrl?: string;
  readonly stationAnchorsUrl?: string;
  readonly maxStreamedNeighbors?: number;
  readonly excludeSongWorldIds?: readonly string[];
  readonly includeSongWorldIds?: readonly string[];
  readonly followCamera?: {
    readonly fitHero?: boolean;
    readonly fov: number;
    readonly offset: Vec3Tuple;
    readonly lookHeight: number;
  };
  readonly scale: {
    readonly defaultMode: string;
    readonly metersPer100Du: Readonly<Record<string, number>>;
  };
  readonly lighting: WorldLightingConfig;
  readonly roomTransform?: WorldRoomTransform;
  readonly hideNodePrefixes?: readonly string[];
  readonly materialMaps?: Readonly<Record<string, WorldMaterialPbrSpec>>;
  readonly rooms: readonly WorldRoomSpec[];
  readonly cameras: readonly WorldCameraSpec[];
  readonly props: readonly WorldPropSpec[];
  readonly cast: readonly WorldCastSpec[];
}

export interface LayoutExportSnapshot {
  readonly worldId: string;
  readonly roomId: string;
  readonly heroId: string;
  readonly scaleMode: string;
  readonly exportedAt: string;
  readonly cast: readonly {
    readonly id: string;
    readonly role: "hero" | "spawned";
    readonly mode: PerformerRenderMode;
    readonly visible: boolean;
    readonly position: [number, number, number];
    readonly yaw: number;
  }[];
  readonly camera: {
    readonly fov: number;
    readonly position: [number, number, number];
    readonly target: [number, number, number];
  };
}

export async function loadWorldManifest(url: string): Promise<WorldManifest> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to load world manifest ${url} (${res.status})`);
  }
  return (await res.json()) as WorldManifest;
}
