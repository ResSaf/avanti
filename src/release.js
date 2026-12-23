// Is there a newer release than this copy? The hosted game is asked for its release time, at most
// every quarter of an hour, and never during a timed run. An installed copy updates by reloading;
// a downloaded file or a local build can only be told where the new one is.
export const RELEASED=typeof __RELEASED__==='number'?__RELEASED__:0
export const HOME='https://avanti.proximiti.se'
const GAP=15*60*1000

export class Release{
  constructor(offline=false,{released=RELEASED,origin=globalThis.location?.origin,fetcher=globalThis.fetch?.bind(globalThis)}={}){
    this.offline=offline||!released||!fetcher
    this.released=released
    // The hosted game and its installed app can fetch the new files themselves.
    this.hosted=origin===HOME
    this.fetcher=fetcher
    this.newer=false
    this.last=-Infinity
  }
  async check(now=Date.now()){
    if(this.offline||this.newer||now-this.last<GAP)return this.newer
    this.last=now
    try{
      const response=await this.fetcher(this.hosted?'/version.json':HOME+'/api/version',{cache:'no-store'})
      if(!response.ok)return false
      const latest=Number((await response.json()).released)
      this.newer=Number.isFinite(latest)&&latest>this.released
    }catch{}
    return this.newer
  }
  // What the menu shows: a label and where the new release is.
  get offer(){return this.newer?(this.hosted?['Update now','New version']:['New version available','avanti.proximiti.se']):null}
  async apply(){
    if(!this.newer)return
    if(!this.hosted){globalThis.open?.(HOME,'_blank','noopener');return}
    try{await (await navigator.serviceWorker?.getRegistration())?.update()}catch{}
    location.reload()
  }
}
