import * as T from 'three'
import {absent} from './absent.js'
import {gatherPrograms} from './warmup.js'
import {tunnels,towns,RIVIERA,SVEZIA,LENGTH} from './route.js'

// Places far from the starting line. The game opens without them and brings them in, one after the
// other and in the order the road reaches them, while the player is still in the menu or on the first
// kilometres. `near` lists the stretches where a place has to be there: a drive that starts on one, or
// reaches one on a slow connection, waits at `lead` metres before it.
export const lead=420
const spans=list=>list.map(([a,b])=>[a-lead,b])
export const places=SVEZIA?[]:RIVIERA?[{key:'villages',near:spans(towns)}]:[
  {key:'tunnels',near:spans(tunnels)},
  {key:'villages',near:spans(towns)},
  {key:'forte',near:[]},
  {key:'porto',near:[]},
  {key:'stella',near:[[LENGTH-lead,LENGTH]]}
]
export const needed=(place,d)=>place.near.some(([a,b])=>d>=a&&d<=b)

const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
// Link the shaders and upload the pictures of a place before it is part of the scene, so it never
// holds up a frame when it comes into view.
async function warm(g,root){
  const r=g.r
  if(!r?.compileAsync)return
  const items=gatherPrograms([root]),pictures=new Set()
  for(const item of items){
    const back=r.getRenderTarget(),group=new T.Group()
    group.children=[item]
    let task
    try{r.setRenderTarget(g.mainTarget);task=r.compileAsync(group,g.camera,g.scene)}finally{r.setRenderTarget(back)}
    await task
    for(const {value:t} of Object.values(item.material.uniforms??{}))
      if(t?.isTexture&&t.version>0&&t.image&&!t.isRenderTargetTexture&&!t.isDepthTexture&&!t.isCubeTexture&&!r.properties?.get(t)?.__webglTexture)pictures.add(t)
  }
  for(const picture of pictures){await pause(30);r.initTexture(picture)}
}
export class Later{
  // `load` holds a loader per key, `put` hands a finished place to the renderer.
  constructor(load,put){
    this.load=load;this.put=put
    this.rest=places.filter(p=>load[p.key])
  }
  // What the renderer holds until the real one arrives.
  stand(key){return this.rest.some(p=>p.key===key)?absent():null}
  // The place a car at `d` metres cannot do without yet, if any.
  missing(d){return this.rest.find(p=>needed(p,d))||null}
  // Fetch everything that is left. The place under the car goes first.
  async run(g,at=()=>0){
    if(this.running)return this.running
    return this.running=(async()=>{
      let wait=1000
      while(this.rest.length){
        const place=this.missing(at())??this.rest[0]
        try{
          const made=await this.load[place.key]()
          await warm(g,made.root)
          this.put(place.key,made)
          this.rest=this.rest.filter(p=>p!==place)
          wait=1000
        }catch(error){
          // A lost connection: try again, a little later each time.
          console.warn('Not loaded yet: '+place.key,error)
          await pause(wait);wait=Math.min(15000,wait*2)
        }
      }
    })()
  }
}
