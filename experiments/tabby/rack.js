import {heading,host,section,note,ready} from './study.js'
export function open(){
 heading('02','Wardrobe','The coat, waistcoat, leg wraps and hardware are separate from the chassis.','Detached wardrobe reference')
 host.innerHTML='<img style="width:100%;height:100%;object-fit:contain;background:#808080" src="art/wardrobe.jpg" alt="Detached coat, waistcoat and leg wraps">'
 note(section('Materials'),'Mustard and rose wool felt · Slate denim · Olive lining')
 ready('Reference')
}
