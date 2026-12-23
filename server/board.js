import {json,digest,body,prepare,foreign,cleanCode,codePattern} from './player.js'

// Leaderboards. A time is never taken on trust: the player sends the
// recorded drive, and the time on the board is the one read from it after
// the drive has been checked from the first sample to the last.
// Two roads: the Italian pass and the Vännäs special stage. Mirrors src/route.js.
const roads={italia:{LENGTH:24000,STAGE:4000},svezia:{LENGTH:10400,STAGE:5200},riviera:{LENGTH:12000,STAGE:4000}}
const MAGIC=0x31524153,HEADER=16,SIZE=16,CAP=32768
// Stage id to [first, last] sector line. Mirrors src/stages.js.
export const stages={
  tour:[0,6],s1:[0,1],s2:[1,2],s3:[2,3],s4:[3,4],s5:[4,5],s6:[5,6],
  lakes:[0,2],valley:[2,4],coast:[4,6],climb:[0,4],
  v1:[0,1,'svezia'],v2:[1,2,'svezia'],vannas:[0,2,'svezia'],
  r1:[0,1,'riviera'],r2:[1,2,'riviera'],r3:[2,3,'riviera'],riviera:[0,3,'riviera']
}
const stageCode=id=>id==='tour'?0:stages[id][0]<<4|stages[id][1]
// No car in the game exceeds 335 km/h. Anything faster between two
// samples, or a whole run averaging more than that, was not driven.
const TOP=100
function unpack(text){
  if(typeof text!=='string'||text.length>720000||!/^[A-Za-z0-9+/]+=*$/.test(text))return null
  try{return Uint8Array.from(atob(text),c=>c.charCodeAt(0))}catch{return null}
}
function hash(u){
  let h=0x811c9dc5
  for(let i=12;i<u.length;i++)h=Math.imul(h^u[i],0x1000193)
  return h>>>0
}
// Returns the drive's time in seconds, or 0 when it is not a complete,
// plausible drive of this stage.
export function driveTime(u,id,car){
  if(!u||u.length<HEADER+2*SIZE||!(id in stages))return 0
  const v=new DataView(u.buffer,u.byteOffset,u.byteLength)
  const n=v.getUint32(4,true)
  const {LENGTH,STAGE}=roads[stages[id][2]||'italia']
  if(v.getUint32(0,true)!==MAGIC||n<2||n>CAP||n*SIZE+HEADER!==u.length||v.getUint16(12,true)!==LENGTH)return 0
  if(v.getUint8(14)!==car||v.getUint8(15)!==stageCode(id)||hash(u)!==v.getUint32(8,true))return 0
  const [a,b]=stages[id],from=a*STAGE,to=b*STAGE
  const at=i=>{
    const o=HEADER+i*SIZE
    return {t:v.getUint32(o,true)*.001,d:(v.getUint16(o+4,true)+v.getUint8(o+6)*65536)*.01,l:v.getInt16(o+7,true)}
  }
  let last=at(0)
  if(last.t!==0||last.d!==from)return 0
  for(let i=1;i<n;i++){
    const p=at(i)
    if(p.t<=last.t||p.d>to||p.d<from-60||Math.abs(p.l)>6400)return 0
    // Going back is a recovery. Going forward is bounded by top speed.
    if(p.d-last.d>TOP*(p.t-last.t)+2)return 0
    last=p
  }
  if(last.d!==to||last.t<(to-from)/TOP)return 0
  return last.t
}
const runId=()=>{
  const bytes=crypto.getRandomValues(new Uint8Array(9))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_')
}
const idPattern=/^[A-Za-z0-9_-]{12}$/
const shown=row=>({id:row.id,name:row.name||'',time:row.time,car:row.car,tune:row.tune})
async function table(db,stage,player){
  const top=await db.prepare(`SELECT run.id,run.time,run.car,run.tune,player.name FROM run
    JOIN player ON player.id=run.player WHERE run.stage=? ORDER BY run.time,run.at LIMIT 20`).bind(stage).all()
  const out={stage,rows:(top.results||top).map(shown),mine:null}
  if(player){
    const mine=await db.prepare('SELECT id,time FROM run WHERE stage=? AND player=?').bind(stage,player).first()
    if(mine){
      const ahead=await db.prepare('SELECT count(*) AS n FROM run WHERE stage=? AND time<?').bind(stage,mine.time).first()
      out.mine={id:mine.id,time:mine.time,rank:ahead.n+1}
    }
  }
  return out
}
async function route(req,env,now){
  if(req.method!=='POST')return json({error:'method'},405)
  if(foreign(req))return json({error:'closed'},403)
  if(!env.DB)return json({error:'offline'},503)
  let msg
  try{msg=await body(req,786432)}catch{return json({error:'request'},400)}
  if(!msg||typeof msg.op!=='string')return json({error:'request'},400)
  const db=env.DB
  await prepare(db)
  if(msg.op==='ghost'){
    if(typeof msg.id!=='string'||!idPattern.test(msg.id))return json({error:'request'},400)
    const row=await db.prepare(`SELECT run.id,run.stage,run.time,run.car,run.tune,run.ghost,player.name FROM run
      JOIN player ON player.id=run.player WHERE run.id=?`).bind(msg.id).first()
    return row?json({...shown(row),stage:row.stage,ghost:row.ghost}):json({error:'unknown'},404)
  }
  if(typeof msg.stage!=='string'||!(msg.stage in stages))return json({error:'request'},400)
  let player=null
  if(msg.code!==undefined){
    const code=cleanCode(msg.code)
    if(!codePattern.test(code))return json({error:'request'},400)
    player=await digest('player/'+code)
    if(!await db.prepare('SELECT id FROM player WHERE id=?').bind(player).first())return json({error:'unknown'},404)
  }
  if(msg.op==='board')return json(await table(db,msg.stage,player))
  if(msg.op==='submit'){
    if(!player||![0,1,2,6,7,8,9,10,11].includes(msg.car)||![0,1].includes(msg.tune))return json({error:'request'},400)
    const time=driveTime(unpack(msg.ghost),msg.stage,msg.car)
    if(!time)return json({error:'drive'},422)
    // Keep one run per player and stage, and only ever the faster one.
    await db.prepare(`INSERT INTO run(id,stage,player,time,car,tune,at,ghost) VALUES (?,?,?,?,?,?,?,?)
      ON CONFLICT(stage,player) DO UPDATE SET time=excluded.time,car=excluded.car,tune=excluded.tune,at=excluded.at,ghost=excluded.ghost
      WHERE excluded.time<run.time`).bind(runId(),msg.stage,player,time,msg.car,msg.tune,now,msg.ghost).run()
    return json(await table(db,msg.stage,player))
  }
  return json({error:'request'},400)
}
export async function board(request,env,now=Date.now()){
  try{return await route(request,env,now)}
  catch{return json({error:'unavailable'},503)}
}
