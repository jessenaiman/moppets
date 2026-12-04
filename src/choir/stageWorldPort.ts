/**
 * Pure domain port for stage world identifiers & metadata (`S-8`),
 * keeping `src/choir/` free of imports from `src/stage/`.
 */

export type StageWorldId =
  | "theater"
  | "caravan"
  | "storybook"
  | "cosmic"
  | "playroom"
  | "canopy"
  | "makers-bridge"
  | "winter-farm"
  | "farm-world-map"
  | "s404-habitat-map"
  | "farmhouse-porch"
  | "frosty-fields"
  | "oak-cow-pasture"
  | "hilltop-bell-pavilion"
  | "baking-cottage"
  | "school-playground"
  | "duck-pond-bridge"
  | "pig-pen-yard"
  | "horse-stable-corral"
  | "s404-control-booth"
  | "s404-crt-riser"
  | "s404-workbench"
  | "s404-auditorium"
  | "s404-club";

export interface StageWorldMeta {
  readonly id: StageWorldId;
  readonly label: string;
}
