import * as T from 'three';
import {buildCase,pad,row} from './case';
import {part,panel,raised} from './forms';

export function buildZapChassisAndLcd(parent:T.Group,wireframe=false) {
  const {face,lens}=buildCase(parent,wireframe);
  const rubber=(color:number)=>new T.MeshStandardMaterial({color,roughness:.78,wireframe});
  const grey=rubber(0x62584f),red=rubber(0xb92b1e),green=rubber(0x257736),yellow=rubber(0xd49612);
  const gasket=rubber(0x140f0d);
  part(parent,'Rocker well',raised(panel(.122,.122,.056),.001,.001),gasket,0,row(2314),.071);
  pad(parent,grey);
  function key(label:string,x:number,y:number,w:number,h:number,mat:T.Material){
    part(parent,label+' seat',raised(panel(w+.003,h+.003,Math.min(w,h)*.46),.001,.001),gasket,x,row(y),.071);
    const bevel=.0048;
    const geo=raised(panel(w-2*bevel,h-2*bevel,Math.min(w,h)*.46-bevel),.0062,bevel);
    const a=geo.getAttribute('position');
    const shades=[];
    for(let i=0;i<a.count;i++){
      const t=T.MathUtils.smoothstep(a.getZ(i),.001,.011);
      const v=(.39+.61*t)*(.94+.25*a.getY(i)/h);
      shades.push(v,v,v);
    }
    geo.setAttribute('color',new T.Float32BufferAttribute(shades,3));
    const top=mat.clone();top.vertexColors=true;
    part(parent,label,geo,top,x,row(y),.071);
  }
  for(let i=-1;i<=1;i++) {
    key(['Volume','Power','Channel'][i+1],i*.081,i?1630:1732,i?.076:.064,.029,i?grey:rubber(0xca4e23));
    if(i) key(i<0?'Green cue':'Yellow cue',i*.069,2640,.038,.038,i<0?green:yellow);
    for(let j=0;j<5;j++) {
      const m=j===0&&i===-1?red:j===3&&!i?green:j===4&&!i?yellow:grey;
      key('Key '+(j*3+i+2),i*(j===4?.075:.062),[3007,3300,3600,3910,4200][j],
        j===4?(i?.031:.071):j===3&&i?.058:.047,j===4?.024:.03,m);
    }
  }
  const dark=rubber(0x191716);
  part(parent,'Battery cover rim',raised(panel(.18,.262,.014),.005,.003),dark,0,.147,-.077);
  part(parent,'Battery cover',raised(panel(.167,.251,.012),.006,.003),rubber(0x37302d),0,.147,-.080);
  part(parent,'Hatch latch',raised(panel(.047,.026,.007),.01,.003),dark,0,.28,-.082);
  for(const x of [-.098,.098])for(const y of [.562,-.004]){
    part(parent,'Case screw '+x+' '+y,new T.SphereGeometry(.007,16,10),rubber(0x615447),x,y,-.07);
  }
  return {face,lens};
}
export type ZapChassisHandles=ReturnType<typeof buildZapChassisAndLcd>;
