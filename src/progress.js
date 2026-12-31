import {lineup,clubsport} from './motor.js'
import {allStages,stageById} from './stages.js'
import {weatherNames} from './climate.js'

// Achievements and what they unlock. Free drive on the whole road is open
// to everyone from the first visit. Everything timed, the faster cars and
// the tuned variants are earned. The saved record is one small JSON
// document, so it can later be kept on a server as well as in the browser.
export const START_CAR=2
// Three cars are in the garage from the first day: the Strale, the electric
// Corrente and the tall electric Vetta.
const open=[['car',START_CAR],['car',6],['car',7],['stage','s1'],['stage','s2'],['stage','v1'],['stage','r1']]
export const RALLY_CAR=8
const sprints=['s1','s2','s3','s4','s5','s6']
export const achievements=[
  {id:'first',name:'First run',text:'Finish any stage: drive it from the start to its finish line in Time trial.',unlocks:[['stage','s3']]},
  {id:'clean',name:'Clean hands',text:'Finish a stage without added seconds: no hard hits and no repair.',unlocks:[['stage','s4']]},
  {id:'three',name:'Three down',text:'Finish three different stages.',unlocks:[['car',0]]},
  {id:'villages',name:'Through the villages',text:'Drive San Luca to its finish line, against the clock.',unlocks:[['stage','s5']]},
  {id:'valley',name:'Upper valley',text:'Drive Val di Rocca to its finish line, against the clock.',unlocks:[['stage','s6']]},
  {id:'six',name:'Six sectors',text:'Finish the first six stages, one sector each.',unlocks:[['stage','lakes'],['stage','valley'],['stage','coast']]},
  {id:'double',name:'Going long',text:'Finish one of the three stages that are two sectors long.',unlocks:[['stage','climb']]},
  {id:'climb',name:'The long climb',text:'Drive The long climb to its finish line: the first four sectors in one run.',unlocks:[['mode','tour']]},
  {id:'tour',name:'Lake to lighthouse',text:'Drive the whole road against the clock, from the lake to the lighthouse.',unlocks:[['tune',6],['car',10]]},
  {id:'tourist',name:'Sunday drive',text:'Drive all six sectors of the road in free drive, in one go or a few at a time.',unlocks:[['mode','race'],['car',11]]},
  {id:'podium',name:'Podium',text:'Finish a road race in the top three.',unlocks:[['car',1]]},
  {id:'winner',name:'First across',text:'Win a road race.',unlocks:[['tune',7]]},
  {id:'pace1',name:'Bronze time',text:'Set a bronze time on any stage.',unlocks:[['tune',2]]},
  {id:'pace3',name:'Three silvers',text:'Set a silver time or better on three stages.',unlocks:[['tune',0]]},
  {id:'pace6',name:'Nobody ahead',text:'Set a gold time on each of the first six stages. Gold beats the pace car.',unlocks:[['tune',1],['car',9]]},
  {id:'ten',name:'Every stage',text:'Finish all ten stages of Passo Sera, one at a time. Then the road goes north.',unlocks:[['mode','rally']]},
  {id:'snow',name:'First snow',text:'On the Rally Sweden road, finish Håknäs, the first half of the Vännäs special stage.',unlocks:[['car',RALLY_CAR],['stage','v2']]},
  {id:'ridge',name:'Over the ridge',text:'On the Rally Sweden road, finish Granlundsberget.',unlocks:[['stage','vannas'],['tune',11]]},
  {id:'vannas',name:'Rally Sweden',text:'On the Rally Sweden road, finish the whole Vännäs special stage in one go.',unlocks:[['tune',RALLY_CAR]]},
  {id:'gold',name:'To the lighthouse',text:'Drive Costa d’Oro to its finish line, against the clock. From the lighthouse the coast road goes on west.',unlocks:[['mode','riviera']]},
  {id:'corniche',name:'Last light',text:'On the Riviera road, finish Corniche d’Oro.',unlocks:[['stage','r2']]},
  {id:'undersea',name:'Under the bay',text:'On the Riviera road, finish Galleria del Mare.',unlocks:[['stage','r3']]},
  {id:'lume',name:'City lights',text:'On the Riviera road, finish Baia Luminosa.',unlocks:[['stage','riviera']]},
  {id:'speed',name:'Two fifty',text:'Reach 250 km/h (155 mph) on a stage, then finish it.',unlocks:[['tune',10]]},
  {id:'weather',name:'All weathers',text:'Finish every stage and the whole road in each of the four weather settings.',unlocks:[['tune',9]]}
]
const same=(a,kind,id)=>a[0]===kind&&a[1]===id
export function rewardName([kind,id]){
  if(kind==='stage')return stageById(id)?.name??'Stage'
  if(kind==='car')return lineup[id].name
  if(kind==='tune')return clubsport[id].name
  return id==='race'?'Road race':id==='rally'?'Rally Sweden':id==='riviera'?'The Riviera road':'The whole road'
}
// Medal times hang off the pace car's time for the stage: gold beats it,
// silver is within a tenth of it and bronze within a fifth.
export const medalNames=['','Bronze','Silver','Gold']
const margins=[0,1.2,1.1,1]
export const medalTime=(pace,medal)=>pace>0&&margins[medal]?pace*margins[medal]:0
export const medalFor=(time,pace)=>!(pace>0&&time>0)?0:time<pace?3:time<=pace*1.1?2:time<=pace*1.2?1:0
const silvers=p=>new Set([...p.silver,...p.paced]).size
// What each achievement asks of the saved record.
const tests={
  first:p=>p.finished.length>0,
  clean:p=>p.clean,
  three:p=>p.finished.length>=3,
  villages:p=>p.finished.includes('s3'),
  valley:p=>p.finished.includes('s4'),
  six:p=>sprints.every(id=>p.finished.includes(id)),
  double:p=>p.finished.some(id=>{const s=stageById(id);return s&&s.world==='italia'&&s.to-s.from===2}),
  ten:p=>pass.every(id=>p.finished.includes(id)),
  snow:p=>p.finished.includes('v1'),
  ridge:p=>p.finished.includes('v2'),
  vannas:p=>p.finished.includes('vannas'),
  gold:p=>p.finished.includes('s6'),
  corniche:p=>p.finished.includes('r1'),
  undersea:p=>p.finished.includes('r2'),
  lume:p=>p.finished.includes('r3'),
  climb:p=>p.finished.includes('climb'),
  tour:p=>p.tour,
  tourist:p=>p.tourist||p.sectors.length>=6,
  podium:p=>p.place>0&&p.place<=3,
  winner:p=>p.place===1,
  pace1:p=>p.bronze.length+p.silver.length+p.paced.length>0,
  pace3:p=>silvers(p)>=3,
  pace6:p=>sprints.every(id=>p.paced.includes(id)),
  speed:p=>p.peak>=250,
  weather:p=>seasons.every(id=>weatherNames.every((_,w)=>p.weather[id]?.includes(w)))
}
// Every timed run: the stages and the whole road.
const timed=[...allStages.map(s=>s.id),'tour']
// The weather award asks for the Italian road only: a snow stage has one season.
const pass=allStages.filter(s=>s.world==='italia').map(s=>s.id)
const seasons=[...pass,'tour']
export const seasonStages=pass
const key='avanti-progress-1'
const blank=()=>({done:[],finished:[],paced:[],silver:[],bronze:[],sectors:[],weather:{},clean:false,tour:false,tourist:false,place:0,peak:0})
const idList=(list,valid)=>Array.isArray(list)?[...new Set(list.filter(id=>typeof id==='string'&&valid(id)))]:[]

export class Progress{
  // `all` opens everything, for the studio and film tools.
  constructor(offline=false,all=false){
    this.offline=offline
    this.all=all
    this.data=blank()
    if(offline)return
    try{this.load(JSON.parse(localStorage.getItem(key)))}catch{ /* A new player. */ }
  }
  // Accept only known ids and sane values, whatever the document holds.
  load(raw){
    if(!raw||typeof raw!=='object')return
    const d=blank()
    d.done=idList(raw.done,id=>achievements.some(a=>a.id===id))
    d.finished=idList(raw.finished,id=>!!stageById(id))
    d.paced=idList(raw.paced,id=>!!stageById(id))
    d.silver=idList(raw.silver,id=>!!stageById(id))
    d.bronze=idList(raw.bronze,id=>!!stageById(id))
    if(Array.isArray(raw.sectors))d.sectors=[...new Set(raw.sectors.filter(i=>Number.isInteger(i)&&i>=0&&i<6))]
    for(const flag of ['clean','tour','tourist'])d[flag]=raw[flag]===true
    if(raw.weather&&typeof raw.weather==='object')for(const id of timed){
      const seen=Array.isArray(raw.weather[id])?[...new Set(raw.weather[id].filter(w=>Number.isInteger(w)&&w>=0&&w<weatherNames.length))]:[]
      if(seen.length)d.weather[id]=seen
    }
    if(Number.isInteger(raw.place)&&raw.place>=1&&raw.place<=6)d.place=raw.place
    if(Number.isFinite(raw.peak)&&raw.peak>0&&raw.peak<600)d.peak=raw.peak
    this.data=d
  }
  save(){
    if(this.offline)return
    try{localStorage.setItem(key,JSON.stringify(this.data))}catch{ /* Kept for this visit. */ }
  }
  // Join another copy of the record into this one. Nothing is ever lost:
  // lists are united, the better place and the higher speed are kept.
  merge(raw){
    const other=new Progress(true)
    other.load(raw)
    const a=this.data,b=other.data
    for(const list of ['done','finished','paced','silver','bronze','sectors'])for(const id of b[list])if(!a[list].includes(id))a[list].push(id)
    for(const id in b.weather){
      const seen=a.weather[id]??=[]
      for(const w of b.weather[id])if(!seen.includes(w))seen.push(w)
    }
    for(const flag of ['clean','tour','tourist'])a[flag]||=b[flag]
    if(b.place)a.place=a.place?Math.min(a.place,b.place):b.place
    a.peak=Math.max(a.peak,b.peak)
    for(const item of achievements)if(!a.done.includes(item.id)&&tests[item.id](a))a.done.push(item.id)
    this.save()
  }
  // The best medal held on a stage: 0 none, 1 bronze, 2 silver, 3 gold.
  medal(id){const d=this.data;return d.paced.includes(id)?3:d.silver.includes(id)?2:d.bronze.includes(id)?1:0}
  earned(id){return this.all||this.data.done.includes(id)}
  get silvers(){return silvers(this.data)}
  get count(){return this.all?achievements.length:this.data.done.length}
  has(kind,id){
    return this.all||open.some(a=>same(a,kind,id))||
      achievements.some(a=>this.data.done.includes(a.id)&&a.unlocks.some(u=>same(u,kind,id)))
  }
  // What to go for next: the first achievements not yet earned, with how
  // far along the counted ones are.
  next(count=2){
    if(this.all)return []
    const d=this.data
    const sofar={three:[d.finished.length,3],six:[sprints.filter(id=>d.finished.includes(id)).length,6],
      tourist:[d.tourist?6:d.sectors.length,6],pace3:[silvers(d),3],pace6:[sprints.filter(id=>d.paced.includes(id)).length,6]}
    return achievements.filter(a=>!d.done.includes(a.id)&&a.id!=='weather').slice(0,count)
      .map(a=>({...a,progress:sofar[a.id]?sofar[a.id][0]+' of '+sofar[a.id][1]:''}))
  }
  // The achievement that opens something still locked.
  needs(kind,id){
    return this.has(kind,id)?null:achievements.find(a=>a.unlocks.some(u=>same(u,kind,id)))||null
  }
  // Record one finished run. Returns the achievements it earned.
  //   {kind:'stage',id,penalty,time,pace,peak,weather}   a valid timed stage
  //   {kind:'tour',time,peak,weather}                    the whole road, timed
  //   {kind:'drive'}                             the whole road in free drive
  //   {kind:'sector',index}                      one whole sector in free drive
  //   {kind:'race',place}                        a finished road race
  record(run){
    const d=this.data
    if(run.kind==='stage'&&stageById(run.id)){
      if(!d.finished.includes(run.id))d.finished.push(run.id)
      if(!(run.penalty>0))d.clean=true
      const list=[null,d.bronze,d.silver,d.paced][medalFor(run.time,run.pace)]
      if(list&&!list.includes(run.id))list.push(run.id)
    }
    if(run.kind==='tour')d.tour=true
    const ran=run.kind==='tour'?'tour':run.kind==='stage'&&stageById(run.id)?run.id:''
    if(ran&&Number.isInteger(run.weather)&&run.weather>=0&&run.weather<weatherNames.length){
      const seen=d.weather[ran]??=[]
      if(!seen.includes(run.weather))seen.push(run.weather)
    }
    if(run.kind==='drive')d.tourist=true
    if(run.kind==='sector'&&Number.isInteger(run.index)&&run.index>=0&&run.index<6&&!d.sectors.includes(run.index))d.sectors.push(run.index)
    if(run.kind==='race'&&Number.isInteger(run.place)&&run.place>=1)d.place=d.place?Math.min(d.place,run.place):run.place
    if((run.kind==='stage'||run.kind==='tour')&&run.peak>d.peak)d.peak=run.peak
    const fresh=achievements.filter(a=>!d.done.includes(a.id)&&tests[a.id](d))
    for(const a of fresh)d.done.push(a.id)
    this.save()
    return this.all?[]:fresh
  }
}
