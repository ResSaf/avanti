import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {player} from '../server/player.js'
import {Profile,codeText,cleanCode} from '../src/profile.js'
import {Progress,achievements} from '../src/progress.js'
import {StageBook,stageById} from '../src/stages.js'

// A real server handler behind fetch, and one browser store per device.
function world(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const DB={prepare(sql){
    const query=db.prepare(sql)
    return {bind(...args){return {async first(){return query.get(...args)??null},async run(){return query.run(...args)}}}}
  }}
  const net={up:true,calls:0}
  globalThis.fetch=async(path,init)=>{
    net.calls++
    if(!net.up)throw Error('offline')
    return player(new Request('https://avanti.example'+path,{...init,headers:{...init.headers,Origin:'https://avanti.example'}}),{DB})
  }
  function device(){
    const saved=new Map()
    const use=()=>{globalThis.localStorage={getItem:k=>saved.get(k)??null,setItem:(k,v)=>saved.set(k,v),removeItem:k=>saved.delete(k)}}
    use()
    const open=()=>{
      use()
      const app={progress:new Progress(),stages:new StageBook(),prefs:{best:0},saves:0,save(){this.saves++},audio:{cue(){}},menu:{page:'',build(){}}}
      app.profile=new Profile(app)
      return app
    }
    return {saved,use,open}
  }
  return {db,net,device}
}
const stage=(id,extra={})=>({kind:'stage',id,penalty:0,time:200,pace:150,peak:180,...extra})

test('No profile is created until a run has earned something, then progress follows to a new device',async t=>{
  const {db,net,device}=world(t)
  const phone=device()
  const a=phone.open()
  await a.profile.start()
  await a.profile.push()
  assert.equal(a.profile.linked,false)
  assert.equal(db.prepare("SELECT count(*) AS n FROM sqlite_master WHERE name='player'").get().n,0,'nothing was sent')
  a.progress.record(stage('s1'))
  a.stages.submit(stageById('s1'),200)
  await a.profile.push()
  assert.equal(a.profile.linked,true)
  const code=a.profile.code
  assert.match(codeText(code),/^.{4}-.{4}-.{4}$/)
  assert.equal(cleanCode(codeText(code).toLowerCase()),code)
  // The same device after a reload keeps the profile.
  assert.equal(phone.open().profile.code,code)
  // A second device restores with the code and gets everything.
  const laptop=device()
  const b=laptop.open()
  assert.equal(b.progress.count,0)
  Object.assign(globalThis,{document:{getElementById:id=>id==='playerCode'?{value:codeText(code).toLowerCase()}:null}})
  await b.profile.act('restore')
  assert.equal(b.profile.code,code)
  assert.deepEqual(b.progress.data.done.sort(),['clean','first'])
  assert.equal(b.stages.best(stageById('s1')),200)
  assert.match(b.profile.notice,/restored/)
  // Progress earned on each device meets on the server and neither loses anything.
  b.progress.record(stage('s2',{time:140}))
  b.stages.submit(stageById('s1'),180)
  b.prefs.best=900
  await b.profile.push()
  phone.use()
  a.progress.record(stage('s3'))
  await a.profile.push()
  const again=phone.open()
  await again.profile.start()
  assert(['first','clean','three','villages','pace1'].every(id=>again.progress.earned(id)))
  assert.equal(again.stages.best(stageById('s1')),180)
  assert.equal(again.prefs.best,900)
  assert.equal(again.saves,1)
  laptop.use()
  const merged=laptop.open()
  await merged.profile.start()
  assert(merged.progress.earned('three'),'the laptop now has what the phone earned')
  delete globalThis.document
})
test('A name is saved, validated and removable, and a deleted profile is forgotten everywhere',async t=>{
  const {db,device}=world(t)
  const phone=device()
  const a=phone.open()
  const field={playerName:{value:'  Reza  S '},playerCode:{value:''}}
  globalThis.document={getElementById:id=>field[id]??null}
  await a.profile.act('create')
  assert.equal(a.profile.linked,true)
  await a.profile.act('name')
  assert.equal(a.profile.name,'Reza S')
  assert.equal(phone.open().profile.name,'Reza S')
  field.playerName.value='<img>'
  await a.profile.act('name')
  assert.equal(a.profile.name,'Reza S')
  assert.match(a.profile.notice,/2 to 16/)
  assert(!a.profile.page().includes('<img>'))
  assert(a.profile.page().includes(codeText(a.profile.code)))
  // Delete asks twice.
  await a.profile.act('delete')
  assert.equal(a.profile.linked,true)
  assert.match(a.profile.page(),/Delete now/)
  const code=a.profile.code
  a.progress.record(stage('s1'))
  await a.profile.act('deleteNow')
  assert.equal(a.profile.linked,false)
  assert.equal(db.prepare('SELECT count(*) AS n FROM player').get().n,0)
  assert.equal(a.progress.count,2,'progress in the browser is kept')
  // Another device still holding the code forgets it at the next load.
  const laptop=device()
  laptop.saved.set('avanti-player-1',JSON.stringify({code,name:'Reza S'}))
  const b=laptop.open()
  assert.equal(b.profile.linked,true)
  await b.profile.start()
  assert.equal(b.profile.linked,false)
  field.playerCode.value='nonsense'
  await b.profile.act('restore')
  assert.match(b.profile.notice,/12 characters/)
  field.playerCode.value=code
  await b.profile.act('restore')
  assert.match(b.profile.notice,/No profile/)
  delete globalThis.document
})
test('Without a connection the game keeps its local progress and says so only when asked',async t=>{
  const {net,device}=world(t)
  const a=device().open()
  net.up=false
  a.progress.record(stage('s1'))
  await a.profile.push()
  assert.equal(a.profile.linked,false)
  assert.equal(a.progress.count,2)
  globalThis.document={getElementById:()=>null}
  await a.profile.act('create')
  assert.match(a.profile.notice,/could not be reached/)
  net.up=true
  await a.profile.push()
  assert.equal(a.profile.linked,true)
  // Studio sessions never touch the network or storage.
  const calls=net.calls
  const studio=new Profile({progress:new Progress(true,true),stages:new StageBook(true),prefs:{best:0}},true)
  await studio.start();await studio.push()
  assert.equal(net.calls,calls)
  delete globalThis.document
})
test('Merging records keeps the union, the better place and re-checks achievements',()=>{
  globalThis.localStorage={getItem:()=>null,setItem(){},removeItem(){}}
  const a=new Progress(),b=new Progress()
  a.record(stage('s1'));a.record({kind:'race',place:4})
  b.record(stage('s2',{penalty:3,weather:2}));b.record(stage('s3',{penalty:3}));b.record({kind:'race',place:2})
  assert.equal(a.earned('three'),false)
  a.merge(b.data)
  assert.deepEqual(a.data.finished.sort(),['s1','s2','s3'])
  assert.equal(a.data.place,2)
  assert.deepEqual(a.data.weather,{s2:[2]})
  assert(a.earned('three')&&a.earned('podium')&&a.earned('villages'))
  a.merge({done:['hack'],finished:'x',place:-1})
  assert.equal(a.data.place,2)
  assert.equal(a.count,[...new Set(a.data.done)].length)
  assert(a.data.done.every(id=>achievements.some(x=>x.id===id)))
  const book=new StageBook()
  book.submit(stageById('s1'),100)
  book.merge({s1:120,s2:90,zz:5,s3:-1})
  assert.deepEqual(book.times,{s1:100,s2:90})
  book.merge(null)
})
