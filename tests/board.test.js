import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {player} from '../server/player.js'
import {board,driveTime,stages as served} from '../server/board.js'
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
  const post=(handler,path)=>async(data,origin=url)=>{
    const r=await handler(new Request(url+path,{method:'POST',headers:{'Content-Type':'application/json',Origin:origin},body:JSON.stringify(data)}),{DB},clock++)
    return {status:r.status,...await r.json()}
  }
  return {db,profile:post(player,'/api/player'),send:post(board,'/api/board')}
}
// A drive of the stage at a steady speed, as the game records it.
function drive(id,seconds,{car=2,shape=t=>t}={}){
  const stage=id==='tour'?null:stageById(id)
  const s=new Drive();s.select(car);s.reset(0,'trial',stage)
  const from=stage?stageStart(stage):0,to=stage?stageGoal(stage):24000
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
  const good=drive('s2',95)
  assert.equal(driveTime(good,'s2',2),95)
  assert.equal(driveTime(good,'s3',2),0,'another stage')
  assert.equal(driveTime(good,'s2',1),0,'another car')
  assert.equal(driveTime(drive('tour',700),'tour',2),700)
  assert.equal(driveTime(drive('s2',30),'s2',2),0,'faster than any car')
  // A jump along the road in the middle of an otherwise slow run.
  assert.equal(driveTime(drive('s2',95,{shape:x=>x<.5?x*.2:.8+(x-.5)*.4}),'s2',2),0)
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
  let r=await send({op:'submit',stage:'s1',code:a,car:2,tune:0,ghost:pack(drive('s1',100))})
  assert.equal(r.status,200)
  assert.deepEqual(r.mine&&[r.mine.rank,r.mine.time],[1,100])
  r=await send({op:'submit',stage:'s1',code:b,car:2,tune:1,ghost:pack(drive('s1',90))})
  assert.deepEqual([r.mine.rank,r.rows.map(x=>x.time)],[1,[90,100]])
  r=await send({op:'submit',stage:'s1',code:c,car:0,tune:0,ghost:pack(drive('s1',95,{car:0}))})
  assert.equal(r.mine.rank,2)
  // The Corrente is accepted as itself, a car number that does not exist is not.
  const d=(await profile({op:'create',name:'Dino'})).code
  assert.equal((await send({op:'submit',stage:'s4',code:d,car:4,tune:0,ghost:pack(drive('s4',99,{car:2}))})).status,400)
  const e=await send({op:'submit',stage:'s4',code:d,car:6,tune:1,ghost:pack(drive('s4',99,{car:6}))})
  assert.deepEqual([e.status,e.mine.rank,e.rows[0].car,e.rows[0].tune],[200,1,6,1])
  assert.deepEqual(r.rows.map(x=>[x.name,x.time,x.car,x.tune]),[['',90,2,1],['Cleo',95,0,0],['Anna',100,2,0]])
  // A slower run changes nothing. A faster one replaces it and keeps its link.
  const before=r.rows[2].id
  r=await send({op:'submit',stage:'s1',code:a,car:2,tune:0,ghost:pack(drive('s1',120))})
  assert.deepEqual([r.mine.rank,r.mine.time,r.mine.id],[3,100,before])
  r=await send({op:'submit',stage:'s1',code:a,car:2,tune:0,ghost:pack(drive('s1',80))})
  assert.deepEqual([r.mine.rank,r.mine.time,r.mine.id],[1,80,before])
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
  assert.deepEqual((await send({op:'board',stage:'s1'})).rows.map(x=>x.time),[90,95])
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
  assert.equal((await send({op:'submit',stage:'s1',code,car:2,tune:0,ghost:pack(drive('s1',20))})).status,422)
  assert.equal((await send({op:'ghost',id:'short'})).status,400)
  assert.equal((await send({op:'board',stage:'s1'},'https://another.example')).status,403)
  assert.equal((await send({op:'dance',stage:'s1'})).status,400)
  assert.equal(db.prepare('SELECT count(*) AS n FROM run').get().n,0)
})
