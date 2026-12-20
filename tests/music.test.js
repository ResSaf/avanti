import {test} from 'node:test'
import assert from 'node:assert/strict'
import {webcrypto,createPublicKey,verify} from 'node:crypto'
import {music,sign,origins} from '../server/music.js'

// A throwaway key in the same form Apple issues: PKCS#8, P-256, PEM.
const pair=await webcrypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify'])
const pkcs8=Buffer.from(await webcrypto.subtle.exportKey('pkcs8',pair.privateKey)).toString('base64')
const pem='-----BEGIN PRIVATE KEY-----\n'+pkcs8.match(/.{1,64}/g).join('\n')+'\n-----END PRIVATE KEY-----\n'
const open=async token=>{
  const [head,body,mark]=token.split('.')
  const ok=await webcrypto.subtle.verify({name:'ECDSA',hash:'SHA-256'},pair.publicKey,Buffer.from(mark,'base64url'),Buffer.from(head+'.'+body))
  return {ok,head:JSON.parse(Buffer.from(head,'base64url')),body:JSON.parse(Buffer.from(body,'base64url'))}
}
const ask=(env,{method='POST',origin='https://avanti.proximiti.se'}={},now)=>
  music(new Request('https://avanti.proximiti.se/api/music',{method,headers:{Origin:origin}}),env,now)

test('The pass is a signed ES256 token naming the team, the key and the game’s own address',async()=>{
  const now=Date.UTC(2026,11,20,12)
  const {token,expires}=await sign(pem,now)
  const {ok,head,body}=await open(token)
  assert(ok,'the signature verifies with the matching public key')
  assert.deepEqual(head,{alg:'ES256',kid:'NJVU9MB9R9',typ:'JWT'})
  assert.equal(body.iss,'XQ623TSHMB')
  assert.equal(body.iat,now/1000)
  assert.equal(body.exp-body.iat,12*3600)
  assert.equal(expires,body.exp*1000)
  assert.deepEqual(body.origin,origins)
  assert.deepEqual(origins,['https://avanti.proximiti.se'])
})
test('The server hands out a pass to the game only, reuses it and renews it before it runs out',async()=>{
  const env={APPLE_MUSIC_KEY:pem},now=Date.UTC(2026,11,20,12)
  const first=await ask(env,{},now)
  assert.equal(first.status,200)
  assert.match(first.headers.get('Cache-Control'),/no-store/)
  const a=await first.json()
  assert((await open(a.token)).ok)
  assert(!JSON.stringify(a).includes(pkcs8.slice(0,40)),'the key never leaves the server')
  const again=await (await ask(env,{},now+3600e3)).json()
  assert.equal(again.token,a.token)
  const later=await (await ask(env,{},now+11.8*3600e3)).json()
  assert.notEqual(later.token,a.token)
  assert(later.expires>a.expires)
  assert.equal((await ask(env,{origin:'https://elsewhere.example'},now)).status,403)
  assert.equal((await ask(env,{method:'GET'},now)).status,405)
})
test('Without a key the feature is simply off, and a broken key is reported without detail',async()=>{
  assert.deepEqual([(await ask({})).status,await (await ask({})).json()],[503,{error:'off'}])
  const bad=await ask({APPLE_MUSIC_KEY:'-----BEGIN PRIVATE KEY-----\nnot a key\n-----END PRIVATE KEY-----'})
  assert.deepEqual([bad.status,await bad.json()],[500,{error:'key'}])
})
