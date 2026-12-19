// Anonymous player profiles: cloud-saved progress and an optional name.
// No login, e-mail or address is stored. A profile is reached only with
// its recovery code, and the database keeps a hash of that code, never
// the code itself.
const ALPHABET='ABCDEFGHJKMNPQRSTVWXYZ23456789'
const codePattern=/^[A-HJKMNP-TV-Z2-9]{12}$/
const MAX_DATA=8192
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{
  status,headers:{'Content-Type':'application/json;charset=utf-8','Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}
})
const utf=new TextEncoder()
async function digest(key){
  const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',utf.encode(key)))
  let t=''
  for(const n of hash)t+=n.toString(16).padStart(2,'0')
  return t
}
export const cleanCode=s=>typeof s==='string'?s.toUpperCase().replace(/[^A-Z0-9]/g,''):''
// Two to sixteen letters, digits, spaces, dots, dashes or underscores.
// An empty string clears the name. Anything else is refused as null.
export function cleanName(s){
  if(typeof s!=='string')return null
  const t=s.normalize('NFKC').replace(/\s+/g,' ').trim()
  if(!t)return ''
  return /^[\p{L}\p{N} ._-]{2,16}$/u.test(t)?t:null
}
function newCode(){
  let code=''
  while(code.length<12){
    const bytes=crypto.getRandomValues(new Uint8Array(24))
    // Reject the top of the byte range so every character is equally likely.
    for(const b of bytes)if(b<240&&code.length<12)code+=ALPHABET[b%30]
  }
  return code
}
// The saved document is opaque to the server: a JSON object of bounded size.
function cleanData(data){
  if(!data||typeof data!=='object'||Array.isArray(data))return null
  const text=JSON.stringify(data)
  return text.length<=MAX_DATA?text:null
}
async function body(req){
  if(!/^application\/json(?:\s*;|$)/i.test(req.headers.get('Content-Type')||''))return
  const max=12288
  if(+req.headers.get('Content-Length')>max||!req.body)return
  const reader=req.body.getReader(),bytes=new Uint8Array(max)
  let n=0
  for(;;){
    const {value,done}=await reader.read()
    if(done)break
    if(value.length>max-n){await reader.cancel();return}
    bytes.set(value,n);n+=value.length
  }
  return JSON.parse(new TextDecoder().decode(bytes.subarray(0,n)))
}
// The table is created on first use, so a new deployment needs no
// separate migration step.
const ready=new WeakMap()
function prepare(db){
  if(!ready.has(db))ready.set(db,db.prepare(`CREATE TABLE IF NOT EXISTS player (
    id TEXT PRIMARY KEY, name TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '{}',
    created INTEGER NOT NULL, updated INTEGER NOT NULL)`).bind().run().catch(e=>{ready.delete(db);throw e}))
  return ready.get(db)
}
const view=row=>({name:row.name,data:JSON.parse(row.data),updated:row.updated})
async function route(req,env,now){
  if(req.method!=='POST')return json({error:'method'},405)
  const origin=req.headers.get('Origin')
  if((origin&&origin!==new URL(req.url).origin)||req.headers.get('Sec-Fetch-Site')==='cross-site')return json({error:'closed'},403)
  if(!env.DB)return json({error:'offline'},503)
  let msg
  try{msg=await body(req)}catch{return json({error:'request'},400)}
  if(!msg||typeof msg.op!=='string')return json({error:'request'},400)
  const db=env.DB
  await prepare(db)
  const get=(sql,...params)=>db.prepare(sql).bind(...params).first()
  if(msg.op==='create'){
    const data=cleanData(msg.data??{})
    const name=cleanName(msg.name??'')
    if(data===null||name===null)return json({error:'request'},400)
    const code=newCode()
    await get('INSERT INTO player(id,name,data,created,updated) VALUES (?,?,?,?,?) RETURNING id',await digest('player/'+code),name,data,now,now)
    return json({code,name,data:JSON.parse(data),updated:now})
  }
  const code=cleanCode(msg.code)
  if(!codePattern.test(code))return json({error:'request'},400)
  const id=await digest('player/'+code)
  const missing=()=>json({error:'unknown'},404)
  if(msg.op==='load'){
    const row=await get('SELECT name,data,updated FROM player WHERE id=?',id)
    return row?json(view(row)):missing()
  }
  if(msg.op==='save'){
    const data=cleanData(msg.data)
    if(data===null)return json({error:'request'},400)
    const row=await get('UPDATE player SET data=?,updated=? WHERE id=? RETURNING name,data,updated',data,now,id)
    return row?json(view(row)):missing()
  }
  if(msg.op==='name'){
    const name=cleanName(msg.name)
    if(name===null)return json({error:'name'},400)
    const row=await get('UPDATE player SET name=?,updated=? WHERE id=? RETURNING name,data,updated',name,now,id)
    return row?json(view(row)):missing()
  }
  if(msg.op==='delete'){
    const row=await get('DELETE FROM player WHERE id=? RETURNING id',id)
    return row?json({deleted:true}):missing()
  }
  return json({error:'request'},400)
}
export async function player(request,env,now=Date.now()){
  try{return await route(request,env,now)}
  catch{return json({error:'unavailable'},503)}
}
