import {LENGTH,STAGE,SVEZIA,RIVIERA,clamp,mix} from './route.js'
import {stageCode,stageStart} from './stages.js'
import {binary} from './asset.js'
import {lineup} from './motor.js'

// One personal best across all three cars. A 13 minute drive takes roughly
// 150 KiB before base64 encoding. Long runs compact in place, keeping a hard
// cap even when someone leaves their car parked with the timer running.
const MAGIC=0x31524153,HEADER=16,SIZE=16,CAP=32768,STEP=1/12
const storageKey=SVEZIA?'avanti-vannas-ghost-1':RIVIERA?'avanti-riviera-ghost-1':'strada-passo-sera-ghost-1'
function hash(view){
  const u=new Uint8Array(view.buffer,view.byteOffset,view.byteLength)
  let h=0x811c9dc5
  for(let i=12;i<u.length;i++)h=Math.imul(h^u[i],0x1000193)
  return h>>>0
}
export function encode(data){
  let s=''
  for(let i=0;i<data.length;i+=0x4000)s+=String.fromCharCode(...data.subarray(i,i+0x4000))
  return btoa(s)
}
export function decode(s){
  if(typeof s!=='string'||s.length>700000)return null
  const raw=atob(s)
  return Uint8Array.from(raw,c=>c.charCodeAt(0))
}
const stageKey=stage=>'avanti-ghost-'+stage.id
const q=(v,scale)=>Math.round(clamp((v||0)*scale,-127,127))

export class Recorder{
  constructor(s){
    this.view=new DataView(new ArrayBuffer(HEADER+CAP*SIZE))
    this.n=0
    this.step=STEP
    this.penalty=0
    this.ms=-1
    this.code=stageCode(s.stage)
    // A car crosses the line a little past it. The drive ends on the line.
    this.goal=s.goal??LENGTH
    this.write(s,0)
    this.next=STEP
  }
  write(s,ms){
    if(ms<=this.ms)return
    if(this.n===CAP){
      const a=new Uint8Array(this.view.buffer)
      for(let i=1;i<CAP/2;i++)a.copyWithin(HEADER+i*SIZE,HEADER+2*i*SIZE,HEADER+(2*i+1)*SIZE)
      this.n=CAP/2
      this.step*=2
    }
    const v=this.view,i=HEADER+this.n*SIZE
    v.setUint32(i,ms,true)
    const cm=Math.round(clamp(s.d,0,this.goal)*100)
    v.setUint16(i+4,cm&65535,true)
    v.setUint8(i+6,cm>>>16)
    v.setInt16(i+7,Math.round(s.l*1000),true)
    v.setInt16(i+9,Math.round(clamp(s.yaw,-3.2,3.2)*10000),true)
    v.setInt8(i+11,q(s.pitch,1300))
    v.setInt8(i+12,q(s.roll,970))
    v.setInt8(i+13,q(s.steer,230))
    v.setUint8(i+14,Math.round(clamp(s.brakeLight||0,0,1)*255))
    v.setInt8(i+15,q(s.heave,2500))
    this.n++
    this.ms=ms
  }
  tick(s){
    if(!s.started||this.ms>0xffffff00)return
    const penalized=s.penalty>this.penalty
    if(!s.finished&&!penalized&&s.runTime+1e-7<this.next)return
    // A time charge is a stop in the replay. Never stretch an entire
    // high-speed corner over the added seconds.
    if(penalized){
      this.write(s,Math.round((s.runTime+this.penalty)*1000))
      this.penalty=s.penalty
    }
    this.write(s,Math.round(s.timing*1000))
    if(s.runTime+1e-7>=this.next)this.next=s.runTime+this.step
  }
  bytes(id){
    const v=this.view
    v.setUint32(0,MAGIC,true)
    v.setUint32(4,this.n,true)
    v.setUint16(12,LENGTH,true)
    v.setUint8(14,id)
    v.setUint8(15,this.code)
    v.setUint32(8,hash(new DataView(v.buffer,0,HEADER+this.n*SIZE)),true)
    return new Uint8Array(v.buffer,0,HEADER+this.n*SIZE)
  }
}

export class GhostLine{
  constructor(bytes){
    if(!bytes||bytes.length<HEADER)throw Error('Missing drive')
    const v=this.v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength)
    const n=this.n=v.getUint32(4,true)
    this.id=v.getUint8(14)
    // Zero is the whole route. Otherwise the first and last sector line.
    const code=this.code=v.getUint8(15)
    this.from=(code>>4)*STAGE
    this.to=code?(code&15)*STAGE:LENGTH
    if(v.getUint32(0,true)!==MAGIC||v.getUint16(12,true)!==LENGTH||n<2||n>CAP||this.from>=this.to||this.to>LENGTH||
       n*SIZE+HEADER!==v.byteLength||!lineup[this.id]||hash(v)!==v.getUint32(8,true))throw Error('Incompatible drive')
    // Keep an index of the first frame to set each new distance record.
    // Even an accelerating car at the starting line gets a sub-frame split.
    this.gates=new Uint16Array(n)
    this.count=0
    let d=0,t=0,farthest=-1
    for(let i=0;i<n;i++){
      const mark=this.distance(i),stamp=this.clock(i)
      if(mark>LENGTH||Math.abs(this.v.getInt16(HEADER+i*SIZE+7,true))>6400||
        (i===0?(mark!==this.from||stamp!==0):stamp<=t))throw Error('Invalid drive sample')
      if(mark>farthest){
        this.gates[this.count++]=i
        farthest=mark
      }
      d=mark;t=stamp
    }
    if(d!==this.to)throw Error('No finish')
    this.duration=t
  }
  clock(i){return this.v.getUint32(HEADER+i*SIZE,true)*.001}
  distance(i){
    const offset=HEADER+i*SIZE
    return (this.v.getUint16(offset+4,true)+this.v.getUint8(offset+6)*65536)*.01
  }
  split(d){
    if(d<=this.from)return 0
    if(d>=this.to)return this.duration
    let low=0,high=this.count-1
    while(high-low>1){
      const k=(low+high)>>>1
      if(this.distance(this.gates[k])>=d)high=k
      else low=k
    }
    const i=this.gates[high],from=this.distance(i-1),to=this.distance(i)
    return mix(this.clock(i-1),this.clock(i),(d-from)/(to-from))
  }
  sample(t,o={}){
    let l=0,h=this.n-1
    while(h-l>1){
      const m=(l+h)>>>1
      if(this.clock(m)>t)h=m
      else l=m
    }
    const a=HEADER+l*SIZE,b=a+SIZE,v=this.v
    const at=this.clock(l),f=clamp((t-at)/(this.clock(h)-at),0,1)
    const from=this.distance(l),to=this.distance(h)
    const left=v.getInt16(a+7,true),right=v.getInt16(b+7,true)
    // Recovery may relocate a car to a safe stretch immediately behind it.
    // Fade that sample instead of showing the rival sliding across the road.
    o.cut=Math.abs(left-right)>2600||from-to>5
    o.id=this.id
    o.d=mix(from,to,f)
    o.l=mix(left,right,f)*.001
    o.yaw=mix(v.getInt16(a+9,true),v.getInt16(b+9,true),f)*.0001
    o.pitch=mix(v.getInt8(a+11),v.getInt8(b+11),f)/1300
    o.roll=mix(v.getInt8(a+12),v.getInt8(b+12),f)/970
    o.steer=mix(v.getInt8(a+13),v.getInt8(b+13),f)/230
    o.brake=mix(v.getUint8(a+14),v.getUint8(b+14),f)/255
    o.heave=mix(v.getInt8(a+15),v.getInt8(b+15),f)/2500
    o.ended=t>=this.duration
    return o
  }
}

// A car reaching speed v from rest at a steady g covers the ground in
// twice the time a car already at v needs, so the start costs v/2g.
const LAUNCH=4.5
export function launchCost(line,d){
  const span=line.split(d+30)-line.split(d)
  return span>0?30/span/(2*LAUNCH):0
}

export class Trial{
  async prepare(expected,offline=false){
    try{
      const data=await binary(SVEZIA?'./models/pace-svezia.bin':RIVIERA?'./models/pace-riviera.bin':'./models/pace.bin')
      if(data.ok)this.pace=new GhostLine(new Uint8Array(await data.arrayBuffer()))
    }catch{ /* Timing is still available without a rival. */ }
    if(!expected||offline)return
    try{
      const line=new GhostLine(decode(localStorage.getItem(storageKey)))
      if(Math.abs(expected-line.duration)<.005)this.best=line
    }catch{ /* A stale record shouldn't prevent a new drive. */ }
  }
  // The personal best for the stage in hand. Each stage has its own.
  get best(){return this.bests?.[this.stage?.id??'full']}
  set best(line){(this.bests??={})[this.stage?.id??'full']=line}
  // Choose the stage and load its saved drive, if `expected` seconds
  // still matches the recorded one.
  select(stage,expected=0,offline=false){
    this.stage=stage||null
    if(!stage||offline||!expected||this.bests?.[stage.id])return
    try{
      const line=new GhostLine(decode(localStorage.getItem(stageKey(stage))))
      if(line.code===stageCode(stage)&&Math.abs(expected-line.duration)<.005)this.best=line
    }catch{ /* A stale record shouldn't prevent a new drive. */ }
  }
  // A guest is another player's run, from a leaderboard or a challenge
  // link: {line,label}. It replaces the usual rival on its own stage.
  get visitor(){return this.guest&&this.guest.line.code===stageCode(this.stage)?this.guest:null}
  target(pref){
    if(this.visitor)return this.visitor.line
    if(pref===2)return null
    return (pref===0&&this.best)||this.pace||null
  }
  // A rival recorded over the whole route also paces a stage: its clock
  // is read from the moment it crossed the stage's starting line.
  // The player leaves the stage's line from rest, but a rival recorded
  // over a longer drive crosses it at speed. `launch` is the time a
  // standing start costs against that pass, and the rival is held on the
  // line for as long, so both set off level.
  window(line,stage=this.stage){
    const start=stage?stageStart(stage):0
    const base=line.split(start)
    const launch=base>.5?launchCost(line,start):0
    return {base,launch,total:line.split(stage?stage.to*STAGE:LENGTH)-base+launch}
  }
  // Seconds the pace car takes over a stage from a standing start, or 0
  // without one.
  paceFor(stage){return this.pace?this.window(this.pace,stage).total:0}
  get paceTime(){return this.paceFor(this.stage)}
  // The standing-start allowance of the rival on show, for sector tables.
  allowance(line){return line?this.window(line).launch:0}
  start(s){
    if(s.racing)this.stage=s.stage||null
    this.recorder=s.racing?new Recorder(s):null
    s.rival=null
  }
  show(s,pref){
    const line=s.racing&&this.target(pref)
    if(!line){s.rival=null;return}
    const o=s.rival??={}
    const {base,total,launch}=this.window(line)
    line.sample(Math.max(0,s.timing-launch)+base,o)
    if(s.timing>=total)o.ended=true
    o.label=line===this.visitor?.line?this.visitor.label:line===this.best?'PB':'Pace'
    o.delta=s.timing-(line.split(s.d)-base+launch)
    o.target=total
  }
  tick(s){if(this.recorder&&s.racing&&!s.finished)this.recorder.tick(s)}
  finish(s,record,save){
    // The drive behind a new personal best, encoded for the leaderboard.
    this.sent=''
    if(this.recorder&&s.racing&&record){
      this.recorder.tick(s)
      const bytes=this.recorder.bytes(s.carId)
      this.sent=encode(bytes)
      try{
        this.best=new GhostLine(bytes)
        if(save)localStorage.setItem(this.stage?stageKey(this.stage):storageKey,encode(bytes))
      }catch{ /* Some private browser sessions disable local storage. */ }
    }
    this.recorder=null
    s.rival=null
  }
}
