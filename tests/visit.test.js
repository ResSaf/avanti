// The anonymous steps of a visit, the next stage on the start screen and the places that load later.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {gzipSync} from 'node:zlib'
import {Visit} from '../src/visit.js'
import {events} from '../server/tally.js'
import {stages,nextStage} from '../src/stages.js'
import {Later,places,needed,lead} from '../src/later.js'
import {tunnels,towns} from '../src/route.js'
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
test('A drive waits for a place only on the stretches where it stands',()=>{
  const later=new Later({tunnels(){},villages(){}},()=>{})
  assert.equal(later.missing(0),null,'the starting line needs nothing that comes later')
  assert.equal(later.missing(tunnels[0][0]-lead).key,'tunnels')
  assert.equal(later.missing(towns[2][0]).key,tunnels.some(([a,b])=>towns[2][0]>=a-lead&&towns[2][0]<=b)?'tunnels':'villages')
  assert.equal(needed(places.find(p=>p.key==='forte'),3000),false,'the island is only a view')
  assert.ok(later.stand('villages'));assert.equal(later.stand('stella'),null,'no loader, no stand-in')
})
test('Places arrive one by one, the one under the car first, and a failed one is tried again',async()=>{
  const order=[];let falls=1
  const load=key=>async()=>{if(key==='villages'&&falls-->0)throw Error('offline');return {root:{key}}}
  const later=new Later({tunnels:load('tunnels'),villages:load('villages'),stella:load('stella')},key=>order.push(key))
  const warn=console.warn;console.warn=()=>{}
  await later.run({r:null},()=>23900);console.warn=warn
  assert.equal(order.length,3);assert.equal(order[0],'stella')
  assert.equal(later.missing(23900),null)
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
