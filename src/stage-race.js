import {STAGE,sections} from './route.js'
import {raceGrid} from './race.js'

// A stage race: the six sectors of the road, one at a time. The overall
// time decides, and the next stage starts with the gaps of the one before.
// Only the standings between two stages are kept, never a car on the road.
//   {leg,difficulty,totals}   leg: the next stage from 0, totals: seconds by name
export const LEGS=6
// Nobody starts a stage further behind the leader than this, in s. One bad
// stage then costs places, not the race.
export const MAX_GAP=20
const key='avanti-stage-race-1'
const names=[...raceGrid.map(g=>g.name),'You']
const time=x=>Number.isFinite(x)&&x>0&&x<1e5
function read(raw){
  if(!raw||typeof raw!=='object'||!Number.isInteger(raw.leg)||raw.leg<1||raw.leg>=LEGS)return null
  const totals={}
  for(const name of names){
    if(!time(raw.totals?.[name]))return null
    totals[name]=raw.totals[name]
  }
  return {leg:raw.leg,difficulty:raw.difficulty===1?1:0,totals}
}
export const legName=leg=>sections[leg].name
export const legDistance=STAGE/1000
// The overall order, first to last: {name,total,gap}.
export function overall(heat){
  const list=names.map(name=>({name,total:heat.totals[name]})).sort((a,b)=>a.total-b.total)
  for(const row of list)row.gap=row.total-list[0].total
  return list
}

export class StageRace{
  constructor(offline=false){
    this.offline=offline
    this.saved=null
    if(offline)return
    try{this.saved=read(JSON.parse(localStorage.getItem(key)))}catch{ /* No race to go on with. */ }
  }
  first(difficulty){return {leg:0,difficulty:difficulty===1?1:0,totals:{}}}
  // Add a finished stage to the race. The result replaces the saved race, so
  // the same stage driven again counts once.
  finish(heat,race){
    const totals={}
    for(const row of race.order)totals[row.name]=race.base+row.finishTime
    overall({totals}).forEach(({name,gap,total},i)=>{
      // A millisecond apart keeps the order of everyone who is brought closer.
      if(gap>MAX_GAP)totals[name]=total-gap+MAX_GAP+i*.001
    })
    this.saved=heat.leg+1<LEGS?{leg:heat.leg+1,difficulty:heat.difficulty,totals}:null
    if(this.offline)return
    try{
      if(this.saved)localStorage.setItem(key,JSON.stringify(this.saved))
      else localStorage.removeItem(key)
    }catch{ /* The race goes on for as long as the page is open. */ }
  }
}
