import * as THREE from 'three';

// Region-specific samples from the HD plate. Repeated UVs follow each sewn panel.
const files = import.meta.glob('./samples/*.png', {eager:true, query:'?url', import:'default'}) as Record<string,string>;
export function sample(name:string, u=1, v=1, data=false) {
  const map = new THREE.TextureLoader().load(files['./samples/'+name+'.png']);
  map.colorSpace = data ? THREE.NoColorSpace : THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.MirroredRepeatWrapping;
  map.repeat.set(u,v);
  map.anisotropy = 8;
  return map;
}
export function textile(name:string,u:number,v:number,wireframe=false) {
  const mat = new THREE.MeshPhysicalMaterial({
    map:sample(name+'_albedo',u,v), roughness:0.91, wireframe,
    sheen:0.34, sheenColor:0xffd5a3, sheenRoughness:0.86,
  });
  if(['glove','wrist','mustard-knit','suede-vest'].includes(name)){
    mat.bumpMap=sample(name+'_height',u,v,true);
    mat.bumpScale=name==='glove'?.00055:.00038;
  }
  if(name==='suede-vest'){
    mat.color.setRGB(1.3,1.24,1.16);
  }
  return mat;
}
