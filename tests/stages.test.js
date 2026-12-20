import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Drive} from '../src/drive.js'
import {LENGTH,STAGE,sections} from '../src/route.js'
import {GhostLine,Recorder,Trial,launchCost} from '../src/trial.js'
import {stages,stageById,stageStart,stageGoal,stageLength,stageEnd,stageCode,StageBook} from '../src/stages.js'

const pace=new GhostLine(await readFile(new URL('../public/models/pace.bin',import.meta.url)))
const near=(a,b,e=1e-6)=>assert(Math.abs(a-b)<e,a+' vs '+b)

test('Every stage has a unique id and code and runs forward between two sector lines',()=>{
  assert.equal(new Set(stages.map(s=>s.id)).size,stages.length)
  assert.equal(new Set(stages.map(stageCode)).size,stages.length)
  for(const stage of stages){
    assert(Number.isInteger(stage.from)&&Number.isInteger(stage.to))
    assert(stage.from>=0&&stage.to<=sections.length&&stage.from<stage.to,stage.id)
    assert.notEqual(stageCode(stage),0,'zero is reserved for the whole road')
    assert(!(stage.from===0&&stage.to===sections.length),'the whole road is its own trial')
    assert.equal(stageById(stage.id),stage)
    assert.equal(stageGoal(stage)-stageStart(stage),stageLength(stage))
    assert(stageEnd(stage).length>3)
  }
  assert.equal(stageCode(null),0)
  assert.equal(stageById('nowhere'),null)
  assert.equal(stageEnd(stageById('coast')),'Punta Stella')
  assert.equal(stageEnd(stageById('s1')),'Bosco Verde')
})
test('A stage starts on its own line, stays valid, splits by sector and finishes at its goal',()=>{
  const events=[]
  const stage=stageById('valley')
  const s=new Drive(type=>events.push(type))
  s.reset(0,'trial',stage)
  assert.equal(s.d,8000)
  assert.equal(s.goal,16000)
  assert.equal(s.valid,true)
  assert.equal(s.sector,2)
  s.started=true
  s.d=12000.2;s.runTime=91;s.tick({throttle:0,brake:0,turn:0,hand:0},1/120)
  assert.deepEqual(events.filter(e=>e==='split'||e==='finish'),['split'])
  assert.equal(s.finished,false)
  s.d=16000.2;s.runTime=180;s.tick({throttle:0,brake:0,turn:0,hand:0},1/120)
  assert.deepEqual(events.filter(e=>e==='split'||e==='finish'),['split','finish'])
  assert.equal(s.finished,true)
  assert.equal(s.sectorTimes.length,2)
  // Other modes ignore a stage and keep the lighthouse as the goal.
  s.reset(5000,'drive',stage)
  assert.equal(s.stage,null)
  assert.equal(s.goal,LENGTH)
  assert.equal(s.d,5000)
  assert.equal(s.valid,false)
  s.reset(0,'trial')
  assert.equal(s.goal,LENGTH)
  assert.equal(s.valid,true)
})
function record(stage,seconds){
  const s=new Drive();s.reset(0,'trial',stage)
  const recorder=new Recorder(s)
  s.started=true
  const from=stageStart(stage),span=stageLength(stage)
  for(let t=.5;t<seconds;t+=.5){Object.assign(s,{d:from+span*t/seconds,runTime:t});recorder.tick(s)}
  Object.assign(s,{d:stageGoal(stage),runTime:seconds,finished:true});recorder.tick(s)
  return recorder.bytes(1)
}
test('A recorded stage keeps its own start and goal, and a drive for another stage is not accepted as its best',()=>{
  const stage=stageById('s3')
  const bytes=record(stage,120)
  const ghost=new GhostLine(bytes)
  assert.equal(ghost.code,stageCode(stage))
  assert.equal(ghost.from,8000)
  assert.equal(ghost.to,12000)
  assert.equal(ghost.duration,120)
  assert.equal(ghost.split(8000),0)
  assert.equal(ghost.split(7000),0)
  near(ghost.split(10000),60,.01)
  assert.equal(ghost.split(12000),120)
  assert.equal(ghost.sample(0).d,8000)
  assert.equal(ghost.sample(500).d,12000)
  // The whole-road reference keeps code zero and its full extent.
  assert.equal(pace.code,0)
  assert.equal(pace.from,0)
  assert.equal(pace.to,LENGTH)
  // A drive cut short of its stage goal is rejected.
  const short=bytes.slice(0,bytes.length-16)
  assert.throws(()=>new GhostLine(short))
  const saved=new Map()
  globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}
  const s=new Drive();s.reset(0,'trial',stage)
  const trial=new Trial()
  trial.select(stage);trial.start(s)
  s.started=true
  for(let t=.5;t<100;t+=.5){Object.assign(s,{d:8000+4000*t/100,runTime:t});trial.tick(s)}
  // The car is past the line when the finish is recorded, as in the game.
  Object.assign(s,{d:12000.4,runTime:100,finished:true})
  trial.finish(s,true,true)
  assert.equal(trial.best.to,12000)
  assert.equal(trial.best.duration,100)
  assert.deepEqual([...saved.keys()],['avanti-ghost-s3'])
  // A fresh session loads it for this stage only, and only with the matching time.
  const again=new Trial()
  again.select(stage,100)
  assert.equal(again.best?.duration,100)
  const wrong=new Trial()
  wrong.select(stage,99)
  assert.equal(wrong.best,undefined)
  saved.set('avanti-ghost-s4',saved.get('avanti-ghost-s3'))
  const other=new Trial()
  other.select(stageById('s4'),100)
  assert.equal(other.best,undefined)
  // The whole road keeps its own record apart from every stage.
  again.select(null)
  assert.equal(again.best,undefined)
  delete globalThis.localStorage
})
test('The whole-road pace car rivals a stage from the moment it crossed the starting line',()=>{
  const stage=stageById('coast')
  const s=new Drive();s.reset(0,'trial',stage)
  const trial=new Trial()
  trial.pace=pace
  trial.select(stage);trial.start(s)
  // The pace car passed this line at speed and the player leaves it from
  // rest, so it is held on the line for what a standing start costs.
  const launch=launchCost(pace,16000)
  assert(launch>1.5&&launch<6,'a standing start costs a few seconds, not '+launch)
  const base=pace.split(16000),total=pace.duration-base+launch
  near(trial.paceTime,total)
  assert.equal(trial.paceFor(stageById('s1')),pace.split(4000),'the opening stage starts from rest for both and has no allowance')
  s.started=true
  trial.show(s,1)
  assert.equal(s.rival.label,'Pace')
  near(s.rival.target,total)
  near(s.rival.d,16000,.2)
  near(s.rival.delta,-launch,1e-6)
  // The rival waits out the allowance, then drives its recorded line.
  s.runTime=launch/2
  trial.show(s,1)
  near(s.rival.d,16000,.2)
  // Ten seconds after it left, and level with it on the road.
  s.runTime=10+launch
  s.d=pace.sample(base+10).d
  trial.show(s,1)
  near(s.rival.delta,0,.02)
  s.runTime=10
  assert(s.rival.d>16000&&s.rival.d<LENGTH)
  assert(!s.rival.ended)
  // Standing still for the same ten seconds is ten seconds behind.
  s.d=16000
  trial.show(s,1)
  near(s.rival.delta,10-launch,1e-6)
  s.runTime=total+1
  trial.show(s,1)
  assert.equal(s.rival.ended,true)
  // On the whole road nothing is offset.
  const full=new Drive();full.reset(0,'trial')
  trial.select(null);trial.start(full)
  full.started=true
  trial.show(full,1)
  near(full.rival.target,pace.duration)
  near(full.rival.d,0,.01)
})
test('Stage bests only improve, ignore invalid times and survive a reload',()=>{
  const saved=new Map()
  globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v)}
  const book=new StageBook()
  const stage=stageById('s1')
  assert.equal(book.best(stage),0)
  assert.equal(book.submit(stage,95.5),true)
  assert.equal(book.submit(stage,96),false)
  assert.equal(book.submit(stage,95.5),false)
  assert.equal(book.submit(stage,NaN),false)
  assert.equal(book.submit(null,80),false)
  assert.equal(book.submit(stage,94.25),true)
  assert.equal(new StageBook().best(stage),94.25)
  assert.equal(new StageBook().best(stageById('s2')),0)
  saved.set('avanti-stage-times-1','{"s1":-4,"s2":"fast","bogus":12}')
  const dirty=new StageBook()
  assert.deepEqual(dirty.times,{})
  const offline=new StageBook(true)
  offline.submit(stage,50)
  assert.equal(new StageBook().best(stage),0)
  delete globalThis.localStorage
})
