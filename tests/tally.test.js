// The anonymous counter: what the server accepts, stores and shows.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {tally,events} from '../server/tally.js'
import {Tally} from '../src/tally.js'

function scene(t,env={}){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const DB={prepare(sql){
    const query=db.prepare(sql)
    return {bind(...args){return {async first(){return query.get(...args)??null},async run(){return query.run(...args)},async all(){return {results:query.all(...args)}}}}}
  }}
  const url='https://avanti.example'
  const send=async(data,{now=Date.UTC(2026,11,20,12),origin=url,method='POST'}={})=>{
    const r=await tally(new Request(url+'/api/tally',{method,headers:{'Content-Type':'application/json',Origin:origin},body:method==='POST'?JSON.stringify(data):undefined}),{DB,...env},now)
    return {status:r.status,...await r.json()}
  }
  return {db,send}
}

test('Events add to the day’s totals and nothing about the sender is kept',async t=>{
  const {db,send}=scene(t)
  assert.equal((await send({events:['visit','touch']})).status,200)
  assert.equal((await send({events:['visit','drive','car6']})).status,200)
  assert.equal((await send({events:['visit']},{now:Date.UTC(2026,11,21,1)})).status,200)
  assert.deepEqual(db.prepare('SELECT day,event,n FROM tally ORDER BY day,event').all().map(r=>({...r})),[
    {day:'2026-12-20',event:'car6',n:1},{day:'2026-12-20',event:'drive',n:1},{day:'2026-12-20',event:'touch',n:1},
    {day:'2026-12-20',event:'visit',n:2},{day:'2026-12-21',event:'visit',n:1}])
  assert.deepEqual(db.prepare('PRAGMA table_info(tally)').all().map(c=>c.name),['day','event','n'],'only a day, an event name and a count')
})
test('Unknown events, long lists, other sites and other methods are refused',async t=>{
  const {db,send}=scene(t)
  for(const bad of [{events:['hack']},{events:[]},{events:'visit'},{},{events:events.slice(0,6)},{events:['visit','<script>']}])
    assert.equal((await send(bad)).status,400)
  assert.equal((await send({events:['visit']},{origin:'https://elsewhere.example'})).status,403)
  assert.equal((await send(null,{method:'GET'})).status,405)
  assert.equal((await send({events:['visit','visit','visit']})).status,200)
  assert.equal(db.prepare("SELECT n FROM tally WHERE event='visit'").get().n,1,'a repeated name in one message counts once')
})
test('The figures open only with the owner’s code, and not at all until one is set',async t=>{
  const closed=scene(t)
  await closed.send({events:['visit']})
  assert.deepEqual(await closed.send({op:'view',key:'x'}),{status:503,error:'off'})
  const {send}=scene(t,{STATS_KEY:'kanel-bulle-42'})
  await send({events:['trial','car2']})
  await send({events:['visit']},{now:Date.UTC(2026,7,1)})
  for(const key of ['','kanel','kanel-bulle-43',undefined,42])assert.equal((await send({op:'view',key})).status,403)
  const seen=await send({op:'view',key:'kanel-bulle-42'})
  assert.equal(seen.status,200)
  assert.deepEqual(seen.rows.map(r=>r.event),['car2','trial'],'only the last ninety days')
})
test('The game reports quietly: never in the test stage, never an empty message, never an error',async()=>{
  const calls=[],real=globalThis.fetch
  globalThis.fetch=(url,o)=>{calls.push([url,JSON.parse(o.body)]);return Promise.reject(new Error('offline'))}
  try{
    new Tally(true).count('visit')
    const live=new Tally()
    live.count('','')
    live.count('visit','','touch')
    assert.deepEqual(calls,[['/api/tally',{events:['visit','touch']}]])
    assert(calls[0][1].events.every(e=>events.includes(e)))
  }finally{globalThis.fetch=real}
})
