import test from 'node:test'
import assert from 'node:assert/strict'

// The scenery worker builds the road ahead of the car. It must build the road of the world the page chose.
test('A background worker takes its world from the name the page gives it',async()=>{
  const saved={scope:globalThis.WorkerGlobalScope,name:globalThis.name}
  globalThis.WorkerGlobalScope=class{static [Symbol.hasInstance](){return true}}
  try{
    for(const [name,world,length] of [['avanti-riviera','riviera',12000],['avanti-svezia','svezia',10400],['avanti-italia','italia',24000],['',  'italia',24000]]){
      globalThis.name=name
      const route=await import('../src/route.js?worker='+(name||'unnamed'))
      assert.equal(route.WORLD,world)
      assert.equal(route.LENGTH,length)
    }
    const page=await import('../src/route.js')
    assert.equal(page.workerName('riviera'),'avanti-riviera')
  }finally{
    if(saved.scope===undefined)delete globalThis.WorkerGlobalScope;else globalThis.WorkerGlobalScope=saved.scope
    if(saved.name===undefined)delete globalThis.name;else globalThis.name=saved.name
  }
})
