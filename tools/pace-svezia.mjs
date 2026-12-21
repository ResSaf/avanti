// The reference drive of the Vännäs special stage: the cruise controller in the Strale Rally on snow.
// Rebuild after a change to the stage, the snow grip or the car: node tools/pace-svezia.mjs
globalThis.AVANTI_WORLD='svezia'
const {Drive,TICK}=await import('../src/drive.js')
const {Recorder,GhostLine}=await import('../src/trial.js')
const {timeStr,LENGTH}=await import('../src/route.js')
const {writeFile}=await import('node:fs/promises')
let hits=0
const s=new Drive(k=>{if(k==='impact')hits++})
s.carId=8
s.trafficEnabled=false;s.weather=0;s.reset()
s.toggleCruise()
const recorder=new Recorder(s)
for(let i=0;i<1800/TICK&&!s.finished;i++){
  s.tick()
  recorder.tick(s)
}
if(!s.finished)throw Error('The pace car stopped at '+Math.round(s.d)+' m of '+LENGTH)
const bytes=recorder.bytes(s.carId),line=new GhostLine(bytes)
console.log(timeStr(line.duration),line.n,'poses',s.sectorTimes.map(timeStr),'hits',hits,'avg km/h',(LENGTH/line.duration*3.6).toFixed(1))
await writeFile('public/models/pace-svezia.bin',bytes)
