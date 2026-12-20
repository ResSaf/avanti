// Avanti! offline support. While there is a network the game behaves exactly
// as it does without this file: every request goes to the network first, so
// a new release is never mixed with files kept from an older one. Each
// answer is also kept, a file at a time as the game asks for it, and those
// copies are used only when the network cannot be reached.
// The one exception is the built code under /assets/: its file names change
// with their contents, so a kept copy is always the right one.
const BUILT='avanti-built-1',KEPT='avanti-kept-1',MOST=48
const named=/^\/assets\/.+-[\w-]{8}\.\w+$/

// How to answer a request: null leaves it to the browser.
function plan(request){
  const url=new URL(request.url)
  if(request.method!=='GET'||url.origin!==self.location.origin)return null
  // Saved progress, leaderboards and the two-player link are live or nothing.
  if(url.pathname.startsWith('/api/'))return null
  // Partial requests (sound seeking) cannot be kept whole.
  if(request.headers.has('range'))return null
  if(request.mode==='navigate')return 'page'
  return named.test(url.pathname)?'built':'kept'
}
const keeps=response=>response&&response.status===200&&response.type==='basic'

async function built(request){
  const cache=await caches.open(BUILT)
  const have=await cache.match(request)
  if(have)return have
  const response=await fetch(request)
  if(keeps(response)){
    await cache.put(request,response.clone())
    // Older releases leave their code behind. Keep the newest files only.
    const all=await cache.keys()
    for(const old of all.slice(0,Math.max(0,all.length-MOST)))await cache.delete(old)
  }
  return response
}
async function fresh(request,name){
  const cache=await caches.open(KEPT)
  try{
    const response=await fetch(request)
    if(keeps(response))await cache.put(name,response.clone())
    return response
  }catch(error){
    const have=await cache.match(name)
    if(have)return have
    throw error
  }
}

self.addEventListener('install',()=>self.skipWaiting())
self.addEventListener('activate',event=>event.waitUntil((async()=>{
  for(const name of await caches.keys())
    if(name.startsWith('avanti-')&&name!==BUILT&&name!==KEPT)await caches.delete(name)
  await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
  const how=plan(event.request)
  if(!how)return
  // Any address of the game opens the same page, with or without a link to a run.
  event.respondWith(how==='built'?built(event.request):fresh(event.request,how==='page'?'/':event.request))
})
