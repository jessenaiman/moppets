import * as THREE from "three";

export interface StageTextureRegistry {
  readonly loadColor: (url: string, onLoad?: (tex: THREE.Texture) => void, repeat?: readonly [number, number]) => THREE.Texture;
  readonly loadData: (url: string, repeat?: readonly [number, number]) => THREE.Texture;
  readonly loadSpriteSheet: (url: string) => THREE.Texture;
  readonly track: <T extends { dispose: () => void }>(item: T) => T;
  readonly disposeAll: () => void;
}

export function createStageRegistry(loader: THREE.TextureLoader, maxAnisotropy: number): StageTextureRegistry {
  const disposables: { dispose: () => void }[] = [];
  let disposed = false;
  const aniso = Math.min(4, Math.max(1, maxAnisotropy));

  function configureRepeat(tex: THREE.Texture, repeat?: readonly [number, number]): void {
    if (!repeat) return;
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }

  return {
    loadColor(url, onLoad, repeat) {
      const tex = loader.load(url, (loaded) => {
        if (!disposed && onLoad) onLoad(loaded);
      });
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = aniso;
      configureRepeat(tex, repeat);
      disposables.push(tex);
      return tex;
    },
    loadData(url, repeat) {
      const tex = loader.load(url);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.anisotropy = aniso;
      configureRepeat(tex, repeat);
      disposables.push(tex);
      return tex;
    },
    loadSpriteSheet(url) {
      const tex = loader.load(url);
      tex.colorSpace = THREE.SRGBColorSpace;
      // Disable mipmaps on sprite atlases so neighboring cells never bleed across UV borders.
      tex.generateMipmaps = false;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.wrapS = THREE.ClampToEdgeWrapping;
      tex.wrapT = THREE.ClampToEdgeWrapping;
      disposables.push(tex);
      return tex;
    },
    track<T extends { dispose: () => void }>(item: T): T {
      disposables.push(item);
      return item;
    },
    disposeAll() {
      disposed = true;
      for (const item of disposables) item.dispose();
      disposables.length = 0;
    },
  };
}

export function makePlaceholderCardTex(label: string, accent: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 384;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, 256, 384);
  ctx.fillStyle = "#efe5d1";
  ctx.fillRect(20, 18, 216, 348);
  ctx.strokeStyle = "#332519";
  ctx.lineWidth = 8;
  ctx.strokeRect(20, 18, 216, 348);
  ctx.fillStyle = accent;
  ctx.fillRect(36, 34, 184, 18);
  ctx.fillStyle = "#2b2117";
  ctx.font = "bold 28px Georgia, serif";
  ctx.textAlign = "center";
  ctx.fillText(label.toUpperCase(), 128, 200);
  ctx.fillStyle = "#6c5844";
  ctx.font = "600 13px monospace";
  ctx.fillText("STUDIO 404 STAND-IN", 128, 232);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** White alpha-mask contact shadow so each backdrop tints it to its world shadow hue. */
export function makeContactShadowTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.88)");
  grad.addColorStop(0.45, "rgba(255, 255, 255, 0.5)");
  grad.addColorStop(0.78, "rgba(255, 255, 255, 0.14)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 128, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function makeFloorSpotlightTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(128, 128, 4, 128, 128, 122);
  grad.addColorStop(0, "rgba(255, 255, 255, 0.82)");
  grad.addColorStop(0.42, "rgba(255, 255, 255, 0.36)");
  grad.addColorStop(0.72, "rgba(255, 255, 255, 0.2)");
  grad.addColorStop(0.78, "rgba(255, 255, 255, 0.42)");
  grad.addColorStop(0.86, "rgba(255, 255, 255, 0.08)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft feathered top-to-bottom beam (alpha 0 at top so cones never show hard circular caps). */
export function makeLightBeamTex(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, "rgba(255, 255, 255, 0)");
  grad.addColorStop(0.24, "rgba(255, 255, 255, 0.36)");
  grad.addColorStop(0.55, "rgba(255, 255, 255, 0.2)");
  grad.addColorStop(0.86, "rgba(255, 255, 255, 0.06)");
  grad.addColorStop(1, "rgba(255, 255, 255, 0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 256);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
