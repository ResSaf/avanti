import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile,stat} from 'node:fs/promises'
import vm from 'node:vm'

const file=name=>new URL('../'+name,import.meta.url)
test('The page can be installed: manifest, icons and the tags an iPhone looks for',async()=>{
  const manifest=JSON.parse(await readFile(file('public/manifest.webmanifest'),'utf8'))
  assert.equal(manifest.short_name,'Avanti!')
  assert.equal(manifest.display,'fullscreen')
  assert.equal(manifest.orientation,'landscape')
  assert.equal(manifest.start_url,'/')
  assert.deepEqual(manifest.icons.map(i=>i.sizes).sort(),['192x192','512x512','512x512'])
  assert(manifest.icons.some(i=>i.purpose==='maskable'))
  for(const icon of manifest.icons){
    const png=await readFile(file('public'+icon.src))
    assert.equal(png.readUInt32BE(0),0x89504e47,icon.src+' is a PNG')
    // Width and height sit in the first chunk.
    assert.equal(png.readUInt32BE(16)+'x'+png.readUInt32BE(20),icon.sizes)
  }
  const touch=await readFile(file('public/icons/apple-touch-icon.png'))
  assert.equal(touch.readUInt32BE(16),180)
  const page=await readFile(file('index.html'),'utf8')
  for(const tag of ['rel="manifest" href="/manifest.webmanifest"','rel="apple-touch-icon"','apple-mobile-web-app-capable','viewport-fit=cover'])
    assert(page.includes(tag),tag)
  assert((await stat(file('public/sw.js'))).size>500)
})

// The worker in a small stand-in for the browser: a network that can be
// switched off, and caches that are plain maps.
async function worker(){
  const stores=new Map(),handlers={},network=new Map()
  let online=true,calls=0
  const open=name=>{
    if(!stores.has(name))stores.set(name,new Map())
    const map=stores.get(name),key=r=>typeof r==='string'?'https://avanti.test'+r:r.url
    return {match:async r=>map.get(key(r)),put:async(r,response)=>{map.set(key(r),response)},
      keys:async()=>[...map.keys()].map(url=>({url})),delete:async r=>map.delete(key(r))}
  }
  const context={URL,Math,
    self:{location:{origin:'https://avanti.test'},clients:{claim:async()=>{}},skipWaiting(){},
      addEventListener:(type,fn)=>{handlers[type]=fn}},
    caches:{open:async name=>open(name),keys:async()=>[...stores.keys()],delete:async name=>stores.delete(name)},
    fetch:async request=>{
      calls++
      if(!online)throw new TypeError('offline')
      const body=network.get(request.url)
      return {status:body==null?404:200,type:'basic',body,clone(){return this}}
    }}
  vm.runInNewContext(await readFile(file('public/sw.js'),'utf8'),context)
  const request=(path,extra={})=>({url:path.startsWith('http')?path:'https://avanti.test'+path,method:'GET',mode:'cors',headers:new Map(),...extra})
  const ask=async r=>{
    let answer
    handlers.fetch({request:r,respondWith(p){answer=p}})
    return answer===undefined?undefined:answer.then(x=>x,e=>e)
  }
  return {stores,handlers,network,request,ask,get calls(){return calls},set online(v){online=v}}
}
test('Online it always asks the network; offline it serves what the game loaded before',async()=>{
  const w=await worker()
  w.network.set('https://avanti.test/models/6.car','model one')
  w.network.set('https://avanti.test/','page one')
  assert.equal((await w.ask(w.request('/models/6.car'))).body,'model one')
  assert.equal((await w.ask(w.request('/',{mode:'navigate'}))).body,'page one')
  // A new release replaces the file. Online, the kept copy is never used.
  w.network.set('https://avanti.test/models/6.car','model two')
  assert.equal((await w.ask(w.request('/models/6.car'))).body,'model two')
  w.online=false
  assert.equal((await w.ask(w.request('/models/6.car'))).body,'model two')
  // Any address of the game opens the kept page, including a challenge link.
  assert.equal((await w.ask(w.request('/?from=home',{mode:'navigate'}))).body,'page one')
  // Something never loaded is simply unavailable.
  assert((await w.ask(w.request('/models/1.car'))) instanceof TypeError)
})
test('Built code is kept by name, and progress, leaderboards and other sites are left alone',async()=>{
  const w=await worker()
  w.network.set('https://avanti.test/assets/index-af9C4ZFI.js','code')
  assert.equal((await w.ask(w.request('/assets/index-af9C4ZFI.js'))).body,'code')
  const before=w.calls
  w.online=false
  assert.equal((await w.ask(w.request('/assets/index-af9C4ZFI.js'))).body,'code')
  assert.equal(w.calls,before,'a named file needs no network')
  for(const r of [w.request('/api/board'),w.request('/api/player',{method:'POST'}),w.request('https://elsewhere.test/x.js'),
    w.request('/sound/track.mp3',{headers:new Map([['range','bytes=0-']])})])
    assert.equal(await w.ask(r),undefined)
  // A missing file is not kept as if it were the file.
  w.online=true
  assert.equal((await w.ask(w.request('/models/9.car'))).status,404)
  w.online=false
  assert((await w.ask(w.request('/models/9.car'))) instanceof TypeError)
})
test('Old stores are cleared when a new worker takes over, and old code does not pile up',async()=>{
  const w=await worker()
  w.stores.set('avanti-old-0',new Map([['x',1]]));w.stores.set('someone-else',new Map())
  let done
  w.handlers.activate({waitUntil(p){done=p}})
  await done
  assert.deepEqual([...w.stores.keys()].sort(),['someone-else'])
  for(let i=0;i<60;i++){
    const path='/assets/part-'+String(i).padStart(8,'0')+'.js'
    w.network.set('https://avanti.test'+path,'c'+i)
    await w.ask(w.request(path))
  }
  const kept=[...w.stores.get('avanti-built-1').keys()]
  assert.equal(kept.length,48)
  assert(kept.at(-1).endsWith('part-00000059.js')&&!kept.some(k=>k.endsWith('part-00000000.js')))
})
