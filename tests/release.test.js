import test from 'node:test'
import assert from 'node:assert/strict'
import {Release,HOME,dated} from '../src/release.js'
import server from '../server/index.js'

const answer=released=>async()=>({ok:true,json:async()=>({released})})

test('The hosted game offers an update only when the server has a later release',async()=>{
  const asked=[]
  const same=new Release(false,{released:1000,origin:HOME,fetcher:async url=>{asked.push(url);return {ok:true,json:async()=>({released:1000})}}})
  assert.equal(await same.check(0),false)
  assert.equal(same.offer,null)
  assert.deepEqual(asked,['/version.json'])
  // Not again within a quarter of an hour.
  await same.check(60e3);assert.equal(asked.length,1)
  await same.check(16*60e3);assert.equal(asked.length,2)
  const behind=new Release(false,{released:1000,origin:HOME,fetcher:answer(2000)})
  assert.equal(await behind.check(0),true)
  assert.deepEqual(behind.offer,['Update now','New version'])
})

test('A downloaded copy asks the hosted game and is pointed to it',async()=>{
  const asked=[]
  const copy=new Release(false,{released:1000,origin:'null',fetcher:async url=>{asked.push(url);return {ok:true,json:async()=>({released:2000})}}})
  assert.equal(await copy.check(0),true)
  assert.deepEqual(asked,[HOME+'/api/version'])
  assert.deepEqual(copy.offer,['New version available','avanti.proximiti.se'])
})

test('No network, a failed answer or an unknown release never claims an update',async()=>{
  const down=new Release(false,{released:1000,origin:HOME,fetcher:async()=>{throw Error('offline')}})
  assert.equal(await down.check(0),false)
  const broken=new Release(false,{released:1000,origin:HOME,fetcher:async()=>({ok:false})})
  assert.equal(await broken.check(0),false)
  let calls=0
  const unknown=new Release(false,{released:0,origin:HOME,fetcher:async()=>{calls++;return {ok:true,json:async()=>({released:9})}}})
  assert.equal(await unknown.check(0),false)
  assert.equal(calls,0)
  const older=new Release(false,{released:3000,origin:'http://127.0.0.1:5173',fetcher:answer(2000)})
  assert.equal(await older.check(0),false)
})

test('The start screen says which release this is and how the question went',async()=>{
  const noon=Date.UTC(2026,11,31,12)/1000,make=fetcher=>new Release(false,{released:noon,version:'1.1.0',origin:HOME,fetcher})
  assert.equal(dated(noon),'31 Dec 2026')
  const same=make(answer(noon))
  assert.deepEqual(same.about,['Version 1.1.0','31 Dec 2026'])
  await same.check(0)
  assert.deepEqual(same.about,['Version 1.1.0','31 Dec 2026','Latest version'])
  const behind=make(async()=>({ok:true,json:async()=>({released:noon+9,version:'1.2.0'})}))
  await behind.check(0)
  assert.equal(behind.about[2],'Update available')
  assert.deepEqual(behind.offer,['Update now','Version 1.2.0'])
  const odd=make(async()=>({ok:true,json:async()=>({released:noon+9,version:'<b>'})}))
  await odd.check(0)
  assert.deepEqual(odd.offer,['Update now','New version'])
  const down=make(async()=>{throw Error('offline')})
  await down.check(0)
  assert.equal(down.about[2],'Could not check for updates')
})

test('The server tells any origin its version and release time and nothing else',async()=>{
  const env={ASSETS:{fetch:async()=>new Response(JSON.stringify({released:1234,version:'1.1.0',other:1}))}}
  const response=await server.fetch(new Request('https://avanti.proximiti.se/api/version'),env)
  assert.equal(response.status,200)
  assert.equal(response.headers.get('Access-Control-Allow-Origin'),'*')
  assert.deepEqual(await response.json(),{released:1234,version:'1.1.0'})
  assert.equal((await server.fetch(new Request('https://avanti.proximiti.se/api/version',{method:'POST'}),env)).status,405)
})
