import test from 'node:test'
import assert from 'node:assert/strict'
import {rollFrom,steerFrom,Tilt} from '../src/tilt.js'

const near=(a,b,e=1e-6)=>assert(Math.abs(a-b)<e,a+' vs '+b)
// Gravity reading in device axes for a device rotated clockwise by `cw`
// degrees from portrait, as Android reports it. iOS reports the negative.
const reading=(cw,flip=1)=>{
  const f=cw*Math.PI/180
  return [-9.81*Math.sin(f)*flip,9.81*Math.cos(f)*flip]
}
test('Roll is zero when level in every orientation and on both platforms',()=>{
  for(const flip of [1,-1])for(const [cw,angle] of [[0,0],[-90,90],[90,270],[90,-90],[180,180]]){
    near(rollFrom(...reading(cw,flip),angle),0)
  }
})
test('Turning the device clockwise steers right in both landscapes and on both platforms',()=>{
  for(const flip of [1,-1])for(const [cw,angle] of [[-90,90],[90,270]]){
    near(rollFrom(...reading(cw+20,flip),angle),20)
    near(rollFrom(...reading(cw-35,flip),angle),-35)
  }
})
test('Steering has a small dead zone, reaches full lock at the chosen travel and stays in range',()=>{
  assert.equal(steerFrom(1,1),0)
  assert.equal(steerFrom(24,1),1)
  assert.equal(steerFrom(-16,0),-1)
  assert.equal(steerFrom(80,2),1)
  assert(steerFrom(10,1)>0&&steerFrom(10,1)<steerFrom(10,0))
  assert(steerFrom(10,2)<steerFrom(10,1))
})
test('Motion samples ease the value toward the roll and a flat device centres it',()=>{
  globalThis.screen={orientation:{angle:90}}
  const t=new Tilt()
  const [x,y]=reading(-90+24)
  for(let i=0;i<40;i++)t.onMotion({accelerationIncludingGravity:{x,y,z:0}})
  assert(t.value>.99&&t.value<=1)
  for(let i=0;i<80;i++)t.onMotion({accelerationIncludingGravity:{x:.3,y:.2,z:9.8}})
  assert(Math.abs(t.value)<.01)
  t.onMotion({accelerationIncludingGravity:null})
  assert.equal(t.samples,120)
  delete globalThis.screen
})
test('Tilt is unavailable without the motion API and a denied permission keeps it off',async()=>{
  const t=new Tilt()
  assert.equal(await t.enable(),false)
  globalThis.DeviceMotionEvent={requestPermission:async()=>'denied'}
  assert.equal(await t.enable(),false)
  assert.equal(t.active,false)
  let added=0
  globalThis.addEventListener=()=>{added++}
  globalThis.removeEventListener=()=>{added--}
  globalThis.DeviceMotionEvent={requestPermission:async()=>'granted'}
  assert.equal(await t.enable(),true)
  assert.equal(added,1)
  assert.equal(await t.confirm(150),false)
  t.onMotion({accelerationIncludingGravity:{x:0,y:9.8,z:0}})
  assert.equal(await t.confirm(150),true)
  t.disable()
  assert.equal(added,0)
  delete globalThis.DeviceMotionEvent
})
