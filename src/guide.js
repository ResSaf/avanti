import {achievements,seasonStages} from './progress.js'
import {stageById,stages} from './stages.js'
import {WORLD,worldSections} from './route.js'
import {weatherNames} from './climate.js'
import {stage as snow} from './svezia-road.js'

// How to earn each achievement: where to go, what to do there, what is left
// and what it waits for. The menu draws it; nothing here changes the record.
const roads={italia:'Passo Sera',svezia:'Rally Sweden',riviera:'Riviera'}
const modes={svezia:'rally',riviera:'riviera'}
const listName=world=>world==='svezia'?'Special stages':'Time trial'
const sprints=['s1','s2','s3','s4','s5','s6']
// The stages each one is about, and how many of them it takes. No number: any single one.
const about={
  villages:['s3'],valley:['s4'],gold:['s6'],climb:['climb'],snow:['v1'],ridge:['v2'],vannas:['vannas'],
  corniche:['r1'],undersea:['r2'],lume:['r3'],
  six:sprints,pace6:sprints,double:['lakes','valley','coast'],ten:seasonStages
}
const every=['six','pace6','ten']
// What has to be earned before this stage can be driven, if anything.
function gate(progress,id){
  const world=stageById(id).world
  return (modes[world]&&progress.needs('mode',modes[world]))||progress.needs('stage',id)
}
const met=(progress,item,id)=>item.id==='pace6'?progress.medal(id)===3:progress.data.finished.includes(id)
// The achievement to earn first, or null when this one can be driven for now.
export function before(progress,item){
  if(item.id==='tour')return progress.needs('mode','tour')
  if(item.id==='podium'||item.id==='winner')return progress.needs('mode','race')
  const left=(about[item.id]||[]).filter(id=>!met(progress,item,id))
  if(!left.length)return null
  const gates=left.map(id=>gate(progress,id))
  return gates.includes(null)?null:gates[0]
}
export function sorted(progress){
  const now=[],later=[],done=[]
  for(const item of achievements)(progress.earned(item.id)?done:before(progress,item)?later:now).push(item)
  return {now,later,done}
}
const sector={italia:4000,svezia:snow,riviera:4000}
const far=(m,imperial)=>imperial?(m/1609.344).toFixed(1)+' miles':(m/1000).toFixed(m%1000?1:0)+' km'
const drive=(m,imperial)=>'Press the throttle and the clock starts. Drive '+far(m,imperial)+' to the finish line, where the clock stops.'
// One achievement in full:
//   steps   what to do, in order
//   parts   what it is made of, each {name,done,locked}, when there is more than one
//   note    what does not count, or how far it is
//   first   the achievement that has to come before it
//   start   {action,label} that takes the player there
export function guide(progress,item,imperial=false){
  const d=progress.data,first=before(progress,item)
  const ids=about[item.id],world=ids?stageById(ids[0]).world:'italia'
  const list=listName(world),travel=world===WORLD?[]:['Open Roads on the start screen and choose '+roads[world]+'.']
  const away=world!==WORLD?{action:'world-'+world,label:'Go to '+roads[world]}:null
  const open=id=>!gate(progress,id)
  const size=id=>{const s=stageById(id);return (s.to-s.from)*sector[s.world]}
  const line=drive(ids?size(ids[0]):sector[WORLD],imperial)
  let steps,parts=[],note='',start=null
  if(ids){
    const left=ids.filter(id=>!met(progress,item,id)&&open(id))
    if(ids.length>1)parts=ids.map(id=>({name:stageById(id).name,done:met(progress,item,id),locked:!open(id)}))
    const all=every.includes(item.id)
    steps=[...travel,'Open '+list+' on the start screen.',
      ids.length===1?'Choose '+stageById(ids[0]).name+'.':all?'Choose a stage without a tick in the list below.':'Choose one of the stages in the list below. One is enough.',
      item.id==='pace6'?'Finish faster than the pace car. That is a gold time.':
        item.id==='ten'?'Drive it to the finish line. The clock runs, but any time will do.':line]
    if(all)steps.push('Do the same with the others, in any order and on any day.')
    note=item.id==='pace6'?'Hits and repairs add seconds to your time.':'Any car and any time will do.'
    start=away||(left.length?{action:'stage-'+left[0],label:'Start '+stageById(left[0]).name}:null)
  }else if(item.id==='tourist'){
    const seen=i=>d.tourist||d.sectors.includes(i),next=[0,1,2,3,4,5].find(i=>!seen(i))
    parts=worldSections.italia.map((v,i)=>({name:v.name,done:seen(i)}))
    steps=[...travel,'Choose Free drive on the start screen, or start in a sector below that has no tick.',
      'Drive the whole sector, from its first metre to the next sector. Each is '+far(4000,imperial)+'.','Stop when you like. The sectors you have driven are kept.']
    note='There is no clock. A sector you join halfway does not count, and neither does a race.'
    start=away||(next==null?null:{action:'sector-'+next,label:'Start in '+worldSections.italia[next].name})
  }else if(item.id==='tour'){
    steps=[...travel,'Open Time trial on the start screen.','Choose The whole road, last in the list.','Drive all six sectors, '+far(24000,imperial)+', to the lighthouse in one run.']
    note='Any car and any time will do.'
    start=away||{action:'tour',label:'Open The whole road'}
  }else if(item.id==='podium'||item.id==='winner'){
    steps=[...travel,'Open Road race on the start screen.','Choose Stage race to drive six stages of '+far(4000,imperial)+', one at a time, or drive all of it in one go.',
      item.id==='winner'?'Be first across the last finish line.':'Be first, second or third across the last finish line.']
    note=(d.place?'Your best place so far is '+d.place+'. ':'')+'Difficulty can be changed on the race page.'
    start=away||{action:'race',label:'Open Road race'}
  }else if(item.id==='weather'){
    const n=id=>d.weather[id]?.length||0
    parts=[...seasonStages,'tour'].map(id=>({name:(id==='tour'?'The whole road':stageById(id).name)+' · '+n(id)+' of '+weatherNames.length,done:n(id)>=weatherNames.length}))
    steps=[...travel,'Open Settings and choose Weather: '+weatherNames.join(', ')+'.','Finish a stage in Time trial.','Do the same for every stage and the whole road, in all four settings.']
    note='This is the longest one.'
    start=away||{action:'settings',label:'Open Settings'}
  }else{
    // Any stage on any road.
    steps={
      first:['Choose any stage.',line],
      three:['Choose a stage you have not finished yet.',line,'Do the same with three different stages.'],
      clean:['Choose any stage.','Drive to the finish line without hitting anything hard, and without Repair.'],
      pace1:['Choose a stage. The bronze time to beat is shown beside it.','Finish within that time.'],
      pace3:['Choose a stage and finish within a tenth of the pace car’s time. That is silver.','Do it on three different stages.'],
      speed:['Choose any stage.','Reach '+(imperial?'155 mph':'250 km/h')+' on the way, then drive on to the finish line.']
    }[item.id]
    steps=['Open '+listName(WORLD)+' on the start screen.',...steps]
    note={
      first:'Any car and any time will do.',three:d.finished.length+' of 3 so far.',
      clean:'A hit adds 1, 3 or 8 seconds and a repair adds 3. If the clock shows a plus, restart the stage.',
      pace1:'Hits and repairs add seconds to your time.',
      pace3:progress.silvers+' of 3 so far. The finish page shows the time each medal asks for.',
      speed:(d.peak?'Your best so far is '+Math.round(d.peak*(imperial?.621371:1))+(imperial?' mph':' km/h')+'. ':'')+'It counts at the finish line. The Strale 82 has the top speed for it. The standard Corrente and Vetta do not.'
    }[item.id]
    const open=stages.find(s=>!gate(progress,s.id)&&!d.finished.includes(s.id))
    start=item.id==='first'||item.id==='three'?(open?{action:'stage-'+open.id,label:'Start '+open.name}:null):{action:'stages',label:'Choose a stage'}
  }
  return {steps,parts,note,first,start:first?null:start}
}
