import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {player} from '../server/player.js'
import {readFileSync} from 'node:fs'
import {board,driveTime,measure,cars,snow,stages as served} from '../server/board.js'
import {tally} from '../server/tally.js'
import {PROFILES_A_DAY,DRIVE_BYTES_A_DAY} from '../server/player.js'
import {roads} from '../server/roads.js'
import {lineup,clubsport,garage} from '../src/motor.js'
import {setup} from '../src/chassis.js'
import {heading,LENGTH,STAGE} from '../src/route.js'
import {plan} from './plausible.js'
import {Drive} from '../src/drive.js'
import {Recorder} from '../src/trial.js'
import {stages,allStages,stageById,stageStart,stageGoal,stageLength} from '../src/stages.js'

function scene(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const DB={prepare(sql){
    const query=db.prepare(sql)
    return {bind(...args){return {async first(){return query.get(...args)??null},async run(){return query.run(...args)},async all(){return {results:query.all(...args)}}}}}
  }}
  const url='https://avanti.example'
  let clock=1800000000000
  const env={DB}
  const post=(handler,path)=>async(data,origin=url)=>{
    const r=await handler(new Request(url+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(data)}),env,clock++)
    return {status:r.status,...await r.json()}
  }
  return {db,env,profile:post(player,'/api/player'),send:post(board,'/api/board'),count:post(tally,'/api/tally')}
}
// A drive of the stage as the game records it. Without a shape it is one a car could make: away
// from rest, slower through each corner. With a shape it follows that curve of distance over time,
// whatever the road does, which is how a made-up drive looks.
function drive(id,seconds,{car=2,shape}={}){
  const stage=id==='tour'?null:stageById(id)
  const s=new Drive();s.select(car);s.reset(0,'trial',stage)
  const from=stage?stageStart(stage):0,to=stage?stageGoal(stage):24000
  if(!shape){
    const real=plan(from,to)
    assert(seconds>=real.total,'the test asks for a drive faster than its own plan: '+real.total.toFixed(1)+' s')
    shape=x=>real.at(x*real.total)/(to-from)
  }
  const recorder=new Recorder(s)
  s.started=true
  for(let t=.5;t<seconds;t+=.5){Object.assign(s,{d:from+(to-from)*shape(t/seconds),runTime:t});recorder.tick(s)}
  Object.assign(s,{d:to,runTime:seconds,finished:true});recorder.tick(s)
  return recorder.bytes(car)
}
const pack=bytes=>Buffer.from(bytes).toString('base64')

test('The server knows the same stages as the game',()=>{
  assert.deepEqual(Object.keys(served).sort(),['tour',...allStages.map(s=>s.id)].sort())
  // A stage on the Swedish road also names its road, so its drives are measured against that length.
  for(const stage of allStages)assert.deepEqual(served[stage.id],stage.world!=='italia'?[stage.from,stage.to,stage.world]:[stage.from,stage.to])
  assert.deepEqual(served.tour,[0,6])
})
test('Only a complete, plausible drive of the right stage and car gives a time',()=>{
  const good=drive('s2',135)
  assert.equal(driveTime(good,'s2',2),135)
  assert.equal(driveTime(good,'s3',2),0,'another stage')
  assert.equal(driveTime(good,'s2',1),0,'another car')
  assert.equal(driveTime(drive('tour',700),'tour',2),700)
  assert.equal(driveTime(drive('s2',30,{shape:x=>x}),'s2',2),0,'faster than any car')
  // A jump along the road in the middle of an otherwise slow run.
  assert.equal(driveTime(drive('s2',135,{shape:x=>x<.5?x*.2:.8+(x-.5)*.4}),'s2',2),0)
  const cut=good.slice(0,good.length-16)
  assert.equal(driveTime(cut,'s2',2),0,'does not reach the goal')
  const edited=good.slice();edited[40]^=1
  assert.equal(driveTime(edited,'s2',2),0,'changed after recording')
  assert.equal(driveTime(null,'s2',2),0)
  assert.equal(driveTime(good,'nowhere',2),0)
})
test('Runs are ranked, a player keeps only the faster one and names come from the profile',async t=>{
  const {send,profile}=scene(t)
  const a=(await profile({op:'create',name:'Anna'})).code
  const b=(await profile({op:'create'})).code
  const c=(await profile({op:'create',name:'Cleo'})).code
  assert.equal((await send({op:'board',stage:'s1'})).rows.length,0)
  let r=await send({op:'submit',stage:'s1',code:a,car:2,tune:0,ghost:pack(drive('s1',140))})
  assert.equal(r.status,200)
  assert.deepEqual(r.mine&&[r.mine.rank,r.mine.time],[1,140])
  r=await send({op:'submit',stage:'s1',code:b,car:2,tune:1,ghost:pack(drive('s1',130))})
  assert.deepEqual([r.mine.rank,r.rows.map(x=>x.time)],[1,[130,140]])
  r=await send({op:'submit',stage:'s1',code:c,car:0,tune:0,ghost:pack(drive('s1',135,{car:0}))})
  assert.equal(r.mine.rank,2)
  // The Corrente is accepted as itself, a car number that does not exist is not.
  const d=(await profile({op:'create',name:'Dino'})).code
  assert.equal((await send({op:'submit',stage:'s4',code:d,car:4,tune:0,ghost:pack(drive('s4',139,{car:2}))})).status,400)
  const e=await send({op:'submit',stage:'s4',code:d,car:6,tune:1,ghost:pack(drive('s4',139,{car:6}))})
  assert.deepEqual([e.status,e.mine.rank,e.rows[0].car,e.rows[0].tune],[200,1,6,1])
  assert.deepEqual(r.rows.map(x=>[x.name,x.time,x.car,x.tune]),[['',130,2,1],['Cleo',135,0,0],['Anna',140,2,0]])
  // A slower run changes nothing. A faster one replaces it and keeps its link.
  const before=r.rows[2].id
  r=await send({op:'submit',stage:'s1',code:a,car:2,tune:0,ghost:pack(drive('s1',160))})
  assert.deepEqual([r.mine.rank,r.mine.time,r.mine.id],[3,140,before])
  r=await send({op:'submit',stage:'s1',code:a,car:2,tune:0,ghost:pack(drive('s1',120))})
  assert.deepEqual([r.mine.rank,r.mine.time,r.mine.id],[1,120,before])
  assert.equal(r.rows.length,3)
  // Other stages have their own boards. Anyone may read one.
  assert.equal((await send({op:'board',stage:'s2'})).rows.length,0)
  const open=await send({op:'board',stage:'s1'})
  assert.equal(open.mine,null)
  assert.equal(open.rows[0].name,'Anna')
  // Renaming shows at once. Deleting the profile removes its runs.
  await profile({op:'name',code:a,name:'Anna B'})
  assert.equal((await send({op:'board',stage:'s1'})).rows[0].name,'Anna B')
  await profile({op:'delete',code:a})
  assert.deepEqual((await send({op:'board',stage:'s1'})).rows.map(x=>x.time),[130,135])
  assert.equal((await send({op:'ghost',id:before})).status,404)
})
test('A shared run gives its drive back unchanged, without anything that identifies the player',async t=>{
  const {db,send,profile}=scene(t)
  const code=(await profile({op:'create',name:'Reza'})).code
  const bytes=drive('coast',300)
  const {mine}=await send({op:'submit',stage:'coast',code,car:2,tune:0,ghost:pack(bytes)})
  assert.match(mine.id,/^[A-Za-z0-9_-]{12}$/)
  const shared=await send({op:'ghost',id:mine.id})
  assert.deepEqual([shared.stage,shared.name,shared.time,shared.car],['coast','Reza',300,2])
  assert.deepEqual(new Uint8Array(Buffer.from(shared.ghost,'base64')),bytes)
  assert(!JSON.stringify(shared).includes(code))
  assert(!JSON.stringify(db.prepare('SELECT * FROM run').all()).includes(code))
  assert(!('player' in shared))
})
test('Bad submissions and requests are refused',async t=>{
  const {db,send,profile}=scene(t)
  const code=(await profile({op:'create'})).code
  const ghost=pack(drive('s1',100))
  assert.equal((await send({op:'submit',stage:'s1',car:2,tune:0,ghost})).status,400,'no profile')
  assert.equal((await send({op:'submit',stage:'s1',code:'AAAAAAAAAAAA',car:2,tune:0,ghost})).status,404)
  assert.equal((await send({op:'submit',stage:'s1',code,car:12,tune:0,ghost})).status,400)
  assert.equal((await send({op:'submit',stage:'s1',code,car:2,tune:2,ghost})).status,400)
  assert.equal((await send({op:'submit',stage:'zz',code,car:2,tune:0,ghost})).status,400)
  assert.equal((await send({op:'submit',stage:'s2',code,car:2,tune:0,ghost})).status,422)
  assert.equal((await send({op:'submit',stage:'s1',code,car:2,tune:0,ghost:'not base64!'})).status,422)
  assert.equal((await send({op:'submit',stage:'s1',code,car:2,tune:0,ghost:pack(drive('s1',20,{shape:x=>x}))})).status,422)
  assert.equal((await send({op:'ghost',id:'short'})).status,400)
  assert.equal((await send({op:'board',stage:'s1'},'https://another.example')).status,403)
  assert.equal((await send({op:'dance',stage:'s1'})).status,400)
  assert.equal(db.prepare('SELECT count(*) AS n FROM run').get().n,0)
})

// ---- Protection of the server: what a drive may look like, how often it may be asked, how much it keeps.
function restamp(bytes,code){
  const u=new Uint8Array(bytes);u[15]=code
  let h=0x811c9dc5
  for(let i=12;i<u.length;i++)h=Math.imul(h^u[i],0x1000193)
  new DataView(u.buffer).setUint32(8,h>>>0,true)
  return u
}
test('The server measures drives against the same cars and roads as the game',()=>{
  assert.deepEqual(Object.keys(cars).map(Number).sort((a,b)=>a-b),[...garage].sort((a,b)=>a-b))
  for(const id of garage){
    assert.deepEqual(cars[id].top,[lineup[id].speed,clubsport[id].speed],lineup[id].name+' top speed')
    assert.deepEqual(cars[id].grip,[lineup[id].grip,clubsport[id].grip],lineup[id].name+' grip')
    assert.equal(cars[id].aero,setup[id].aero,lineup[id].name+' downforce')
    assert.deepEqual(cars[id].power,[lineup[id].power,clubsport[id].power],lineup[id].name+' power')
    assert.deepEqual(cars[id].weight,[lineup[id].weight,clubsport[id].weight],lineup[id].name+' weight')
    assert.equal(snow(id),lineup[id].snow??.6,lineup[id].name+' on snow')
  }
  // The road table the server carries is this road: rebuild it with tools/road-tables.mjs after a change.
  assert.deepEqual([roads.italia.LENGTH,roads.italia.STAGE],[LENGTH,STAGE])
  const table=new Float32Array(new Uint8Array(Buffer.from(roads.italia.turn,'base64')).buffer)
  assert.equal(table.length,LENGTH/2+1)
  for(const d of [0,1234,8000,15998,24000])assert(Math.abs(table[d/2]-heading(d))<1e-5,'direction at '+d+' m')
  assert.deepEqual([roads.svezia.LENGTH,roads.riviera.LENGTH],[10400,12000])
})
test('The pace car\'s own recorded drives pass on all three roads, far inside the limits',()=>{
  for(const [file,id,car,code] of [['pace.bin','tour',0,0],['pace-svezia.bin','vannas',8,2],['pace-riviera.bin','riviera',2,3]]){
    const u=restamp(readFileSync(new URL('../public/models/'+file,import.meta.url)),code)
    const m=measure(u,id,car,0)
    assert(m&&m.time>300,file+' is accepted')
    assert.equal(m.share,0,file+' never breaks a limit')
    assert(m.corner<12&&m.gain<9,file+' corners and gains speed like a car: '+m.corner.toFixed(1)+', '+m.gain.toFixed(1)+' m/s²')
  }
})
test('A drive made up at a desk is refused: steady down the middle, flat out from the line, or padded',()=>{
  // Before these checks a steady 360 km/h was accepted. Now the corners count.
  for(const seconds of [40,60,80])assert.equal(driveTime(drive('s2',seconds,{shape:x=>x}),'s2',2),0,'s2 in '+seconds+' s without slowing for a corner')
  // Every car is held to its own top speed, not to one figure for all of them.
  assert.equal(driveTime(drive('s1',140),'s1',10,1),0,'recorded as another car')
  assert(driveTime(drive('s1',140,{car:10}),'s1',10,1)>0)
  // Up to speed in a few seconds: more than the Strale's 362 hp can do. The plan in the tests takes 5 m/s².
  const eager=plan(0,4000,{up:14})
  const quick=(()=>{const s=new Drive();s.select(2);s.reset(0,'trial',stageById('s1'));const r=new Recorder(s);s.started=true
    for(let t=1/12;t<eager.total;t+=1/12){Object.assign(s,{d:eager.at(t),runTime:t});r.tick(s)}
    Object.assign(s,{d:4000,runTime:eager.total,finished:true});r.tick(s);return r.bytes(2)})()
  assert.equal(driveTime(quick,'s1',2),0,'gains speed faster than its engine allows')
  // At full speed from the first sample: no car leaves the line like that.
  assert.equal(driveTime(drive('s1',140,{shape:x=>Math.min(1,x*1.6)}),'s1',2),0)
  // More samples than the game writes in that time are padding to fill the database.
  const real=plan(0,4000),s=new Drive();s.select(2);s.reset(0,'trial',stageById('s1'))
  const recorder=new Recorder(s);s.started=true;recorder.step=1/60
  for(let t=1/60;t<140;t+=1/60){Object.assign(s,{d:real.at(t*real.total/140),runTime:t});recorder.next=0;recorder.tick(s)}
  Object.assign(s,{d:4000,runTime:140,finished:true});recorder.tick(s)
  assert.equal(driveTime(recorder.bytes(2),'s1',2),0,'five times the sample rate')
})
test('An address that asks too often is told to wait, and a deployment without the limiter still works',async t=>{
  const {env,profile,send,count}=scene(t)
  assert.equal((await profile({op:'create'})).status,200,'no limiter configured')
  const seen=[]
  const limiter=most=>{let n=0;return {async limit({key}){seen.push(key);return {success:++n<=most}}}}
  env.LIMIT_WRITE=limiter(2);env.LIMIT_CODE=limiter(1);env.STATS_KEY='a long code nobody guesses'
  const made=await profile({op:'create'})
  assert.equal((await profile({op:'create'})).status,200)
  const third=await profile({op:'create'})
  assert.deepEqual([third.status,third.error],[429,'slow'])
  // Reading and saving an existing profile is not rationed with the writes that create things.
  assert.equal((await profile({op:'load',code:made.code})).status,200)
  assert.equal((await send({op:'submit',stage:'s1',code:made.code,car:2,tune:0,ghost:pack(drive('s1',140))})).status,429)
  // Guessing the owner's code: one try a minute here, then a wait, right code or wrong.
  assert.equal((await count({op:'view',key:'wrong'})).status,403)
  assert.equal((await count({op:'view',key:env.STATS_KEY})).status,429)
  assert(seen.every(key=>key==='unknown'),'the key is the caller\'s address, which a test has none of')
})
test('A day\'s allowance stops the database from being filled from many addresses',async t=>{
  const {db,profile,send}=scene(t)
  const me=(await profile({op:'create'})).code
  const day=new Date(1800000000000).toISOString().slice(0,10)
  const used=event=>db.prepare('SELECT n FROM tally WHERE day=? AND event=?').get(day,event)?.n??0
  assert.equal(used('guard-profiles'),1)
  db.prepare('UPDATE tally SET n=? WHERE event=?').run(PROFILES_A_DAY,'guard-profiles')
  assert.equal((await profile({op:'create'})).status,429,'no more new profiles today')
  assert.equal(db.prepare('SELECT count(*) AS n FROM player').get().n,1)
  // Drives count by their size. One that is not an improvement costs nothing.
  const ghost=pack(drive('s1',140))
  assert.equal((await send({op:'submit',stage:'s1',code:me,car:2,tune:0,ghost})).status,200)
  assert.equal(used('guard-drive-bytes'),ghost.length)
  assert.equal((await send({op:'submit',stage:'s1',code:me,car:2,tune:0,ghost:pack(drive('s1',150))})).status,200)
  assert.equal(used('guard-drive-bytes'),ghost.length)
  db.prepare('UPDATE tally SET n=? WHERE event=?').run(DRIVE_BYTES_A_DAY-10,'guard-drive-bytes')
  const better=await send({op:'submit',stage:'s1',code:me,car:2,tune:0,ghost:pack(drive('s1',130))})
  assert.equal(better.status,429)
  assert.equal((await send({op:'board',stage:'s1'})).rows[0].time,140,'the board is unchanged')
  // A refused drive is counted for the owner to see.
  assert.equal((await send({op:'submit',stage:'s1',code:me,car:2,tune:0,ghost:pack(drive('s1',40,{shape:x=>x}))})).status,422)
  assert.equal(used('guard-refused'),1)
})
test('The owner can take a run off the board with the statistics code, and nobody else can',async t=>{
  const {env,profile,send}=scene(t)
  const code=(await profile({op:'create',name:'Fake'})).code
  const {mine}=await send({op:'submit',stage:'s1',code,car:2,tune:0,ghost:pack(drive('s1',140))})
  assert.equal((await send({op:'remove',id:mine.id,key:'x'})).status,503,'no code set on the server')
  env.STATS_KEY='a long code nobody guesses'
  assert.equal((await send({op:'remove',id:mine.id,key:'a wrong code'})).status,403)
  assert.equal((await send({op:'remove',id:mine.id})).status,403)
  assert.equal((await send({op:'board',stage:'s1'})).rows.length,1)
  const gone=await send({op:'remove',id:mine.id,key:env.STATS_KEY})
  assert.deepEqual([gone.status,gone.removed,gone.stage,gone.time],[200,true,'s1',140])
  assert.equal((await send({op:'board',stage:'s1'})).rows.length,0)
  assert.equal((await send({op:'remove',id:mine.id,key:env.STATS_KEY})).status,404)
  // The player and the saved progress are untouched: only the run is gone.
  assert.equal((await profile({op:'load',code})).status,200)
})
test('Every server call passes one general limit first',async()=>{
  const {default:worker}=await import('../server/index.js')
  let n=0
  const env={LIMIT_API:{async limit(){return {success:++n<=1}}},ASSETS:{fetch:async()=>new Response('{"released":5}')}}
  const ask=path=>worker.fetch(new Request('https://avanti.example'+path),env)
  assert.equal((await ask('/api/version')).status,200)
  const second=await ask('/api/version')
  assert.deepEqual([second.status,second.headers.get('Retry-After')],[429,'60'])
  // The game's own files are not counted.
  assert.equal((await ask('/models/2.car')).status,200)
})
