// The anonymous steps of a visit, the next stage on the start screen and the smaller copies of the files.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {Visit} from '../src/visit.js'
import {events} from '../server/tally.js'
import {stages,nextStage} from '../src/stages.js'
import {unpacked} from '../src/asset.js'
import {picture} from '../src/surface-images.js'

const seat=(o={})=>({d:0,entry:0,goal:4000,started:true,racing:true,stage:stages[0],...o})
test('A visit is counted in steps the server knows, and each step once',()=>{
  const sent=[],visit=new Visit((...names)=>sent.push(...names.filter(Boolean)))
  visit.loaded(14)
  const s=seat()
  visit.start(s);s.d=1500;visit.leave(s);visit.leave(s)
  s.d=0;visit.start(s);s.d=4000;visit.finish();visit.leave(s)
  visit.start(s);visit.finish()
  assert.deepEqual(sent,['ready','wait20','first','left1','again','done','again'])
  for(const name of sent)assert.ok(events.includes(name),name)
})
test('Free drive counts how far it went, a stage does not',()=>{
  const sent=[],visit=new Visit((...names)=>sent.push(...names.filter(Boolean)))
  const s=seat({racing:false,stage:null,d:8000})
  visit.start(s);s.d=8900;visit.drive(s);s.d=9100;visit.drive(s);visit.drive(s);s.d=12500;visit.drive(s);visit.leave(s)
  assert.deepEqual(sent,['first','free1','free4'])
  s.racing=true;s.d=23999;visit.drive(s)
  assert.equal(sent.length,3)
  for(const name of ['free12','free24','wait10','wait40','waitmore','left0','left2','left3'])assert.ok(events.includes(name),name)
})
test('The start screen offers the first open stage that is not finished',()=>{
  const progress=(open,finished)=>({has:(_,id)=>open.includes(id),data:{finished}})
  assert.equal(nextStage(progress(['s1','s2'],[])).id,'s1')
  assert.equal(nextStage(progress(['s1','s2'],['s1'])).id,'s2')
  assert.equal(nextStage(progress(['s1','s2'],['s1','s2'])).id,'s1','nothing left: the first again')
})
test('Geometry comes from the packed copy, and from the original without one',async()=>{
  const asked=[],get=have=>async name=>{asked.push(name);return name.endsWith('.gz')&&!have?new Response('',{status:404}):new Response(name.endsWith('.gz')?gzipSync('road'):'plain')}
  assert.equal(await (await unpacked('a.bin',get(true))).text(),'road')
  assert.equal(await (await unpacked('a.bin',get(false))).text(),'plain')
  assert.deepEqual(asked,['a.bin.gz','a.bin.gz','a.bin'])
})
test('Pictures come from the small copy for the device, and from the original when it cannot be read',async()=>{
  const asked=[],source=ok=>({loadAsync:async name=>{asked.push(name.split('/').pop());if(!ok&&name.endsWith('.avif'))throw Error('no');return {width:8,height:8}}})
  assert.equal((await picture('slate.png',false,source(true))).half,false)
  assert.equal((await picture('villages.webp',true,source(true))).half,true)
  assert.equal((await picture('villages.webp',true,source(false))).half,false)
  assert.deepEqual(asked,['slate.avif','villages.phone.avif','villages.phone.avif','villages.webp'])
})
