import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Drive,TICK} from '../src/drive.js'
import {setup} from '../src/chassis.js'
import {lineup,clubsport,garage,kinOf,vehicleData} from '../src/motor.js'
import {fetchFleet,fetchGarage} from '../src/fleet.js'
import {engineBank,MotorSynth,motorWorklet} from '../src/engine.js'
import {PowerUnit} from '../src/sonic-power.js'
import {GhostLine,Recorder} from '../src/trial.js'
import {stageById,stageStart,stageGoal} from '../src/stages.js'

const {abs,max}=Math
const CORRENTE=6
async function files(run){
  const original=globalThis.fetch
  globalThis.fetch=async path=>new Response(await readFile(new URL('../public/'+path,import.meta.url)))
  try{return await run()}finally{globalThis.fetch=original}
}
function fixture(car=CORRENTE,tune=0){
  const events=[]
  const s=new Drive((kind,data)=>events.push({kind,data}))
  s.trafficEnabled=false
  s.wetness=0
  s.select(car)
  s.tune=tune
  s.reset(0,'drive')
  return {s,events}
}
function launch(car,tune,check){
  const {s,events}=fixture(car,tune)
  while(s.kmh<100&&s.time<9){s.tick({throttle:1});check?.(s)}
  return {s,events,time:s.time}
}

test('The garage lists the Corrente after the three originals, outside the traffic numbers',()=>{
  assert.deepEqual(garage,[0,1,2,6,7,8,9,10,11])
  for(const id of garage)assert(lineup[id]&&setup[id]&&clubsport[id],'car '+id+' is complete')
  assert.equal(lineup[3],undefined)
  assert.deepEqual(garage.map(kinOf),[0,1,2,0,0,2,1,0,0])
  // Traffic bodies 3 to 5 still follow the three original chassis.
  assert.deepEqual([3,4,5].map(kinOf),[0,1,2])
  const car=lineup[CORRENTE]
  assert.equal(car.name,'Corrente')
  assert(car.electric&&setup[CORRENTE].gears.length===1)
})
test('Its full and light models match the chassis the physics uses and inherit the Corsa conventions',async()=>{
  const [full,lite,fleet,later]=await files(async()=>[await vehicleData(CORRENTE),await vehicleData(CORRENTE,true),
    await fetchFleet(vehicleData),await fetchGarage(vehicleData,garage)])
  const cfg=setup[CORRENTE]
  for(const data of [full,lite]){
    assert.equal(data.id,0)
    assert.equal(data.variant,CORRENTE)
    assert.equal(data.label,'Corrente')
    assert(abs(data.rear-data.front-cfg.wb)<.002,'wheelbase')
    assert(abs(data.tail-cfg.tail)<.002&&abs(data.radius-cfg.radius)<.001)
    data.body.computeBoundingBox()
    const box=data.body.boundingBox
    assert(abs(-box.min.z-cfg.nose)<.03&&abs(box.max.z-cfg.tail)<.03,'overhangs')
    assert(box.max.y>1.33&&box.max.y<1.42,'a low roof')
  }
  assert(full.body.attributes.position.count>lite.body.attributes.position.count*3)
  // The traffic fleet keeps its six bodies. The Corrente loads beside it.
  assert.equal(fleet.length,6)
  assert.deepEqual(later.map(([id,model])=>[id,model.lite,model.variant]),[[CORRENTE,true,CORRENTE],[7,true,7],[8,true,8],[9,true,9],[10,true,10],[11,true,11]])
})
test('Two motors pull from rest on one ratio, with nothing to shift and no idle',()=>{
  const run=launch(CORRENTE,0,s=>{
    assert.equal(s.gear,1)
    if(s.time>.4)assert(abs(s.rpm-s.kmh/lineup[CORRENTE].speed*s.maxRPM)<420,'the dial follows road speed')
  })
  assert(run.time>3.5&&run.time<4.8,'0 to 100 km/h in '+run.time.toFixed(2)+' s')
  assert.equal(run.events.filter(e=>e.kind==='shift').length,0)
  // The first metres are quicker than the lighter turbo classic's.
  const strale=fixture(2).s,corrente=fixture(CORRENTE).s
  for(let i=0;i<Math.round(1.2/TICK);i++){strale.tick({throttle:1});corrente.tick({throttle:1})}
  assert(corrente.kmh>strale.kmh+1,corrente.kmh+' against '+strale.kmh)
  // Paddles do nothing, and at rest the motors are still.
  const {s}=fixture()
  for(let i=0;i<120;i++)s.tick({})
  assert(s.rpm<40&&abs(s.vel)<.2)
  s.manual=true;s.request=1
  for(let i=0;i<30;i++)s.tick({throttle:.4})
  assert.equal(s.gear,1)
})
test('It settles at its stated top speed and regenerates when the driver lifts',()=>{
  for(const tune of [0,1]){
    const car=(tune?clubsport:lineup)[CORRENTE]
    // Mean acceleration once the motors have answered, before the road bends.
    const change=kmh=>{
      const {s}=fixture(CORRENTE,tune)
      s.vel=kmh/3.6
      let sum=0
      for(let i=0;i<90;i++){s.tick({throttle:1});if(i>=60)sum+=s.ax}
      return sum
    }
    assert(change(car.speed-14)>0,car.name+' still gains below its top speed')
    assert(change(car.speed+5)<0,car.name+' cannot hold more than its top speed')
  }
  const coast=car=>{
    const {s}=fixture(car)
    s.vel=70/3.6;s.rpm=max(955,s.setRatio(true))
    for(let i=0;i<20;i++)s.tick({throttle:.3})
    const before=s.vel
    for(let i=0;i<Math.round(1/TICK);i++)s.tick({})
    return before-s.vel
  }
  assert(coast(CORRENTE)>coast(0)*1.05,'lifting slows it more than an engine on the overrun')
})
test('The Performance version is the same car with far more power',()=>{
  const base=lineup[CORRENTE],strong=clubsport[CORRENTE]
  assert.equal(strong.name,'Corrente Performance')
  assert(strong.power>base.power*1.8&&strong.speed>base.speed&&strong.grip>base.grip)
  assert.equal(strong.weight,base.weight)
  assert.equal(strong.edge,base.edge)
  const quick=launch(CORRENTE,1).time,standard=launch(CORRENTE,0).time
  assert(quick<3.2&&quick<standard-.9,quick.toFixed(2)+' s against '+standard.toFixed(2)+' s')
})
test('It makes no engine sound: silent at rest, a swelling rush under power, in the worklet as well',()=>{
  const rate=48000,bank=engineBank(rate)
  const level=(id,values)=>{
    const unit=new PowerUnit(rate,bank)
    unit.select(id)
    const x=new Float32Array(111),dx=new Float32Array(111)
    x[10]=x[19]=1
    Object.assign(x,values)
    const L=new Float32Array(2048),R=new Float32Array(2048)
    let sum=0
    for(let block=0;block<12;block++){
      unit.process(L,R,x,dx)
      if(block>5)for(let i=0;i<L.length;i++){
        assert(Number.isFinite(L[i])&&Number.isFinite(R[i]))
        sum+=L[i]*L[i]+R[i]*R[i]
      }
    }
    return Math.sqrt(sum/(6*2*2048))
  }
  // x[0] rpm, x[1] pedal, x[2] drive load, x[3] speed as a fraction of 65 m/s.
  assert.equal(level(CORRENTE,{0:0,1:0,2:0,3:0}),0)
  const cruise=level(CORRENTE,{0:3000,1:.2,2:.2,3:.45}),full=level(CORRENTE,{0:3000,1:1,2:1,3:.45})
  assert(cruise>.0005&&full>cruise*2.5&&full<.2,'cruise '+cruise+' full '+full)
  assert(level(CORRENTE,{0:3000,1:0,2:0,3:.45})>level(CORRENTE,{0:3000,1:.3,2:0,3:.45}),'regeneration is audible')
  // An engine at idle is far louder than the Corrente standing still.
  assert(level(0,{0:950,1:0,2:0,3:0})>.004)
  // The mixer switches unit by car and back again.
  const synth=new MotorSynth(rate,bank)
  const data=new Float32Array(111)
  data[29]=CORRENTE;synth.set(data)
  assert(synth.power.electric&&synth.id===0)
  data[29]=1;synth.set(data)
  assert(!synth.power.electric&&synth.id===1)
  assert(motorWorklet.includes('hum(L,R,x,dx)'))
})
test('A Corrente drive is recorded and read back as its own car',()=>{
  const stage=stageById('s2')
  const s=new Drive();s.select(CORRENTE);s.reset(0,'trial',stage)
  const recorder=new Recorder(s)
  s.started=true
  const from=stageStart(stage),to=stageGoal(stage)
  for(let t=.5;t<110;t+=.5){Object.assign(s,{d:from+(to-from)*t/110,runTime:t});recorder.tick(s)}
  Object.assign(s,{d:to,runTime:110,finished:true});recorder.tick(s)
  const bytes=recorder.bytes(s.carId)
  assert.equal(new GhostLine(bytes).id,CORRENTE)
  // A drive naming a car that does not exist is refused.
  const other=bytes.slice();other[14]=4
  assert.throws(()=>new GhostLine(other))
})
