/**
 * Pure leaf manifest interfaces shared by `castManifest.ts` and `farmCastManifest.ts`.
 */

export interface AtlasClipSpec {
  readonly url: string;
  readonly cols: number;
  readonly rows: number;
  readonly frames: number;
  readonly fps: number;
  readonly loop: boolean;
  readonly anchorY: number;
  readonly startFrame?: number;
  readonly frameCount?: number;
  readonly cellWidth?: number;
  readonly cellHeight?: number;
}

export interface HoseDeformSpec {
  readonly bendEndU: number;
  readonly axis: "x-right" | "x-left" | "y-down";
  readonly restBendPx: number;
}

export interface MultiplaneCrtFaceSpec {
  readonly nodeId: number;
  readonly screenCenter: readonly [number, number];
  readonly screenSize: readonly [number, number];
  readonly skewYDeg: number;
  readonly leftEye: readonly [number, number, number];
  readonly rightEye: readonly [number, number, number];
  readonly mouth: readonly [number, number];
}

export interface MultiplaneNodeSpec {
  readonly id: number;
  readonly name: string;
  readonly role: string;
  readonly parent: number | null;
  readonly sourceType: "Null" | "Footage";
  readonly publicSrc: string | null;
  readonly width: number;
  readonly height: number;
  readonly anchor: readonly [number, number, number];
  readonly position: readonly [number, number, number];
  readonly scale: readonly [number, number, number];
  readonly rotationDeg: number;
  readonly defaultOpacity: number;
  readonly zPx: number;
  readonly distalOffset?: readonly [number, number];
  readonly hoseDeform?: HoseDeformSpec;
}

export interface MultiplaneRigSpec {
  readonly id: string;
  readonly displayName: string;
  readonly compWidth: number;
  readonly compHeight: number;
  readonly centerX: number;
  readonly floorY: number;
  readonly hasProceduralPhosphorCrt: boolean;
  readonly hasPurplePolarizerGagProp: boolean;
  readonly crtFace?: MultiplaneCrtFaceSpec;
  readonly extraParts: Readonly<Record<string, { readonly url: string; readonly width: number; readonly height: number }>>;
  readonly nodes: readonly MultiplaneNodeSpec[];
}

export interface BibleAuditRecord {
  readonly status: "verified-bible" | "legacy-unverified" | "mismatch";
  readonly bibleFile: string;
  readonly bibleHeroSrc: string;
  readonly bibleHeroUrl: string;
  readonly stageModelSource: string;
  readonly animationTier: "multiplane-2.5d" | "effectcraft-webm-atlas" | "bible-webm-atlas" | "legacy-rehearsal-stale" | "static-cutout";
  readonly notes: string;
}

export interface IkPointSpec {
  readonly id: string;
  readonly label: string;
  readonly role:
    | "root-foot"
    | "pelvis"
    | "spine"
    | "neck"
    | "head-jaw"
    | "shoulder-l"
    | "hand-l"
    | "shoulder-r"
    | "hand-r"
    | "prop";
  readonly x: number;
  readonly y: number;
  readonly parent?: string;
}

export interface VocalSyncSpec {
  readonly mode: "multiplane-jaw-sine" | "open-closed-viseme" | "sing-vs-idle-loop" | "static-no-mouth";
  readonly hasDedicatedMouthOpen: boolean;
  readonly mouthPivot: readonly [number, number];
  readonly note: string;
}

export interface BibleDefect {
  readonly code: string;
  readonly severity: "error" | "warn";
  readonly category: "model-mismatch" | "missing-animation" | "vocal-sync" | "ik-pivot" | "edge-clipping" | "alpha-halo";
  readonly message: string;
}

export interface AniCraftFaceSheetSpec {
  readonly url: string;
  readonly cols: number;
  readonly rows: number;
  readonly width: number;
  readonly height: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
  readonly offsetZ?: number;
  readonly mouthOnly?: boolean;
}

export interface AniCraft2DFaceOverlaySpec {
  readonly url: string;
  readonly cols: number;
  readonly rows: number;
  readonly pivotX: number;
  readonly pivotY: number;
  readonly widthFrac: number;
  readonly heightFrac: number;
  readonly mouthOnly?: boolean;
}

export interface CharacterRigArtifacts {
  readonly rigJson: string;
  readonly meshJson: string;
  readonly lottieJson: string;
  readonly blenderJson: string;
}

export interface Moppet3DModelSpec {
  readonly url: string;
  readonly scale?: number;
  readonly yOffset?: number;
  readonly yawOffsetDeg?: number;
  readonly jawBoneName?: string;
  readonly jawMaxDeg?: number;
  readonly faceOverlay?: "tabby-led-mouth" | "anicraft-face-sheet" | "screen-material-slot";
  readonly screenStyle?: "neon-rings" | "crt-phosphor";
  readonly faceSheet?: AniCraftFaceSheetSpec;
  readonly clipRemap?: Readonly<Record<string, string>>;
}

export interface CastCharacterManifest {
  readonly id: string;
  readonly bibleDir: string;
  readonly displayName: string;
  readonly role: string;
  readonly color: string;
  readonly accentB: string;
  readonly heightDu: number;
  readonly scaleFactor: number;
  readonly portraitUrl: string;
  readonly renderMode: "multiplane" | "atlas";
  readonly model3d?: Moppet3DModelSpec;
  readonly anicraftFaceOverlay?: AniCraft2DFaceOverlaySpec;
  readonly multiplane?: MultiplaneRigSpec;
  readonly clips: Readonly<Record<string, AtlasClipSpec>>;
  readonly directedTakes: Readonly<Record<string, string>>;
  readonly bibleAudit?: BibleAuditRecord;
  readonly rigArtifacts?: CharacterRigArtifacts;
  readonly ikPoints: readonly IkPointSpec[];
  readonly vocalSyncSpec: VocalSyncSpec;
  readonly defects: readonly BibleDefect[];
}
