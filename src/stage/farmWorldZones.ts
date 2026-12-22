import type { StageBackgroundId } from "./stageBackgrounds.ts";

export interface FarmWorldZone {
  readonly id: string;
  readonly shortCode: string;
  readonly label: string;
  readonly backdropId: StageBackgroundId;
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly pinY: number;
  readonly camOffset: readonly [number, number, number];
  readonly shortDesc: string;
  readonly songIds: readonly string[];
}

export const FARM_MAP_OVERVIEW_POS: readonly [number, number, number] = [-26, 36, 50];
export const FARM_MAP_OVERVIEW_TARGET: readonly [number, number, number] = [2, 3, -3];

/** Canon 18-zone coordinates matching `public/worlds/farm/farm_world_map_v3.glb` (glTF Y-up). */
export const FARM_WORLD_ZONES: readonly FarmWorldZone[] = [
  { id: "FARM-01", shortCode: "01", label: "Farmhouse Porch", backdropId: "farmhouse-porch", x: -24.5, y: 3.6, z: -13.2, pinY: 7.4, camOffset: [-9, 7, 16],
    shortDesc: "Red-door clapboard farmhouse, porch lantern, firewood rack, and country mailbox.", songIds: ["scout-winter-skiffle"] },
  { id: "FARM-02", shortCode: "02", label: "Pine & Birch Grove", backdropId: "oak-pasture", x: -14.2, y: 6.0, z: -18.2, pinY: 11.4, camOffset: [-8, 8, 16],
    shortDesc: "Layered pine and white-bark birch stand shading the northwest ridge.", songIds: ["maisy-barn-hoedown"] },
  { id: "FARM-03", shortCode: "03", label: "Picnic & Art Table", backdropId: "oak-pasture", x: -11.0, y: 3.8, z: -10.5, pinY: 6.4, camOffset: [-7, 6, 13],
    shortDesc: "Mid-slope timber picnic clearing between the birch grove and the red barn.", songIds: ["cow-pasture-two-step"] },
  { id: "FARM-04", shortCode: "04", label: "Red Barn & Silo", backdropId: "winter-barn", x: -1.0, y: 5.5, z: -12.5, pinY: 13.6, camOffset: [-10, 8, 18],
    shortDesc: "Main timber-framed barn (7.80 m ridge) anchored beside the taller 9.50 m silo.", songIds: ["hayley-winter-fiddle", "toby-toasty-feathers-chrome", "cardboard-horse"] },
  { id: "FARM-04N", shortCode: "04N", label: "3-Tier Band Stage", backdropId: "winter-barn", x: -1.0, y: 4.2, z: -21.5, pinY: 7.2, camOffset: [0, 8, -17],
    shortDesc: "North acoustic amphitheatre deck tucked behind the main barn for ensemble shows.", songIds: ["broadcast-404-mayhem", "cardboard-horse"] },
  { id: "FARM-05", shortCode: "05", label: "Oak Cow Pasture", backdropId: "oak-pasture", x: 15.0, y: 5.5, z: -8.9, pinY: 10.0, camOffset: [8, 7, 16],
    shortDesc: "Rolling fenced meadow below the ridge windmill anchored by the broad shade oak.", songIds: ["maisy-barn-hoedown", "cow-pasture-two-step"] },
  { id: "FARM-06", shortCode: "06", label: "Hilltop Bell Pavilion", backdropId: "bell-pavilion", x: 27.5, y: 10.2, z: -19.1, pinY: 16.8, camOffset: [10, 7, 17],
    shortDesc: "High northeast lookout housing the bronze farm bell ringing over the valley.", songIds: ["macdonald-winter-bell"] },
  { id: "FARM-07", shortCode: "07", label: "Hayfield & Furrows", backdropId: "frosty-fields", x: 24.0, y: 3.8, z: -7.5, pinY: 6.8, camOffset: [8, 7, 15],
    shortDesc: "Contour-plowed furrows and golden hayfield stretching across the east slope.", songIds: ["woolly-winter-lullaby"] },
  { id: "FARM-08", shortCode: "08", label: "Baking Cottage", backdropId: "baking-cottage", x: 30.9, y: 4.2, z: -6.0, pinY: 8.6, camOffset: [10, 6, 14],
    shortDesc: "Warm hearthside cottage where biscuits, patchwork stories, and midnight rags gather.", songIds: ["patchwork-storybook-jubilee", "rafter-three-midnight-rag", "whiskers-winter-tango"] },
  { id: "FARM-09", shortCode: "09", label: "Farm School", backdropId: "farm-school", x: -18.0, y: 3.8, z: 2.5, pinY: 9.4, camOffset: [-11, 7.5, 20],
    shortDesc: "One-room red schoolhouse with cupola bell, flagpole, and Old MacDonald's chalkboard.", songIds: ["jenny-penny-recess-bell", "hopper-winter-ska"] },
  { id: "FARM-10", shortCode: "10", label: "Playground", backdropId: "farm-school", x: -5.2, y: 3.5, z: -3.4, pinY: 7.2, camOffset: [-6, 6, 13],
    shortDesc: "Swings, pitched cedar slide, and recess yard between the schoolhouse and barn road.", songIds: ["hopper-winter-ska", "jenny-penny-recess-bell"] },
  { id: "FARM-11", shortCode: "11", label: "Diamond & Court", backdropId: "farm-school", x: 0.0, y: 3.0, z: 5.4, pinY: 6.8, camOffset: [-6, 8, 15],
    shortDesc: "Packed clay infield and backboard court right at the heart of the valley crossroads.", songIds: ["jenny-penny-recess-bell"] },
  { id: "FARM-12", shortCode: "12", label: "Veggie Garden", backdropId: "baking-cottage", x: 10.9, y: 2.3, z: 5.8, pinY: 5.2, camOffset: [5, 7, 13],
    shortDesc: "Neatly timber-edged raised beds supplying the cottage kitchen down the lane.", songIds: ["patchwork-storybook-jubilee"] },
  { id: "FARM-13", shortCode: "13", label: "Chicken Coop", backdropId: "winter-barn", x: 25.0, y: 2.6, z: 6.3, pinY: 5.8, camOffset: [9, 6, 13],
    shortDesc: "Cedar coop and wire run along the warm east lane beside the hayfields.", songIds: ["toby-toasty-feathers-chrome"] },
  { id: "FARM-14", shortCode: "14", label: "Duck Pond & Bridge", backdropId: "duck-pond", x: -19.2, y: 0.8, z: 14.0, pinY: 4.4, camOffset: [-9, 7, 16],
    shortDesc: "Datum Y=0 duck pond with arched cedar footbridge, wooden dock, and cattails.", songIds: ["puddles-winter-pond", "puddles-minnow-barcarolle"] },
  { id: "FARM-15", shortCode: "15", label: "Pig Pen & Yard", backdropId: "pig-pen", x: 2.3, y: 1.2, z: 16.0, pinY: 4.8, camOffset: [2, 7.5, 17],
    shortDesc: "Round split-rail yard with red shelter, hay bales, water trough, and glossy mud wallow.", songIds: ["sam-winter-porch", "mr-pig-pocket-watch"] },
  { id: "FARM-16", shortCode: "16", label: "Horse Stable & Corral", backdropId: "horse-corral", x: 22.0, y: 2.8, z: 15.2, pinY: 7.4, camOffset: [10, 6, 16],
    shortDesc: "Timber barn stall and fenced exercise corral tucked in the southeast meadow.", songIds: ["rusty-winter-funk"] },
  { id: "AS-07", shortCode: "AS-07", label: "Ridge Windmill", backdropId: "bell-pavilion", x: 10.5, y: 9.5, z: -14.5, pinY: 14.8, camOffset: [6, 8, 17],
    shortDesc: "Stone-based cedar tower windmill spinning four cloth sails above the cow pasture.", songIds: ["macdonald-winter-bell"] },
];
