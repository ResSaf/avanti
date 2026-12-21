import {Group} from 'three'
// A stand-in for scenery that a world does not have. It owns an empty group, answers every call and
// reads as nothing: zero as a number, empty as a list, itself for any further property.
export function absent(){
  const root=new Group()
  const ghost=new Proxy(function(){},{
    get(_,key){
      if(key==='root')return root
      if(key==='then'||key==='toJSON')return undefined
      if(key===Symbol.toPrimitive)return hint=>hint==='string'?'':0
      if(key===Symbol.iterator)return function*(){}
      if(key==='length'||key==='size'||key==='count')return 0
      if(key==='visible')return false
      return ghost
    },
    set(){return true},
    apply(){return ghost},
    has(){return false}
  })
  return ghost
}
