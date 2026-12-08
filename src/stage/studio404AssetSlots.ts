/**
 * Non-locking swappable asset slot registry for Studio 404.
 *
 * Keeps all legacy files untouched on disk while exposing hot-swappable
 * Flow textures, zero-halo cutouts, and instrument replacements that update
 * live across 3D textures and UI views without locking any slot.
 */

export type AssetSlotId =
  | "craftSurface:corrugated-kraft"
  | "cast:fuzz-portrait"
  | "instrument:s404-overdrive-guitar"
  | "instrument:s404-upright-synth-bass";

export interface AssetSlotVariant {
  readonly id: string;
  readonly label: string;
  readonly url: string;
  readonly hint: string;
  readonly aspect?: number;
}

export interface AssetSlotSpec {
  readonly id: AssetSlotId;
  readonly label: string;
  readonly section: "materials" | "cast" | "instruments";
  readonly defaultVariantId: string;
  readonly variants: readonly AssetSlotVariant[];
}

export const STUDIO404_ASSET_SLOTS: Readonly<Record<AssetSlotId, AssetSlotSpec>> = {
  "craftSurface:corrugated-kraft": {
    id: "craftSurface:corrugated-kraft",
    label: "Kraft Cardboard",
    section: "materials",
    defaultVariantId: "flow-vertical",
    variants: [
      {
        id: "flow-vertical",
        label: "Vertical Flutes",
        url: "/worlds/shared-materials/corrugated-kraft-flutes.webp",
        hint: "Seamless vertical flutes matte Kraft sheet",
      },
      {
        id: "flow-horizontal",
        label: "Horizontal Flutes",
        url: "/worlds/shared-materials/corrugated-kraft-cross.webp",
        hint: "Seamless cross-flute Kraft backing sheet",
      },
      {
        id: "legacy",
        label: "Original",
        url: "/worlds/shared-materials/corrugated-kraft.webp",
        hint: "Legacy Kraft texture preserved on disk",
      },
    ],
  },
  "cast:fuzz-portrait": {
    id: "cast:fuzz-portrait",
    label: "Fuzz Portrait",
    section: "cast",
    defaultVariantId: "clean-hero",
    variants: [
      {
        id: "clean-hero",
        label: "Clean Hero",
        url: "/cast/fuzz/layers/hero_front.png",
        hint: "Zero-halo isolated cutout",
      },
      {
        id: "legacy",
        label: "Original",
        url: "/cast/fuzz/portrait.webp",
        hint: "Original sticker-border portrait",
      },
    ],
  },
  "instrument:s404-overdrive-guitar": {
    id: "instrument:s404-overdrive-guitar",
    label: "Fuzz Guitar",
    section: "instruments",
    defaultVariantId: "clean-stringless",
    variants: [
      {
        id: "clean-stringless",
        label: "Clean Stringless",
        url: "/cast/fuzz/layers/guitar_stringless.png",
        aspect: 536 / 1440,
        hint: "Clean isolated stringless overdrive body",
      },
      {
        id: "legacy",
        label: "Original",
        url: "/cast/instruments/s404-overdrive-guitar.webp",
        aspect: 229 / 512,
        hint: "Original instrument cutout preserved on disk",
      },
    ],
  },
  "instrument:s404-upright-synth-bass": {
    id: "instrument:s404-upright-synth-bass",
    label: "Gruff Washtub Bass",
    section: "instruments",
    defaultVariantId: "clean-washtub",
    variants: [
      {
        id: "clean-washtub",
        label: "Clean Washtub",
        url: "/cast/instruments/s404-washtub-bass-clean.png",
        aspect: 687 / 1885,
        hint: "Clean isolated galvanized washtub bass",
      },
      {
        id: "legacy",
        label: "Original",
        url: "/cast/instruments/s404-upright-synth-bass.webp",
        aspect: 186 / 512,
        hint: "Original compiled cutout preserved on disk",
      },
    ],
  },
};

export const ASSET_SLOT_ORDER: readonly AssetSlotId[] = [
  "craftSurface:corrugated-kraft",
  "instrument:s404-overdrive-guitar",
  "instrument:s404-upright-synth-bass",
  "cast:fuzz-portrait",
];

const STORAGE_KEY = "studio404.assetSlots";

type SlotListener = (slotId: AssetSlotId, variant: AssetSlotVariant) => void;
type StoreListener = () => void;

const slotListeners = new Map<AssetSlotId, Set<SlotListener>>();
const storeListeners = new Set<StoreListener>();

let stateVersion = 0;
let initialized = false;
const activeVariantIds = new Map<AssetSlotId, string>();
let snapshotCache: Readonly<Record<AssetSlotId, string>> | null = null;

function isValidVariant(slotId: AssetSlotId, variantId: string | null | undefined): variantId is string {
  if (!variantId) return false;
  return STUDIO404_ASSET_SLOTS[slotId].variants.some((v) => v.id === variantId);
}

function initDefaults(): void {
  if (initialized) return;
  initialized = true;
  for (const slotId of ASSET_SLOT_ORDER) {
    activeVariantIds.set(slotId, STUDIO404_ASSET_SLOTS[slotId].defaultVariantId);
  }
  if (typeof window === "undefined") return;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      for (const slotId of ASSET_SLOT_ORDER) {
        const candidate = parsed[slotId];
        if (typeof candidate === "string" && isValidVariant(slotId, candidate)) {
          activeVariantIds.set(slotId, candidate);
        }
      }
    }
    const params = new URLSearchParams(window.location.search);
    for (const entry of params.getAll("slot")) {
      // Supports "craftSurface:corrugated-kraft=legacy" cleanly without colliding with namespace colon.
      const eqIdx = entry.indexOf("=");
      if (eqIdx <= 0) continue;
      const slotKey = entry.slice(0, eqIdx) as AssetSlotId;
      const varId = entry.slice(eqIdx + 1);
      if (slotKey in STUDIO404_ASSET_SLOTS && isValidVariant(slotKey, varId)) {
        activeVariantIds.set(slotKey, varId);
      }
    }
  } catch {
    /* ignore storage or query parse errors and stay on defaults */
  }
}

function persistState(): void {
  if (typeof window === "undefined") return;
  try {
    const payload: Record<string, string> = {};
    for (const slotId of ASSET_SLOT_ORDER) {
      const val = activeVariantIds.get(slotId);
      if (val) payload[slotId] = val;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* ignore storage quota failures */
  }
}

function emitSlotChange(slotId: AssetSlotId, variant: AssetSlotVariant): void {
  stateVersion += 1;
  snapshotCache = null;
  const listeners = slotListeners.get(slotId);
  if (listeners) {
    for (const cb of listeners) cb(slotId, variant);
  }
  for (const cb of storeListeners) cb();
}

export function getSlotActiveVariant(slotId: AssetSlotId): AssetSlotVariant {
  initDefaults();
  const spec = STUDIO404_ASSET_SLOTS[slotId];
  const currentId = activeVariantIds.get(slotId) ?? spec.defaultVariantId;
  return spec.variants.find((v) => v.id === currentId) ?? spec.variants[0];
}

export function getSlotActiveUrl(slotId: AssetSlotId): string {
  return getSlotActiveVariant(slotId).url;
}

export function getSlotActiveAspect(slotId: AssetSlotId, fallbackAspect: number): number {
  return getSlotActiveVariant(slotId).aspect ?? fallbackAspect;
}

export function setSlotVariant(slotId: AssetSlotId, variantId: string): boolean {
  initDefaults();
  if (!isValidVariant(slotId, variantId)) return false;
  if (activeVariantIds.get(slotId) === variantId) return true;
  activeVariantIds.set(slotId, variantId);
  persistState();
  emitSlotChange(slotId, getSlotActiveVariant(slotId));
  return true;
}

export function resetAllAssetSlots(): void {
  initDefaults();
  let changed = false;
  for (const slotId of ASSET_SLOT_ORDER) {
    const def = STUDIO404_ASSET_SLOTS[slotId].defaultVariantId;
    if (activeVariantIds.get(slotId) !== def) {
      activeVariantIds.set(slotId, def);
      changed = true;
    }
  }
  if (!changed) return;
  persistState();
  for (const slotId of ASSET_SLOT_ORDER) {
    emitSlotChange(slotId, getSlotActiveVariant(slotId));
  }
}

export function subscribeAssetSlot(slotId: AssetSlotId, listener: SlotListener): () => void {
  initDefaults();
  let set = slotListeners.get(slotId);
  if (!set) {
    set = new Set<SlotListener>();
    slotListeners.set(slotId, set);
  }
  set.add(listener);
  return () => {
    set?.delete(listener);
  };
}

export function subscribeAllAssetSlots(listener: StoreListener): () => void {
  initDefaults();
  storeListeners.add(listener);
  return () => {
    storeListeners.delete(listener);
  };
}

export function getAssetSlotSnapshot(): Readonly<Record<AssetSlotId, string>> {
  initDefaults();
  if (!snapshotCache) {
    const out = {} as Record<AssetSlotId, string>;
    for (const slotId of ASSET_SLOT_ORDER) {
      out[slotId] = activeVariantIds.get(slotId) ?? STUDIO404_ASSET_SLOTS[slotId].defaultVariantId;
    }
    snapshotCache = out;
  }
  return snapshotCache;
}

export function getAssetSlotStateVersion(): number {
  return stateVersion;
}

export function resolveCastPortraitUrl(castId: string, manifestPortraitUrl: string): string {
  const key = castId.trim().toLowerCase();
  if (key === "fuzz" || key === "fuzz_d18") {
    return getSlotActiveUrl("cast:fuzz-portrait");
  }
  return manifestPortraitUrl;
}
