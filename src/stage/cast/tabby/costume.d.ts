import type { Group, Texture } from 'three'
export function prepareCostume(): Promise<Texture[]>
export function costume(body:Group, samples:Texture[]): {show(on:boolean):void,groups:Group[]}
