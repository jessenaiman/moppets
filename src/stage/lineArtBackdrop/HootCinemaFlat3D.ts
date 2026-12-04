import * as THREE from "three";
import { makeMatteCraftMaterial } from "../worlds/craftSurfaceTextures.ts";
import { PopupHinge } from "../papercraft/popupMechanisms.ts";
import {
  createHootCinemaBackdrop,
  HOOT_VIEW_H,
  HOOT_VIEW_W,
  type HootCinemaBackdropInstance,
} from "./HootCinemaBackdrop.ts";

/**
 * `/papercraft`-style corrugated-cardboard theatrical cinema backdrop flat for Stage 404
 * when "Hoot, Take 404" (`tally-audition`) is active.
 *
 * Fed live from `HootCinemaBackdrop` (`/line-art-animation`) onto a matte `CanvasTexture`
 * framed by a corrugated kraft proscenium backing (`#C89F70` / `#95603E`) on a base `PopupHinge`.
 */
export class HootCinemaFlat3D {
  readonly group = new THREE.Group();
  private readonly hingePivot = new THREE.Group();
  private readonly hinge: PopupHinge;

  private readonly frameGeo: THREE.BoxGeometry;
  private readonly frameMat: THREE.MeshStandardMaterial;
  private readonly screenGeo: THREE.PlaneGeometry;
  private readonly screenMat: THREE.MeshBasicMaterial;
  private readonly canvasTex: THREE.CanvasTexture | null = null;
  private readonly canvas: HTMLCanvasElement | null = null;
  private readonly ctx: CanvasRenderingContext2D | null = null;
  private readonly hiddenHost: HTMLDivElement | null = null;
  private readonly backdrop: HootCinemaBackdropInstance | null = null;
  private readonly serializer: XMLSerializer | null = null;
  private readonly img: HTMLImageElement | null = null;

  private lastBlitTime = -1;
  private blitPending = false;
  private simTime = 0;

  constructor(zPos = -2.92) {
    this.group.name = "studio404:hoot-cinema-backdrop-flat";
    this.group.position.set(0, 0, zPos);
    this.group.visible = false;

    this.hingePivot.name = "studio404:hoot-cinema-backdrop-hinge";
    this.group.add(this.hingePivot);

    const screenW = 5.92;
    const screenH = (screenW * 9) / 16; // 3.33m
    const frameW = screenW + 0.28;
    const frameH = screenH + 0.24;
    const frameDepth = 0.048;

    this.frameGeo = new THREE.BoxGeometry(frameW, frameH, frameDepth);
    this.frameGeo.translate(0, frameH * 0.5, -frameDepth * 0.5);
    this.frameMat = makeMatteCraftMaterial("natural-cork", {
      tintHex: "#c89f70",
    });
    const frameMesh = new THREE.Mesh(this.frameGeo, this.frameMat);
    frameMesh.castShadow = true;
    frameMesh.receiveShadow = true;
    this.hingePivot.add(frameMesh);

    if (typeof document !== "undefined") {
      const canvas = document.createElement("canvas");
      canvas.width = HOOT_VIEW_W;
      canvas.height = HOOT_VIEW_H;
      this.canvas = canvas;
      this.ctx = canvas.getContext("2d");
      if (this.ctx) {
        this.ctx.fillStyle = "#ebe2cf";
        this.ctx.fillRect(0, 0, HOOT_VIEW_W, HOOT_VIEW_H);
        this.ctx.strokeStyle = "#1c1c1c";
        this.ctx.lineWidth = 2;
        this.ctx.strokeRect(24, 14, HOOT_VIEW_W - 48, HOOT_VIEW_H - 28);
      }

      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.minFilter = THREE.LinearFilter;
      tex.magFilter = THREE.LinearFilter;
      this.canvasTex = tex;

      const host = document.createElement("div");
      host.style.cssText =
        "position:fixed;left:-9999px;top:-9999px;width:960px;height:540px;pointer-events:none;opacity:0;";
      document.body.appendChild(host);
      this.hiddenHost = host;

      this.backdrop = createHootCinemaBackdrop(host, {
        tauStart: 0.72,
        daySeconds: 36,
      });
      this.serializer = new XMLSerializer();
      this.img = new Image();
      this.img.onload = () => {
        if (this.ctx && this.img && this.canvasTex) {
          this.ctx.drawImage(this.img, 0, 0, HOOT_VIEW_W, HOOT_VIEW_H);
          this.canvasTex.needsUpdate = true;
        }
        this.blitPending = false;
      };
      this.img.onerror = () => {
        this.blitPending = false;
      };
    }

    this.screenGeo = new THREE.PlaneGeometry(screenW, screenH);
    this.screenGeo.translate(0, frameH * 0.5, 0.008);
    this.screenMat = new THREE.MeshBasicMaterial({
      map: this.canvasTex,
      color: 0xffffff,
      toneMapped: false,
      side: THREE.DoubleSide,
    });
    const screenMesh = new THREE.Mesh(this.screenGeo, this.screenMat);
    screenMesh.name = "studio404:hoot-cinema-backdrop-screen";
    this.hingePivot.add(screenMesh);

    this.hinge = new PopupHinge(this.hingePivot, {
      foldLayer: 1,
      baseY: 0,
      initiallyUp: true,
    });
  }

  update(params: {
    readonly active: boolean;
    readonly foldFlat: boolean;
    readonly timeSec: number;
    readonly dt: number;
  }): void {
    const { active, foldFlat, timeSec, dt } = params;
    this.group.visible = active;
    if (!active) return;

    this.hinge.setState(true, foldFlat);

    if (
      !this.backdrop ||
      !this.serializer ||
      !this.img ||
      this.blitPending
    ) {
      return;
    }

    // Step and rasterize live `/line-art-animation` SVG at 12 fps onto CanvasTexture
    if (this.lastBlitTime < 0 || timeSec - this.lastBlitTime >= 1 / 12) {
      const stepDt = this.lastBlitTime < 0 ? 1 / 12 : Math.min(0.1, timeSec - this.lastBlitTime);
      this.lastBlitTime = timeSec;
      this.simTime += stepDt;
      this.backdrop.step(this.simTime, stepDt);

      const svgText = this.serializer.serializeToString(this.backdrop.svg);
      this.blitPending = true;
      this.img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
    }
  }

  dispose(): void {
    this.hinge.dispose();
    this.frameGeo.dispose();
    this.frameMat.dispose();
    this.screenGeo.dispose();
    this.screenMat.dispose();
    this.canvasTex?.dispose();
    this.backdrop?.destroy();
    this.hiddenHost?.remove();
  }
}
