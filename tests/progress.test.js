import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Progress,achievements,rewardName,START_CAR,medalFor,medalTime} from '../src/progress.js'
import {stages,allStages,stageById} from '../src/stages.js'
import {lineup,clubsport,garage} from '../src/motor.js'
import {Drive} from '../src/drive.js'

const saved=new Map()
globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}
const fresh=()=>{saved.clear();return new Progress()}
const names=list=>list.map(a=>a.id)
const stage=(id,extra={})=>({kind:'stage',id,penalty:3,time:200,pace:150,peak:180,...extra})

test('Every stage, car, tune and mode is either open from the start or unlocked by exactly one achievement',()=>{
  const p=fresh()
  const rewards=achievements.flatMap(a=>a.unlocks.map(u=>u.join(':')))
  assert.equal(new Set(rewards).size,rewards.length,'no reward is given twice')
  assert.equal(new Set(achievements.map(a=>a.id)).size,achievements.length)
  const all=[...allStages.map(s=>['stage',s.id]),...garage.map(i=>['car',i]),...garage.map(i=>['tune',i]),['mode','race'],['mode','tour'],['mode','rally'],['mode','riviera']]
  for(const item of all){
    const open=p.has(...item),need=p.needs(...item)
    assert.notEqual(open,!!need,item.join(':')+' is open or names its achievement')
    assert(rewardName(item).length>2)
  }
  for(const key of rewards){
    const [kind,id]=key.split(':')
    assert(all.some(([k,i])=>k===kind&&String(i)===id),key+' is a real thing')
  }
})
test('A new player has the Strale, the Corrente, the Vetta and two stages, with free drive untouched',()=>{
  const p=fresh()
  assert.equal(p.count,0)
  assert.deepEqual(garage.filter(i=>p.has('car',i)),[2,6,7])
  assert.equal(garage.some(i=>p.has('tune',i)),false)
  assert.equal(START_CAR,2)
  assert.deepEqual(stages.filter(s=>p.has('stage',s.id)).map(s=>s.id),['s1','s2'])
  assert.equal(p.has('mode','race'),false)
  assert.equal(p.has('mode','tour'),false)
  assert.equal(p.has('tune',2),false)
  assert.equal(p.needs('stage','s3').id,'first')
  assert.equal(p.needs('car',0).id,'three')
  assert.equal(p.needs('stage','s1'),null)
})
test('The road from the first stage to everything unlocked',()=>{
  const p=fresh()
  assert.deepEqual(names(p.record(stage('s1'))),['first'])
  assert(p.has('stage','s3')&&!p.has('stage','s4'))
  assert.deepEqual(names(p.record(stage('s1'))),[],'repeating a stage earns nothing new')
  assert.deepEqual(names(p.record(stage('s2',{penalty:0}))),['clean'])
  assert.deepEqual(names(p.record(stage('s3'))),['three','villages'])
  assert(p.has('car',0)&&p.has('stage','s5'))
  assert.deepEqual(names(p.record(stage('s4'))),['valley'])
  assert.deepEqual(names(p.record(stage('s5'))),[])
  assert(!p.has('mode','riviera'))
  assert.deepEqual(names(p.record(stage('s6'))),['six','gold'])
  assert(p.has('mode','riviera'),'the coast stage opens the Riviera road')
  assert(['lakes','valley','coast'].every(id=>p.has('stage',id)))
  assert(!p.has('stage','climb'))
  assert.deepEqual(names(p.record(stage('coast'))),['double'])
  assert.deepEqual(names(p.record(stage('climb'))),['climb'])
  assert(p.has('mode','tour'))
  assert.deepEqual(names(p.record({kind:'tour',time:900,peak:251})),['tour','speed'])
  assert.deepEqual(names(p.record({kind:'drive'})),['tourist'])
  assert(p.has('mode','race')&&!p.has('car',1))
  assert.deepEqual(names(p.record({kind:'race',place:5})),[])
  assert.deepEqual(names(p.record({kind:'race',place:3})),['podium'])
  assert(p.has('car',1))
  assert.deepEqual(names(p.record({kind:'race',place:4})),[],'a worse result never takes a place away')
  assert.deepEqual(names(p.record({kind:'race',place:1})),['winner'])
  // The pace car: three tunes, the last needs all six sprints.
  assert.deepEqual(names(p.record(stage('s1',{time:140}))),['pace1'])
  assert(p.has('tune',2)&&!p.has('tune',0))
  assert.deepEqual(names(p.record(stage('s1',{time:130}))),[])
  p.record(stage('s2',{time:140}))
  assert.deepEqual(names(p.record(stage('s3',{time:140}))),['pace3'])
  for(const id of ['s4','s5'])p.record(stage(id,{time:140}))
  assert.deepEqual(names(p.record(stage('s6',{time:149.9}))),['pace6'])
  // All ten stages of the pass open the way north.
  assert(!p.has('mode','rally'))
  assert.deepEqual(names(p.record(stage('lakes'))),[])
  assert.deepEqual(names(p.record(stage('valley'))),['ten'])
  assert(p.has('mode','rally'))
  // The Swedish stage: the rally car after its first half, its tune after the whole of it.
  assert(p.has('stage','v1')&&!p.has('stage','v2')&&!p.has('car',8))
  assert.deepEqual(names(p.record(stage('v1'))),['snow'])
  assert(p.has('car',8)&&p.has('stage','v2')&&!p.has('stage','vannas'))
  assert.deepEqual(names(p.record(stage('v2'))),['ridge'])
  assert.deepEqual(names(p.record(stage('vannas'))),['vannas'])
  assert(p.has('tune',8))
  // The Riviera: one part opens the next, and the last opens the whole road.
  assert(p.has('stage','r1')&&!p.has('stage','r2'))
  assert.deepEqual(names(p.record(stage('r1'))),['corniche'])
  assert.deepEqual(names(p.record(stage('r2'))),['undersea'])
  assert(p.has('stage','r3')&&!p.has('stage','riviera'))
  assert.deepEqual(names(p.record(stage('r3'))),['lume'])
  assert(p.has('stage','riviera'))
  assert.equal(p.count,achievements.length-1)
  // All weathers: every stage and the whole road, in each of the four settings.
  for(let w=0;w<4;w++){
    for(const st of stages)assert.deepEqual(names(p.record(stage(st.id,{weather:w}))),[])
    assert.deepEqual(names(p.record({kind:'tour',time:900,peak:200,weather:w})),w===3?['weather']:[])
  }
  assert.equal(p.count,achievements.length)
  assert(allStages.every(s=>p.has('stage',s.id)))
  assert(garage.every(i=>p.has('car',i)&&p.has('tune',i)))
  // Everything survives a reload.
  const again=new Progress()
  assert.equal(again.count,achievements.length)
  assert(again.has('tune',1)&&again.has('mode','race'))
})
test('Runs without a pace time, unknown stages and empty events earn nothing',()=>{
  const p=fresh()
  assert.deepEqual(names(p.record({})),[])
  assert.deepEqual(names(p.record(stage('nowhere'))),[])
  assert.deepEqual(names(p.record({kind:'race',place:0})),[])
  p.record(stage('s1',{time:100,pace:0}))
  assert.equal(p.has('tune',2),false)
  p.record(stage('s1',{time:180.1,pace:150}))
  assert.equal(p.has('tune',2),false,'more than a fifth off the pace car is no medal')
})
test('Bronze, silver and gold hang off the pace car and open the tunes in turn',()=>{
  assert.deepEqual([medalFor(180,150),medalFor(165,150),medalFor(150,150),medalFor(149.9,150),medalFor(181,150),medalFor(100,0)],[1,2,2,3,0,0])
  assert.equal(medalTime(150,1),180)
  assert.equal(medalTime(150,2),165)
  assert.equal(medalTime(0,1),0)
  const p=fresh()
  assert.deepEqual(names(p.record(stage('s1',{time:178}))),['first','pace1'])
  assert.equal(p.medal('s1'),1)
  assert(p.has('tune',2)&&!p.has('tune',0))
  p.record(stage('s1',{time:160}))
  assert.equal(p.medal('s1'),2)
  p.record(stage('s1',{time:179}))
  assert.equal(p.medal('s1'),2,'a slower run never takes a medal away')
  p.record(stage('s2',{time:149}))
  assert.equal(p.medal('s2'),3)
  assert.equal(p.next(20).find(a=>a.id==='pace3').progress,'2 of 3','a gold counts as a silver')
  assert(names(p.record(stage('s3',{time:165}))).includes('pace3'))
  assert(p.has('tune',0)&&!p.has('tune',1))
  // A record saved before medals existed keeps its golds.
  saved.set('avanti-progress-1',JSON.stringify({paced:['s1','s4']}))
  const old=new Progress()
  assert.deepEqual([old.medal('s1'),old.medal('s4'),old.medal('s2')],[3,3,0])
})
test('A damaged or hand-edited record keeps only known ids and sane values',()=>{
  saved.clear()
  saved.set('avanti-progress-1',JSON.stringify({done:['first','first','hack',7],finished:['s1','zz'],paced:'s1',clean:'yes',place:99,peak:1e9,tour:true}))
  const p=new Progress()
  assert.deepEqual(p.data.done,['first'])
  assert.deepEqual(p.data.finished,['s1'])
  assert.deepEqual(p.data.paced,[])
  assert.equal(p.data.clean,false)
  assert.equal(p.data.place,0)
  assert.equal(p.data.peak,0)
  assert.equal(p.data.tour,true)
  saved.set('avanti-progress-1',JSON.stringify({weather:{s1:[0,0,3,9,'x'],zz:[1],tour:'all'}}))
  assert.deepEqual(new Progress().data.weather,{s1:[0,3]})
  saved.set('avanti-progress-1','not json')
  assert.equal(new Progress().count,0)
  // Offline and studio sessions never read or write the saved record.
  saved.clear()
  const studio=new Progress(true,true)
  assert(studio.has('car',1)&&studio.has('mode','race'))
  assert.equal(studio.count,achievements.length)
  assert.deepEqual(studio.record(stage('s1')),[])
  assert.equal(saved.size,0)
})
test('The Clubsport tune is lighter, stronger and grippier on the same body and top speed',()=>{
  for(let i=0;i<3;i++){
    const a=lineup[i],b=clubsport[i]
    assert(b.weight<a.weight&&b.power>a.power&&b.grip>a.grip)
    assert.equal(b.speed,a.speed)
    assert.equal(b.edge,a.edge)
    assert.match(b.name,/Clubsport$/)
  }
  const s=new Drive()
  s.select(2)
  assert.equal(s.car,lineup[2])
  s.tune=1
  assert.equal(s.car,clubsport[2])
  // It accelerates harder from rest over the same five seconds.
  const run=tune=>{const d=new Drive();d.select(2);d.tune=tune;d.reset(0,'trial');for(let i=0;i<600;i++)d.tick({throttle:1,brake:0,turn:0,hand:0},1/120);return d.d}
  assert(run(1)>run(0)+1,'tuned car covers more ground')
})
test('Sunday drive is earned a sector at a time, across drives and devices, and says how far along it is',()=>{
  const p=fresh()
  assert.equal(p.next(1)[0].id,'first')
  for(const index of [2,3,4,5])assert.deepEqual(names(p.record({kind:'sector',index})),[])
  assert.deepEqual(names(p.record({kind:'sector',index:9})),[])
  assert.deepEqual(names(p.record({kind:'sector',index:3})),[])
  assert.equal(p.next(20).find(a=>a.id==='tourist').progress,'4 of 6')
  // The other two sectors were driven on another device.
  const other=fresh()
  other.record({kind:'sector',index:0});other.record({kind:'sector',index:1})
  const copy=JSON.parse(JSON.stringify(other.data))
  const q=new Progress(true);q.load(JSON.parse(JSON.stringify(p.data)))
  q.merge(copy)
  assert(q.earned('tourist')&&q.has('mode','race'))
  // Nonsense in a saved record is dropped.
  const r=new Progress(true);r.load({sectors:[0,0,'1',7,-1,2.5,5]})
  assert.deepEqual(r.data.sectors,[0,5])
  // The long weather goal is never offered as the next thing to do.
  assert(!fresh().next(40).some(a=>a.id==='weather'))
  assert.deepEqual(new Progress(true,true).next(),[])
})
