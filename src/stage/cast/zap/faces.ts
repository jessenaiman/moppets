import * as T from 'three';

// Exact LCD interiors from the supplied 1376 × 768 sheets. Inset the UVs to exclude green screen.
const faces = {
  snow:[0,426,461,120,59], puzzled:[0,574,461,119,59],
  sad:[0,426,548,120,59], wink:[0,573,548,120,59],
  oh:[0,426,636,119,60], squint:[0,573,636,120,59],
  idle:[1,148,66,81,34], flat:[1,487,66,81,34], gleeful:[1,824,66,81,34], gasp:[1,1161,66,81,34],
  round:[1,149,444,81,32], cheeky:[1,489,444,81,32], grin:[1,825,444,81,32], shock:[1,1164,444,81,32]
} as const;
export type Face = keyof typeof faces | 'happy';
export function display(mat:T.MeshBasicMaterial){
  const loader=new T.TextureLoader();
  const sheets=[loader.load(new URL('./samples/breakouts.jpg',import.meta.url).href),
                loader.load(new URL('./samples/expressions.jpg',import.meta.url).href)];
  for(const t of sheets){
    t.colorSpace=T.SRGBColorSpace;t.generateMipmaps=false;t.minFilter=T.LinearFilter;
  }
  const full=mat.map!;
  let current:Face='happy';
  return (state:Face)=>{
    if(current===state)return;
    current=state;
    if(state==='happy'){mat.map=full;return}
    const [index,x,y,w,h]=faces[state],tex=sheets[index];
    tex.offset.set(x/1376,1-(y+h)/768);tex.repeat.set(w/1376,h/768);
    mat.map=tex;
  };
}
export const expressionRoll:Face[]=['happy','idle','flat','gleeful','gasp','round','cheeky','grin','shock','snow','puzzled','sad','wink','oh','squint'];
