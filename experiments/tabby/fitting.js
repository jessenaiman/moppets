import {heading,choices,ready,section,note} from './study.js'
import {studio,oldTabby} from './stage.js'
export async function open(){
 heading('01','Tabby','Starting with the existing cast model. The images below show the intended proportions and the costume construction.','Drag to orbit · Scroll to zoom')
 const stage=studio(),original=await oldTabby()
 stage.scene.add(original)
 choices(section('Inspect the original'),[['Full','Full'],['Coat','Coat'],['Stitches','Stitches']],'Full',value=>stage.frame(value))
 note(section('Source'),'Tabby · Cast GLB · 1 skinned mesh · 1 material')
 stage.frame('Full',0);ready('Original · WebGL')
}
