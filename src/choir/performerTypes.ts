/**
 * Leaf performer types shared across `castManifest.ts` and `performer.ts`.
 */

export interface PerformerAvatarCel {
  readonly atlasUrl: string;
  readonly cols: number;
  readonly rows: number;
  readonly frame: number;
  readonly action: string;
  readonly source: "fmv-manifest" | "pin-atlas" | "sprite-pair";
  readonly anchorY?: number;
}

export interface PerformerIdentity {
  readonly id: string;
  readonly artKey: string;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  readonly accentB: string;
  readonly scaleFactor?: number;
}

export interface PerformerPoseInput {
  readonly singing: boolean;
  readonly level: number;
  readonly open: number;
  readonly viseme: number;
}
