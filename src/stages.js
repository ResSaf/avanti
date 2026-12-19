import {STAGE,sections,finishName} from './route.js'

// Timed stages on the one road. Every stage starts and ends on a sector
// line, so sector splits, signs and the map agree with the stage clock.
// `from` and `to` count sectors: 0 is the lake, 6 is the lighthouse.
const sprint=i=>({id:'s'+(i+1),name:sections[i].name,note:sections[i].label,from:i,to:i+1})
export const stages=[
  ...sections.map((_,i)=>sprint(i)),
  {id:'lakes',name:'Lake to the villages',note:'Two sectors',from:0,to:2},
  {id:'valley',name:'Villages to the pass',note:'Two sectors',from:2,to:4},
  {id:'coast',name:'Pass to the lighthouse',note:'Two sectors',from:4,to:6},
  {id:'climb',name:'The long climb',note:'Four sectors',from:0,to:4}
]
const byId=new Map(stages.map(stage=>[stage.id,stage]))
export const stageById=id=>byId.get(id)||null
export const stageStart=stage=>stage.from*STAGE
export const stageGoal=stage=>stage.to*STAGE
export const stageLength=stage=>(stage.to-stage.from)*STAGE
export const stageEnd=stage=>sections[stage.to]?.name??finishName
// One byte in a recorded drive. Zero stays the complete route, so drives
// saved before stages existed still load.
export const stageCode=stage=>stage?stage.from<<4|stage.to:0

const key='avanti-stage-times-1'
const clean=x=>Number.isFinite(x)&&x>0&&x<1e6
// Personal best per stage, in seconds. The recorded drives live beside it.
export class StageBook{
  constructor(offline=false){
    this.offline=offline
    this.times={}
    if(offline)return
    try{
      const data=JSON.parse(localStorage.getItem(key))
      if(data&&typeof data==='object')for(const {id} of stages)if(clean(data[id]))this.times[id]=data[id]
    }catch{ /* Timing still works when storage is disabled. */ }
  }
  best(stage){return stage&&this.times[stage.id]||0}
  // Take the better time per stage from another copy of the book.
  merge(times){
    if(!times||typeof times!=='object')return
    let changed=false
    for(const {id} of stages)if(clean(times[id])&&(!this.times[id]||times[id]<this.times[id])){this.times[id]=times[id];changed=true}
    if(changed&&!this.offline)try{localStorage.setItem(key,JSON.stringify(this.times))}catch{}
  }
  // True when this time is a new personal best for the stage.
  submit(stage,time){
    if(!stage||!clean(time)||this.times[stage.id]&&time>=this.times[stage.id])return false
    this.times[stage.id]=time
    if(!this.offline)try{localStorage.setItem(key,JSON.stringify(this.times))}catch{}
    return true
  }
}
