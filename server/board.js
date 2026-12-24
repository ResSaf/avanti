import {json,digest,body,prepare,foreign,cleanCode,codePattern,limited,slow,spend,DRIVE_BYTES_A_DAY} from './player.js'
import {same} from './tally.js'
import {roads,STEP} from './roads.js'

// Leaderboards. A time is never taken on trust: the player sends the
// recorded drive, and the time on the board is the one read from it after
// the drive has been checked from the first sample to the last.
// The roads themselves (length, sector length, direction along the way) come from server/roads.js,
// which tools/road-tables.mjs writes from the game's own road.
const MAGIC=0x31524153,HEADER=16,SIZE=16,CAP=32768
// Stage id to [first, last] sector line. Mirrors src/stages.js.
export const stages={
  tour:[0,6],s1:[0,1],s2:[1,2],s3:[2,3],s4:[3,4],s5:[4,5],s6:[5,6],
  lakes:[0,2],valley:[2,4],coast:[4,6],climb:[0,4],
  v1:[0,1,'svezia'],v2:[1,2,'svezia'],vannas:[0,2,'svezia'],
  r1:[0,1,'riviera'],r2:[1,2,'riviera'],r3:[2,3,'riviera'],riviera:[0,3,'riviera']
}
const stageCode=id=>id==='tour'?0:stages[id][0]<<4|stages[id][1]
// Each car as the physics sees it, standard and tuned: top speed in km/h, tyre grip, downforce
// per (m/s)² in g, power in hp and weight in kg. Mirrors src/motor.js and src/chassis.js; a test keeps the two in step.
export const cars={
  0:{top:[305,305],grip:[1.08,1.118],aero:.000143,power:[518,539],weight:[1510,1404]},
  1:{top:[335,335],grip:[1.16,1.201],aero:.000196,power:[702,730],weight:[1430,1330]},
  2:{top:[278,278],grip:[.98,1.014],aero:.000089,power:[362,376],weight:[1150,1070]},
  6:{top:[240,275],grip:[1.03,1.085],aero:.000118,power:[449,872],weight:[2190,2190]},
  7:{top:[230,255],grip:[1,1.05],aero:.00008,power:[442,804],weight:[2530,2530]},
  8:{top:[228,228],grip:[1.02,1.056],aero:.00006,power:[325,338],weight:[980,911]},
  9:{top:[318,318],grip:[1.3,1.346],aero:.00027,power:[640,666],weight:[1240,1153]},
  10:{top:[350,380],grip:[1.18,1.22],aero:.00017,power:[1400,1900],weight:[1890,1890]},
  11:{top:[250,270],grip:[1.08,1.12],aero:.00011,power:[520,740],weight:[1560,1560]}
}
// On the snow of the Swedish road the tyres hold a fraction of that: the rally car more than the rest.
export const snow=car=>car===8?.74:.6
// What a car cannot do, each with a generous margin so that a brilliant drive is never turned
// away: exceed its top speed by 15 % (the physics holds it to its top speed), pull away from rest
// or gain speed harder than 3 g, or corner 60 % harder than its tyres and downforce allow at that
// speed, plus 0.4 g for a banked road. Nor can it gain speed faster than its engine's power,
// less the drag that holds it to its top speed, allows at that speed: again with 60 % and
// 0.3 g (a downhill stretch, a tow) to spare.
// A wall or a reset breaks the last two for a moment in an honest drive, so a break is allowed
// when it is over within half a second, and for a small share of the road driven in all. A
// whole corner taken faster than the car can hold lasts longer than that and is refused. The
// share is of distance, not time, so that speed does not make a corner count for less.
const OVER=1.15, LAUNCH=30, HEADSTART=20, GAIN=30, SHARE=.04, MOMENT=6
// Tyre grip on a dry road with the driving aids on, as in src/chassis.js.
const TYRE=1.274*1.065, MARGIN=1.6, BANK=4
// The game records twelve samples a second, fewer on a very long drive.
const RATE=12
function unpack(text){
  if(typeof text!=='string'||text.length>720000||!/^[A-Za-z0-9+/]+=*$/.test(text))return null
  try{return Uint8Array.from(atob(text),c=>c.charCodeAt(0))}catch{return null}
}
function hash(u){
  let h=0x811c9dc5
  for(let i=12;i<u.length;i++)h=Math.imul(h^u[i],0x1000193)
  return h>>>0
}
const turns={}
function turnOf(world){
  if(!turns[world]){
    const raw=atob(roads[world].turn),u=new Uint8Array(raw.length)
    for(let i=0;i<raw.length;i++)u[i]=raw.charCodeAt(i)
    turns[world]=new Float32Array(u.buffer)
  }
  return turns[world]
}
function turnAt(T,d){
  const x=Math.max(0,Math.min(T.length-1.001,d/STEP)),i=Math.floor(x)
  return T[i]+(T[i+1]-T[i])*(x-i)
}
// Returns the drive's time in seconds, or 0 when it is not a complete,
// plausible drive of this stage in this car.
export const driveTime=(u,id,car,tune=1)=>measure(u,id,car,tune)?.time||0
// The same check with its measurements: the hardest cornering and gain of speed kept up for a
// hundredth of the drive, in m/s². Null when the drive is refused.
export function measure(u,id,car,tune=1,strict=true){
  if(!u||u.length<HEADER+2*SIZE||!(id in stages)||!cars[car])return 0
  const v=new DataView(u.buffer,u.byteOffset,u.byteLength)
  const n=v.getUint32(4,true)
  const world=stages[id][2]||'italia'
  const {LENGTH,STAGE}=roads[world]
  if(v.getUint32(0,true)!==MAGIC||n<2||n>CAP||n*SIZE+HEADER!==u.length||v.getUint16(12,true)!==LENGTH)return 0
  if(v.getUint8(14)!==car||v.getUint8(15)!==stageCode(id)||hash(u)!==v.getUint32(8,true))return 0
  const [a,b]=stages[id],from=a*STAGE,to=b*STAGE
  const kind=tune?1:0
  const top=cars[car].top[kind]/3.6*OVER
  const hold=9.81*cars[car].grip[kind]*TYRE*MARGIN*(world==='svezia'?snow(car):1),aero=cars[car].aero
  const thrust=745.7*cars[car].power[kind]/cars[car].weight[kind]*MARGIN,flat=cars[car].top[kind]/3.6
  const at=i=>{
    const o=HEADER+i*SIZE
    return {t:v.getUint32(o,true)*.001,d:(v.getUint16(o+4,true)+v.getUint8(o+6)*65536)*.01,l:v.getInt16(o+7,true)}
  }
  // Farthest a car can be from the line after t seconds from rest.
  const reach=t=>{const full=top/LAUNCH;return t<full?LAUNCH*t*t/2:top*top/(2*LAUNCH)+top*(t-full)}
  const T=turnOf(world)
  // The car's own path over the ground: speed and direction of each step between two samples.
  const steps=[],corners=[],gains=[]
  let last=at(0),moving=0,broken=0,streak=0,longest=0
  if(last.t!==0||last.d!==from)return 0
  for(let i=1;i<n;i++){
    const p=at(i)
    if(p.t<=last.t||p.d>to||p.d<from-60||Math.abs(p.l)>6400)return 0
    // Going back is a recovery. Going forward is bounded by top speed, and near the start by the launch.
    const dt=p.t-last.t,along=p.d-last.d
    if(along>top*dt+2||p.d-from>reach(p.t)+HEADSTART)return 0
    if(dt<=1&&along>0){
      const mid=(p.d+last.d)/2,side=(p.l+last.l)*.0005
      const bend=(turnAt(T,mid+1)-turnAt(T,mid-1))/2
      const forward=along*(1-bend*side),across=(p.l-last.l)*.001
      const speed=Math.hypot(forward,across)/dt
      steps.push({t:(p.t+last.t)/2,run:along,speed,way:turnAt(T,mid)+Math.atan2(across,forward)})
    }else steps.push(null)
    last=p
  }
  if(last.d!==to)return 0
  // A recording holds no more samples than the game writes in that time.
  if(n>Math.ceil(last.t*RATE*1.1)+64)return 0
  // Cornering and gain of speed, each measured over a third of a second so that the rounding of a
  // single sample does not count.
  for(let i=3;i<steps.length;i++){
    const now=steps[i],then=steps[i-3]
    if(!now||!then||!steps[i-1]||!steps[i-2]||now.speed<8||then.speed<8){streak=0;continue}
    const span=now.t-then.t
    moving+=now.run
    const corner=Math.abs(now.way-then.way)/span*(now.speed+then.speed)/2,gain=(now.speed-then.speed)/span
    corners.push(corner);gains.push(gain)
    const pace=(now.speed+then.speed)/2
    if(corner>hold*(1+aero*pace*pace)+BANK||gain>Math.min(GAIN,thrust/pace*Math.max(0,1-.89*(pace/flat)**3)+3)){broken+=now.run;longest=Math.max(longest,++streak)}
    else streak=0
  }
  if(strict&&(longest>=MOMENT||broken>SHARE*Math.max(moving,500)))return 0
  const high=list=>list.length?list.sort((x,y)=>x-y)[Math.floor(list.length*.99)]:0
  return {time:last.t,corner:high(corners),gain:high(gains),share:moving?broken/moving:0}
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
  // The owner can take a run off the boards with the statistics code. A forged time can be made
  // hard, never impossible, so there has to be a way to remove one.
  if(msg.op==='remove'){
    if(typeof msg.id!=='string'||!idPattern.test(msg.id))return json({error:'request'},400)
    if(!env.STATS_KEY)return json({error:'off'},503)
    if(await limited(req,env,'LIMIT_CODE'))return slow()
    if(!same(msg.key,env.STATS_KEY))return json({error:'closed'},403)
    const gone=await db.prepare('DELETE FROM run WHERE id=? RETURNING stage,time').bind(msg.id).first()
    return gone?json({removed:true,stage:gone.stage,time:gone.time}):json({error:'unknown'},404)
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
    if(!player||!cars[msg.car]||![0,1].includes(msg.tune))return json({error:'request'},400)
    if(await limited(req,env,'LIMIT_WRITE'))return slow()
    const time=driveTime(unpack(msg.ghost),msg.stage,msg.car,msg.tune)
    if(!time){
      // Counted, so the owner can see whether honest drives are being turned away.
      await spend(db,now,'guard-refused',1,1e9)
      return json({error:'drive'},422)
    }
    // A slower drive than the one already kept changes nothing and costs nothing.
    const kept=await db.prepare('SELECT time FROM run WHERE stage=? AND player=?').bind(msg.stage,player).first()
    if(kept&&kept.time<=time)return json(await table(db,msg.stage,player))
    if(!await spend(db,now,'guard-drive-bytes',msg.ghost.length,DRIVE_BYTES_A_DAY))return slow()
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
