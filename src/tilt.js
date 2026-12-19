import {clamp} from './route.js'

// Tilt steering for phones and tablets: hold the device in landscape and
// turn it like a steering wheel. The roll is read from gravity in the
// screen plane, so it needs no calibration and works in either landscape.
const {atan2,abs,sign,hypot,pow,PI}=Math
// Roll in degrees for full lock at Short, Standard and Long steering travel.
const reachDeg=[16,24,34]
export function screenAngle(){
  const a=globalThis.screen?.orientation?.angle
  return Number.isFinite(a)?a:Number(globalThis.orientation)||0
}
// Clockwise roll of the device from level, in degrees. Folding into
// ±90° cancels the opposite gravity sign that iOS and Android report.
export function rollFrom(ax,ay,angle){
  const r=angle-atan2(ax,ay)*180/PI
  return ((r+90)%180+180)%180-90
}
export function steerFrom(roll,reach){
  const full=reachDeg[reach]??reachDeg[1]
  return sign(roll)*pow(clamp((abs(roll)-1.5)/(full-1.5),0,1),1.15)
}
export class Tilt{
  constructor(){
    this.value=0
    this.reach=1
    this.active=false
    this.samples=0
    this.onMotion=e=>{
      const g=e.accelerationIncludingGravity
      if(!g||!Number.isFinite(g.x)||!Number.isFinite(g.y))return
      this.samples++
      // Lying nearly flat, the roll is undefined. Ease back to centre.
      if(hypot(g.x,g.y)<2.2){this.value*=.9;return}
      this.value+=(steerFrom(rollFrom(g.x,g.y,screenAngle()),this.reach)-this.value)*.32
    }
  }
  get supported(){return typeof DeviceMotionEvent!=='undefined'}
  // iOS only grants motion access from inside a tap or click.
  async enable(){
    if(this.active)return true
    if(!this.supported)return false
    try{
      if(typeof DeviceMotionEvent.requestPermission==='function'&&await DeviceMotionEvent.requestPermission()!=='granted')return false
    }catch{return false}
    this.samples=0
    addEventListener('devicemotion',this.onMotion)
    this.active=true
    return true
  }
  // False on hardware that never reports motion, such as a desktop.
  async confirm(ms=1200){
    const end=Date.now()+ms
    while(!this.samples&&Date.now()<end)await new Promise(done=>setTimeout(done,60))
    return this.samples>0
  }
  disable(){
    if(this.active)removeEventListener('devicemotion',this.onMotion)
    this.active=false
    this.value=0
  }
}
