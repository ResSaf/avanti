import {json,foreign} from './player.js'

// Apple Music. The game streams from a player's own subscription through
// MusicKit, which needs a developer token: a short-lived pass signed with
// the Media Services key of this Apple developer account. The key itself
// is the secret APPLE_MUSIC_KEY and never leaves this worker. The team and
// key identifiers are not secret and live here, the single place for them.
const TEAM='XQ623TSHMB',KEY='NJVU9MB9R9'
// The pass only works from the game's own address.
export const origins=['https://avanti.proximiti.se']
const LIFE=12*60*60,MARGIN=30*60

const utf=new TextEncoder()
const url64=bytes=>btoa(String.fromCharCode(...bytes)).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'')
const part=obj=>url64(utf.encode(JSON.stringify(obj)))
// The .p8 file as downloaded: a PEM block around a PKCS#8 key.
function der(pem){
  const text=String(pem||'').replace(/-----[A-Z ]+-----/g,'').replace(/\s+/g,'')
  if(text.length<100||/[^A-Za-z0-9+/=]/.test(text))throw Error('key')
  return Uint8Array.from(atob(text),c=>c.charCodeAt(0))
}
export async function sign(pem,now,team=TEAM,key=KEY){
  const secret=await crypto.subtle.importKey('pkcs8',der(pem),{name:'ECDSA',namedCurve:'P-256'},false,['sign'])
  const iat=Math.floor(now/1000),exp=iat+LIFE
  const head=part({alg:'ES256',kid:key,typ:'JWT'})+'.'+part({iss:team,iat,exp,origin:origins})
  const mark=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},secret,utf.encode(head))
  return {token:head+'.'+url64(new Uint8Array(mark)),expires:exp*1000}
}

// One pass serves every player until it is close to running out.
let kept=null
export async function music(req,env,now=Date.now()){
  if(req.method!=='POST')return json({error:'method'},405)
  if(foreign(req))return json({error:'closed'},403)
  // Not set up on this deployment: the game keeps its own soundtrack.
  if(!env?.APPLE_MUSIC_KEY)return json({error:'off'},503)
  if(!kept||kept.pem!==env.APPLE_MUSIC_KEY||kept.expires-now<MARGIN*1000){
    try{kept={...await sign(env.APPLE_MUSIC_KEY,now),pem:env.APPLE_MUSIC_KEY}}
    catch{return json({error:'key'},500)}
  }
  return json({token:kept.token,expires:kept.expires})
}
