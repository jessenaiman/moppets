import * as T from 'three';
import {panel,part,raised,windowSurface} from './forms';
import {sample} from './fabric';

// Linear alpha, independent of the RGB artwork. Keep the LCD and diode masks isolated.
function aperture(width:number,height:number,r:number) {
  const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d')!;
  ctx.fillStyle='#000';ctx.fillRect(0,0,width,height);
  ctx.fillStyle='#fff';ctx.beginPath();ctx.roundRect(2,2,width-4,height-4,r);ctx.fill();
  const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.NoColorSpace;
  return tex;
}
function hotSpot(){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=160;
  const ctx=canvas.getContext('2d')!,g=ctx.createRadialGradient(263,86,0,263,86,174);
  g.addColorStop(0,'#ffffff');g.addColorStop(.09,'#eeeeee');g.addColorStop(.22,'#d8d8d8');
  g.addColorStop(.48,'#919191');g.addColorStop(1,'#101010');
  ctx.fillStyle=g;ctx.fillRect(0,0,512,160);
  const t=new T.CanvasTexture(canvas);t.colorSpace=T.SRGBColorSpace;return t;
}
export function optics(p:T.Group,displayY:number,irY:number,wireframe:boolean) {
  const recess=new T.MeshStandardMaterial({color:0x0d0e09,roughness:.53,wireframe});
  const face=new T.MeshBasicMaterial({map:sample('screen'),alphaMap:aperture(896,390,68),alphaTest:.4,toneMapped:false,wireframe});
  const lens=new T.MeshPhysicalMaterial({
    color:0x7a0c0d,map:sample('emitter'),emissive:0xffffff,emissiveMap:hotSpot(),
    alphaMap:aperture(512,160,42),alphaTest:.4,emissiveIntensity:.65,roughness:.21,clearcoat:.65,wireframe
  });
  part(p,'Display bezel',raised(panel(.229,.105,.022),.043,.003),recess,0,displayY,.018);
  part(p,'Pilot bezel',raised(panel(.171,.052,.016),.043,.003),recess,0,irY,.018);
  part(p,'Green LCD',windowSurface(.217,.096,.019),face,0,displayY,.066);
  part(p,'Crimson IR lens',windowSurface(.164,.046,.015),lens,0,irY,.069);
  return {face,lens};
}
