import {json,body,prepare,foreign,limited,slow,day} from './player.js'

// Anonymous counters: how many times a thing happened on a day. No
// player, address or device is stored, so nothing here can be traced to
// a person, and unique visitors cannot be counted.
export const events=['visit','app','touch','drive','trial','race','finish','radio','car0','car1','car2','car6','car7','car8','car9','car10','car11']
const DAYS=90
// Compare without stopping at the first wrong character.
export function same(a,b){
  if(typeof a!=='string'||typeof b!=='string'||a.length!==b.length)return false
  let d=0
  for(let i=0;i<a.length;i++)d|=a.charCodeAt(i)^b.charCodeAt(i)
  return d===0
}
export async function tally(req,env,now=Date.now()){
  try{
    if(req.method!=='POST')return json({error:'method'},405)
    if(foreign(req))return json({error:'closed'},403)
    const db=env?.DB
    if(!db)return json({error:'unavailable'},503)
    let msg
    try{msg=await body(req)}catch{msg=null}
    if(!msg||typeof msg!=='object')return json({error:'request'},400)
    await prepare(db)
    if(msg.op==='view'){
      // The figures are for the owner: the code is a secret set on the server.
      if(!env.STATS_KEY)return json({error:'off'},503)
      // A handful of tries a minute per address: the code cannot be found by guessing.
      if(await limited(req,env,'LIMIT_CODE'))return slow()
      if(!same(msg.key,env.STATS_KEY))return json({error:'closed'},403)
      const rows=await db.prepare('SELECT day,event,n FROM tally WHERE day>=? ORDER BY day DESC,event').bind(day(now-DAYS*864e5)).all()
      return json({days:DAYS,rows:rows.results||rows})
    }
    const list=Array.isArray(msg.events)?[...new Set(msg.events)]:[]
    if(!list.length||list.length>5||!list.every(e=>events.includes(e)))return json({error:'request'},400)
    for(const event of list)await db.prepare(`INSERT INTO tally(day,event,n) VALUES (?,?,1)
      ON CONFLICT(day,event) DO UPDATE SET n=n+1`).bind(day(now),event).run()
    return json({ok:true})
  }catch{return json({error:'unavailable'},503)}
}
