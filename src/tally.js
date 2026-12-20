// Anonymous counting of what happens in the game: a named event, added
// to that day's total on our own server. Nothing identifies the player.
export class Tally{
  constructor(offline=false){this.offline=offline}
  count(...events){
    const list=events.filter(Boolean)
    if(this.offline||!list.length)return
    try{
      fetch('/api/tally',{method:'POST',keepalive:true,cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({events:list})}).catch(()=>{})
    }catch{ /* Counting never gets in the way of the game. */ }
  }
}
