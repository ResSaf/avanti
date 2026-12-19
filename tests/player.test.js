import test from 'node:test'
import assert from 'node:assert/strict'
import {DatabaseSync} from 'node:sqlite'
import {player,cleanCode,cleanName} from '../server/player.js'
import worker from '../server/index.js'

function scene(t){
  const db=new DatabaseSync(':memory:')
  t.after(()=>db.close())
  const DB={prepare(sql){
    const query=db.prepare(sql)
    return {bind(...args){return {async first(){return query.get(...args)??null},async run(){return query.run(...args)}}}}
  }}
  const env={DB}
  const url='https://avanti.example'
  let clock=1800000000000
  const send=async(data,options={})=>{
    const result=await player(new Request(url+'/api/player',{method:options.method??'POST',
      headers:{'Content-Type':options.type??'application/json',Origin:options.origin??url},
      body:options.method==='GET'?undefined:typeof data==='string'?data:JSON.stringify(data)}),options.env??env,clock)
    assert.equal(result.headers.get('Cache-Control'),'private, no-store')
    return {status:result.status,...await result.json()}
  }
  return {db,env,send,advance:ms=>clock+=ms,clock:()=>clock}
}
test('A profile is created with a recovery code that the database never stores',async t=>{
  const {db,send}=scene(t)
  const made=await send({op:'create',data:{progress:{done:['first']}},name:'Reza'})
  assert.equal(made.status,200)
  assert.match(made.code,/^[A-HJKMNP-TV-Z2-9]{12}$/)
  assert.equal(made.name,'Reza')
  assert.deepEqual(made.data,{progress:{done:['first']}})
  const rows=db.prepare('SELECT * FROM player').all()
  assert.equal(rows.length,1)
  assert.match(rows[0].id,/^[0-9a-f]{64}$/)
  assert(!JSON.stringify(rows).includes(made.code))
  const other=await send({op:'create'})
  assert.notEqual(other.code,made.code)
  assert.equal(other.name,'')
  assert.deepEqual(other.data,{})
})
test('Load, save, rename and delete need the code and accept it as people type it',async t=>{
  const {db,send,advance,clock}=scene(t)
  const {code}=await send({op:'create',data:{a:1}})
  const typed=code.slice(0,4).toLowerCase()+' - '+code.slice(4,8)+'-'+code.slice(8)
  assert.deepEqual((await send({op:'load',code:typed})).data,{a:1})
  advance(5000)
  const saved=await send({op:'save',code,data:{a:2,times:{s1:91.5}}})
  assert.equal(saved.status,200)
  assert.equal(saved.updated,clock())
  assert.deepEqual((await send({op:'load',code})).data,{a:2,times:{s1:91.5}})
  assert.equal((await send({op:'name',code,name:'  Åsa   Öst '})).name,'Åsa Öst')
  assert.equal((await send({op:'name',code,name:'<b>x</b>'})).error,'name')
  assert.equal((await send({op:'name',code,name:'x'})).error,'name')
  assert.equal((await send({op:'name',code,name:'a'.repeat(17)})).error,'name')
  assert.equal((await send({op:'load',code})).name,'Åsa Öst')
  assert.equal((await send({op:'name',code,name:''})).name,'')
  // A wrong but well-formed code reaches nothing.
  const wrong=code.slice(0,11)+(code[11]==='A'?'B':'A')
  for(const op of ['load','save','name','delete'])assert.equal((await send({op,code:wrong,data:{},name:'Nobody'})).status,404)
  assert.equal((await send({op:'delete',code})).deleted,true)
  assert.equal((await send({op:'load',code})).status,404)
  assert.equal(db.prepare('SELECT count(*) AS n FROM player').get().n,0)
})
test('Bad requests, oversized documents, other origins and a missing database are refused',async t=>{
  const {db,send}=scene(t)
  const {code}=await send({op:'create'})
  assert.equal((await send({op:'load',code:'short'})).status,400)
  assert.equal((await send({op:'load'})).status,400)
  assert.equal((await send({op:'dance',code})).status,400)
  assert.equal((await send({code})).status,400)
  assert.equal((await send('not json')).status,400)
  assert.equal((await send({op:'load',code},{type:'text/plain'})).status,400)
  assert.equal((await send({op:'save',code,data:[1,2]})).status,400)
  assert.equal((await send({op:'save',code,data:'text'})).status,400)
  assert.equal((await send({op:'save',code,data:{blob:'x'.repeat(9000)}})).status,400)
  assert.equal((await send({op:'create',data:{blob:'x'.repeat(9000)}})).status,400)
  assert.equal((await send({op:'create',name:'<script>'})).status,400)
  assert.equal((await send({op:'load',code},{origin:'https://another.example'})).status,403)
  assert.equal((await send(null,{method:'GET'})).status,405)
  assert.equal((await send({op:'load',code},{env:{}})).status,503)
  assert.equal(db.prepare('SELECT count(*) AS n FROM player').get().n,1)
  assert.deepEqual((await send({op:'load',code})).data,{})
})
test('The worker routes the player API and still serves the game files',async t=>{
  const {env}=scene(t)
  const url='https://avanti.example'
  const made=await worker.fetch(new Request(url+'/api/player',{method:'POST',headers:{'Content-Type':'application/json',Origin:url},body:'{"op":"create"}'}),env)
  assert.equal(made.status,200)
  assert.match((await made.json()).code,/^.{12}$/)
  const page=await worker.fetch(new Request(url+'/index.html'),{...env,ASSETS:{fetch:async()=>new Response('game')}})
  assert.equal(await page.text(),'game')
})
test('Codes and names are normalised the same way everywhere',()=>{
  assert.equal(cleanCode('abcd efgh-2345'),'ABCDEFGH2345')
  assert.equal(cleanCode(42),'')
  assert.equal(cleanName(' Kalle  Anka '),'Kalle Anka')
  assert.equal(cleanName(''),'')
  assert.equal(cleanName('   '),'')
  assert.equal(cleanName('a'),null)
  assert.equal(cleanName('semi;colon'),null)
  assert.equal(cleanName(null),null)
  assert.equal(cleanName('Zoë_99.x-y'),'Zoë_99.x-y')
})
