import {test} from 'node:test'
import assert from 'node:assert/strict'
import {guide,before,sorted} from '../src/guide.js'
import {Progress,achievements} from '../src/progress.js'
import {allStages} from '../src/stages.js'

globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}}
const item=id=>achievements.find(a=>a.id===id)
const run=(p,...ids)=>{for(const id of ids)p.record({kind:'stage',id,penalty:3,time:900,pace:150,peak:100})}

test('Every achievement explains what to do, and leads to something the player can start or earn first',()=>{
  for(const p of [new Progress(true),(()=>{const p=new Progress(true);run(p,'s1','s2');return p})(),(()=>{const p=new Progress(true);run(p,...allStages.map(s=>s.id));return p})()])
    for(const a of achievements){
      const how=guide(p,a)
      assert(how.steps.length>=2&&how.steps.every(t=>t.length>10&&!/undefined|NaN/.test(t)),a.id)
      assert(!/undefined|NaN/.test(how.note+how.parts.map(x=>x.name)),a.id)
      if(p.earned(a.id))continue
      assert(how.first||how.start,a.id+' leads somewhere')
      if(how.start?.action.startsWith('stage-'))assert(p.has('stage',how.start.action.slice(6)),a.id+' starts an open stage')
      // What has to come first is not earned yet, and the chain ends at something that can be done now.
      let at=a,n=0
      while(before(p,at)){at=before(p,at);assert(!p.earned(at.id));assert(++n<20,a.id+' ends')}
    }
})
test('A new player can do some at once; the rest name what comes first, and nothing is listed twice',()=>{
  const p=new Progress(true),{now,later,done}=sorted(p)
  assert.equal(now.length+later.length+done.length,achievements.length)
  assert.equal(done.length,0)
  assert(now.some(a=>a.id==='first')&&now.some(a=>a.id==='tourist'))
  assert.equal(before(p,item('valley')).id,'clean')
  assert.equal(before(p,item('podium')).id,'tourist')
  assert.equal(before(p,item('snow')).id,'ten')
  run(p,'s1','s2','s3')
  assert.equal(sorted(p).done.length,3)
  assert.equal(before(p,item('six')),null,'the fifth is open')
  run(p,'s5')
  assert.equal(before(p,item('six')).id,'clean','the fourth waits')
  assert.deepEqual(guide(p,item('six')).parts.slice(0,4).map(x=>x.done),[true,true,true,false])
})
test('Free drive names the first sector without a tick',()=>{
  const p=new Progress(true)
  p.record({kind:'sector',index:0});p.record({kind:'sector',index:1})
  assert.deepEqual(guide(p,item('tourist')).start,{action:'sector-2',label:'Start in San Luca'})
})
