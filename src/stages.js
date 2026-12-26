import {STAGE,WORLD,sections,worldSections,finishName} from './route.js'

// Timed stages on the one road. Every stage starts and ends on a sector
// line, so sector splits, signs and the map agree with the stage clock.
// `from` and `to` count sectors: 0 is the lake, 6 is the lighthouse.
const sprint=(v,i)=>({id:'s'+(i+1),name:v.name,note:v.label,from:i,to:i+1,world:'italia'})
const italia=[
  ...worldSections.italia.map(sprint),
  {id:'lakes',name:'Lake to the villages',note:'Two sectors',from:0,to:2,world:'italia'},
  {id:'valley',name:'Villages to the pass',note:'Two sectors',from:2,to:4,world:'italia'},
  {id:'coast',name:'Pass to the lighthouse',note:'Two sectors',from:4,to:6,world:'italia'},
  {id:'climb',name:'The long climb',note:'Four sectors',from:0,to:4,world:'italia'}
]
// Vännäs, a special stage of Rally Sweden, in its two halves and in one go.
const svezia=[
  ...worldSections.svezia.map((v,i)=>({id:'v'+(i+1),name:v.name,note:v.label,from:i,to:i+1,world:'svezia'})),
  {id:'vannas',name:'Vännäs',note:'The whole special stage',from:0,to:2,world:'svezia'}
]
// The Riviera: its three parts, and the whole road from the corniche to the harbour.
const riviera=[
  ...worldSections.riviera.map((v,i)=>({id:'r'+(i+1),name:v.name,note:v.label,from:i,to:i+1,world:'riviera'})),
  {id:'riviera',name:'Riviera',note:'The whole road',from:0,to:3,world:'riviera'}
]
// Every stage has a record to keep. Only the ones of the world on screen can be driven.
export const allStages=[...italia,...svezia,...riviera]
export const stages=allStages.filter(stage=>stage.world===WORLD)
const byId=new Map(allStages.map(stage=>[stage.id,stage]))
export const stageById=id=>byId.get(id)||null
// The stage to offer next: the first one of this road that is open and not finished yet, else its first.
export const nextStage=progress=>stages.find(({id})=>progress.has('stage',id)&&!progress.data.finished.includes(id))||stages[0]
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
      if(data&&typeof data==='object')for(const {id} of allStages)if(clean(data[id]))this.times[id]=data[id]
    }catch{ /* Timing still works when storage is disabled. */ }
  }
  best(stage){return stage&&this.times[stage.id]||0}
  // Take the better time per stage from another copy of the book.
  merge(times){
    if(!times||typeof times!=='object')return
    let changed=false
    for(const {id} of allStages)if(clean(times[id])&&(!this.times[id]||times[id]<this.times[id])){this.times[id]=times[id];changed=true}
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
