import {test} from 'node:test'
import assert from 'node:assert/strict'
import {MotorSynth,engineBank} from '../src/engine.js'

const bank=engineBank(48000),L=new Float32Array(128),R=new Float32Array(128)
test('Every car keeps its own motor sound after a menu has silenced it',()=>{
  for(const id of [0,1,2,6,7,10,11]){
    const m=new MotorSynth(48000,bank),p=m.target.slice(),run=n=>{for(let i=0;i<n;i++)m.process(L,R)}
    Object.assign(p,{0:5000,1:.7,2:.6,3:.5,29:id})
    m.set(p);run(400)
    const electric=m.power.electric
    assert.equal(electric,id>=6,'car '+id)
    for(let k=0;k<2;k++){
      m.set(0);run(900)
      assert.equal(m.envelope,0)
      m.set(1);m.set(p);run(50)
      assert.equal(m.power.electric,electric,'car '+id+' after a menu')
      assert.equal(m.power.carId,id>=6?0:id)
    }
  }
})
