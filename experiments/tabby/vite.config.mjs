import { fileURLToPath } from 'node:url'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { defineConfig } from 'vite'

const here = fileURLToPath(new URL('.',import.meta.url))
const samples = join(homedir(), '.agents/skills/threejs-procedural-materials')
const cast = resolve(here,'../../public/cast/tabby')
export default defineConfig({
  build:{rolldownOptions:{
    input:{study:join(here,'index.html'),reference:join(here,'reference.html')},
  }},
  cacheDir:resolve(here,'../../.img2threejs/tabby-vite'),
  resolve:{
    dedupe:['three'],
    alias:{'@swatches':samples,'@cast':cast}
  },
  server:{
    host:'127.0.0.1',port:5420,strictPort:true,
    fs:{allow:[here,cast,resolve(here,'../../node_modules'),
      ...['examples/simulated-cloth','examples/simulated-tearable-denim','assets/simulated-tearable-denim'].map(dir=>join(samples,dir))]}
  },
  optimizeDeps:{include:['three','three/webgpu','three/addons/controls/OrbitControls.js','three/addons/loaders/GLTFLoader.js','three/addons/environments/RoomEnvironment.js','three/addons/geometries/RoundedBoxGeometry.js','three/addons/utils/BufferGeometryUtils.js','three/addons/exporters/GLTFExporter.js']}
})
