import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { createMidgeModel } from './model'
const model = createMidgeModel()
const target = document.querySelector('#render')!
const renderer = new THREE.WebGLRenderer({antialias: true})
const scene = new THREE.Scene()
scene.background=new THREE.Color('#c2afa8')
const key=new THREE.DirectionalLight(0xffefdf,2.6)
key.position.set(-4,8,6)
scene.add(model,key,new THREE.HemisphereLight(0xfffaff,0xffc5a2,1.5))
const camera = new THREE.PerspectiveCamera(21,.8,.01,90)
const controls = new OrbitControls(camera,renderer.domElement)
const box = new THREE.Box3().setFromObject(model)
const h = box.getSize(new THREE.Vector3()).y
box.getCenter(controls.target)
camera.position.copy(controls.target).add(new THREE.Vector3(-.62,.14,2.85).multiplyScalar(h))
target.replaceChildren(renderer.domElement)
const caption=document.createElement('figcaption')
caption.textContent='02 / BLOCKOUT  ·  DRAG TO ORBIT'
target.append(caption)
new ResizeObserver(()=>{
 const w=target.clientWidth,h=target.clientHeight
 renderer.setSize(w,h,false)
 camera.aspect=w/h
 camera.updateProjectionMatrix()
}).observe(target)
renderer.setAnimationLoop(()=>{controls.update();renderer.render(scene,camera)})
Object.assign(window,{model,scene,renderer,camera,controls})
