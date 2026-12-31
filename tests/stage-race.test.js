import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive,TICK} from '../src/drive.js'
import {StageRace,overall,MAX_GAP} from '../src/stage-race.js'

const totals=(you,first=100)=>({'G. Serra':first,'L. Riva':first+4,'N. Bellini':first+9,'M. Gallo':first+15,'A. Costa':first+18,You:you})
function start(heat,events=[]){
  const s=new Drive((kind,x)=>events.push([kind,x]))
  s.weather=0
  s.reset(0,'race',null,heat)
  return s
}
const go={throttle:1,brake:0,turn:0,hand:0}

test('The next stage starts in overall order, with the overall gaps',()=>{
  const events=[],s=start({leg:2,difficulty:0,totals:totals(106)},events)
  assert.equal(s.goal,12000)
  assert.deepEqual(s.race.order.map(r=>r.name),['G. Serra','L. Riva','You','N. Bellini','M. Gallo','A. Costa'])
  assert.equal(s.d,8000+17.5)
  assert.equal(s.race.place,3)
  // Six seconds behind, less the start from the second row.
  assert(Math.abs(s.race.release-3.4)<1e-9)
  const at=s.d
  for(let t=0;t<3.3;t+=TICK)s.tick(go)
  assert(Math.abs(s.d-at)<.3,'waits on the line')
  assert.equal(s.runTime,0)
  assert(s.traffic[0].d>8060,'the leader is on the way')
  assert(Math.abs(s.traffic[4].d-8000)<.3,'the last car waits')
  for(let t=0;t<3;t+=TICK)s.tick(go)
  assert(s.d>at+5)
  assert.deepEqual(events.filter(e=>e[0]==='count').map(e=>e[1]),[4,3,2,1,0])
})
test('The leader goes at once, and a driver far behind waits five seconds at most',()=>{
  const first=start({leg:1,difficulty:0,totals:totals(98)})
  assert.equal(first.race.release,0)
  assert.equal(first.race.place,1)
  assert.equal(first.d,4035)
  const last=start({leg:1,difficulty:0,totals:totals(120)})
  last.tick(go)
  assert(last.hold<=5&&last.hold>4.9)
  assert(last.traffic[0].d>4150)
  assert(!last.finished&&last.passes===0)
})
test('Times add up, every car gets one, and one bad stage does not end the race',()=>{
  const race=new StageRace(true),heat={leg:1,difficulty:1,totals:totals(110)}
  const s=start(heat)
  s.started=true
  while(s.race.elapsed<s.race.release+60)s.tick({...go,throttle:.02})
  s.d=s.goal-.02;s.vel=30
  s.tick(go)
  assert(s.finished)
  assert(s.race.order.every(r=>r.finishTime>0))
  assert(s.race.order.filter(r=>!r.player).every(r=>r.finishTime>s.race.elapsed&&r.finishTime<s.race.elapsed+140))
  race.finish(heat,s.race)
  assert.equal(race.saved.leg,2)
  assert.equal(race.saved.difficulty,1)
  assert.equal(race.saved.totals.You,100+s.race.player.finishTime)
  const list=overall(race.saved)
  assert.deepEqual(list.map(r=>r.name),s.race.order.map(r=>r.name),'the order stays')
  assert(list.at(-1).gap<=MAX_GAP+.01)
  race.finish({leg:5,difficulty:1,totals:totals(110)},s.race)
  assert.equal(race.saved,null)
})
