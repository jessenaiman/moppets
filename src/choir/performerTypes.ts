/**
 * Leaf performer types shared across `castManifest.ts` and `performer.ts`.
 */

export interface PerformerIdentity {
  readonly id: string;
  readonly artKey: string;
  readonly name: string;
  readonly role: string;
  readonly color: string;
  readonly accentB: string;
  readonly scaleFactor?: number;
}
