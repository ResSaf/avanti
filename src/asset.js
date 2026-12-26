// The portable build injects Blob URLs before the game module runs.
// The regular website resolves the same paths relative to its index.
function key(path){return path.replace(/^\.\//,'')}
export function asset(path){
  return globalThis.__stradaFiles?.[key(path)]??path
}

// Only the hosted build uses this index. Its byte ranges refer to the
// uncompressed bundle, so the model parsers can use their normal offsets.
export function packedModels(index,request){
  const inflight=new Map()
  async function unpack(url,size){
    const response=await request(url)
    if(!response.ok)throw Error('Could not load '+url+' ('+response.status+')')
    const body=response.body.pipeThrough(new DecompressionStream('gzip'))
    const decoded=await new Response(body).blob()
    if(decoded.size!==size)throw Error('Incomplete model bundle '+url)
    return decoded
  }
  return async path=>{
    const name=key(path),entry=index.files[name]
    if(!entry)return request(asset(path))
    const [pack,start,length]=entry
    const [url,size,parts]=index.groups[pack]
    let pending=inflight.get(pack)
    if(!pending){
      pending={data:unpack(url,size),seen:new Set()}
      inflight.set(pack,pending)
    }
    try{
      const data=await pending.data
      if(start<0||length<=0||start+length>size)throw Error('Invalid byte range for '+path)
      pending.seen.add(name)
      const part=data.slice(start,start+length,'application/octet-stream')
      // All clients now own their individual slices. Release the group.
      if(pending.seen.size===parts&&inflight.get(pack)===pending)inflight.delete(pack)
      return new Response(part)
    }catch(error){
      if(inflight.get(pack)===pending)inflight.delete(pack)
      throw error
    }
  }
}

// The website keeps a gzip copy of every geometry file beside the original (see vite.config.js), about
// a third smaller in all. Where the copy is missing, or the browser cannot unpack it, the original is
// fetched instead, so a development server and old browsers need nothing special.
const packedCopies=!!import.meta.env?.PROD
export async function unpacked(path,request=fetch){
  if(typeof DecompressionStream==='function'){
    try{
      const response=await request(path+'.gz')
      if(response.ok){
        const data=await response.arrayBuffer(),head=new Uint8Array(data,0,2)
        if(head[0]===31&&head[1]===139)
          return new Response(await new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer())
      }
    }catch{ /* The original below either works or gives the real error. */ }
  }
  return request(path)
}

let pooled
export function binary(path){
  if(pooled===undefined){
    const content=globalThis.document?.getElementById?.('strada-packs')?.textContent
    pooled=content?packedModels(JSON.parse(content),url=>fetch(url)):null
  }
  if(pooled)return pooled(path)
  return packedCopies&&!globalThis.__stradaFiles?unpacked(path):fetch(asset(path))
}
