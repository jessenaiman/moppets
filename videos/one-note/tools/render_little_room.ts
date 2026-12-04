import {gunzipSync} from 'node:zlib';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {initEngine, wasmModule} from '../../../tools/wasm-harness.ts';
import type {Piece, Track} from '../../../src/choir/musicTypes.ts';

await initEngine();
const {EnglishG2P} = await import('@chimera/wasm/engine.ts');
new EnglishG2P().setDictionaryText(gunzipSync(readFileSync(new URL('../../../node_modules/chimera-voice/public/data/cmudict.txt.gz', import.meta.url))).toString());
const {sungSyllables, planTrack, pieceSeconds} = await import('../../../src/choir/plan.ts');
const {SingerCore, hopFor, midiToHz} = await import('../../../src/choir/singerCore.ts');
const {CAST} = await import('../../../src/choir/voices.ts');
const {mixStems, wavBytes} = await import('../../../src/choir/mix.ts');

const root = fileURLToPath(new URL('../', import.meta.url));
const output = root + 'public/audio/little-room-ending-v3';
const analysis = root + 'analysis/little-room-ending-v3';
mkdirSync(output, {recursive:true});
mkdirSync(analysis, {recursive:true});
const tracks: Track[] = ['watt','cue','gruff','neon'].map(id=>({id,events:[],phrases:[]}));
const phrases: {who:string;words:string;beat:number;notes:number[];rhythm:number[];pronunciation?:string}[] = [];

function phrase(who:string, words:string, beat:number, notes:number[], rhythm:number[], pronunciation?:string) {
  const syllables=sungSyllables(pronunciation??words);
  if(syllables.length!==notes.length || notes.length!==rhythm.length) throw new Error(`${words}: ${syllables.length} syllables / ${notes.length} notes / ${rhythm.length} lengths`);
  const track=tracks.find(track=>track.id===who)!;
  const line=track.phrases!.length;
  track.phrases!.push(pronunciation??words);
  let cursor=beat;
  notes.forEach((midi,index)=>{
    const gate=pronunciation&&index===1?.6:index===rhythm.length-1?1:.86;
    track.events.push({beat:cursor,beats:rhythm[index]*gate,midi,text:syllables[index].text,line,vel:who==='gruff'?66:78,strong:index===0});
    cursor+=rhythm[index];
  });
  phrases.push({who,words,beat,notes,rhythm,pronunciation});
}

phrase('watt','If I lose my place',0,[60,62,64,62,60],[.5,.5,.5,.5,1]);
phrase('cue','Buy another chair',4,[64,65,67,65,64],[.5,.5,.5,.5,1]);
phrase('watt','No. Stay.',9,[62,60],[1,1]);
const chorus:{words:string;beat:number;notes:number[];rhythm:number[];pronunciation?:string}[]=[
  {words:'Leave a little room',beat:12,notes:[64,67,67,65,64],rhythm:[1.25,.75,.75,.75,3]},
  {words:"For the word I haven't found",beat:20,notes:[62,64,65,64,62,60,62],rhythm:[1,.75,.75,.75,1,1,2]},
  {words:"You don't have to finish me",beat:28,notes:[64,65,67,65,64,62,60],rhythm:[1,1,1,.5,.75,.75,2]},
  {words:'Just stick around',beat:36,notes:[62,64,62,60],rhythm:[1,1.5,1,3],pronunciation:'Just stick a round'},
];
for(const line of chorus){
  phrase('cue',line.words,line.beat,line.notes,line.rhythm,line.pronunciation);
  phrase('gruff',line.words,line.beat,line.notes.map(note=>note-12),line.rhythm,line.pronunciation);
}
for(const [index,midi] of [67,65,64,60].entries()) phrase('neon','oo',12+index*8,[midi],[6]);
const piece:Piece={kind:'motesong',title:'Leave a Little Room',key:'C',mode:'major',bpm:120,beats:44,
  description:'Original episode-specific autocomplete mistake and restrained voiced-breathy chorus; no recycled songbook chorus or relabeled TTS.',
  tracks,chords:[],lead:'cue',sections:[{name:'Wrong completion',beat:0},{name:'Leave a little room',beat:12}],stage:['watt','cue','gruff','neon']};
const rate=48000;
const frames=Math.ceil(pieceSeconds(piece)*rate);
const stems:Float32Array[]=[];
const evidence=[];
for(const track of tracks){
  const base=CAST.find(voice=>voice.id===track.id)!;
  const voice={...base,vibrato:3,source:{...base.source,breathiness:.36,roughness:Math.min(.15,base.source.roughness),tension:.46,brightness:.24,pressure:7.2,glide:.035,drift:2.2},artic:{...base.artic,ventricular:Math.min(.1,base.artic.ventricular),epilarynx:Math.min(.2,base.artic.epilarynx)}};
  const plan=planTrack(track,piece,voice);
  const engine=new SingerCore(new WebAssembly.Instance(wasmModule,{}).exports as never,{sampleRate:rate,frames,hop:hopFor(rate),voice,gestures:plan.gestures,nasal:plan.nasal,firstF0:midiToHz(plan.firstMidi),recordTelemetry:false});
  while(engine.rendered<frames)engine.step();
  let peak=0;
  for(const sample of engine.stem){if(!Number.isFinite(sample))throw new Error(`${track.id}: invalid audio`);peak=Math.max(peak,Math.abs(sample));}
  if(peak<.001)throw new Error(`${track.id}: silent stem`);
  stems.push(engine.stem);
  writeFileSync(`${output}/${track.id}.wav`,new Uint8Array(wavBytes(engine.stem,rate)));
  evidence.push({id:track.id,peak,events:track.events,gestures:plan.gestures,source:voice.source,artic:voice.artic});
  engine.dispose();
  console.log(`RENDERED ${track.id} ${frames/rate}s peak=${peak}`);
}
const mix=mixStems(stems,[.8,.95,.24,.25],frames,tracks.length,rate);
if(mix.nonFinite)throw new Error('Non-finite mix');
writeFileSync(`${output}/mix.wav`,new Uint8Array(wavBytes(mix.left,rate,mix.right)));

function variableLength(value:number){const bytes=[value&127];while((value>>>=7)>0)bytes.unshift((value&127)|128);return bytes;}
function meta(kind:number,text:string){const bytes=Buffer.from(text,'utf8');return [255,kind,...variableLength(bytes.length),...bytes];}
function midiTrack(events:{tick:number;bytes:number[]}[]){
  events.sort((first,second)=>first.tick-second.tick || first.bytes[0]-second.bytes[0]);
  let previous=0;const bytes:number[]=[];
  for(const event of events){bytes.push(...variableLength(event.tick-previous),...event.bytes);previous=event.tick;}
  bytes.push(0,255,47,0);
  const length=Buffer.alloc(4);length.writeUInt32BE(bytes.length);
  return Buffer.concat([Buffer.from('MTrk'),length,Buffer.from(bytes)]);
}
const midiTracks=[midiTrack([{tick:0,bytes:[255,81,3,7,161,32]},{tick:0,bytes:meta(3,'Leave a Little Room / original score')}])];
for(const [channel,track] of tracks.entries()){
  const events=[{tick:0,bytes:meta(3,track.id)},{tick:0,bytes:[192+channel,53]}];
  for(const event of track.events){
    events.push({tick:Math.round(event.beat*480),bytes:meta(5,event.text)});
    events.push({tick:Math.round(event.beat*480),bytes:[144+channel,event.midi,event.vel??74]});
    events.push({tick:Math.round((event.beat+event.beats)*480),bytes:[128+channel,event.midi,0]});
  }
  midiTracks.push(midiTrack(events));
}
const header=Buffer.from([77,84,104,100,0,0,0,6,0,1,0,midiTracks.length,1,224]);
writeFileSync(`${output}/little-room.mid`,Buffer.concat([header,...midiTracks]));
writeFileSync(`${analysis}/score-and-render.json`,JSON.stringify({piece,phrases,durationSeconds:frames/rate,sampleRate:rate,frames,peak:mix.peak,limited:mix.limited,nonFinite:mix.nonFinite,
  performance:'Render-local voiced-breathy expressive copies of existing character recipes; no engine, shared voice, scorebook, judge or golden changed. Not a new canonical voice calibration.',tracks:evidence,review:'Pending Cue direct listening; measures do not certify intelligibility or sentiment.'},null,2));
console.log(`ENDING_READY ${frames/rate}s / actual CHIMERA WASM / MIDI + 4 stems / peak=${mix.peak}`);
