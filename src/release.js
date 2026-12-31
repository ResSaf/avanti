// Is there a newer release than this copy? The hosted game is asked for its release time, at most
// every quarter of an hour, and never during a timed run. An installed copy updates by reloading;
// a downloaded file or a local build can only be told where the new one is.
export const RELEASED=typeof __RELEASED__==='number'?__RELEASED__:0
export const VERSION=typeof __VERSION__==='string'?__VERSION__:''
export const HOME='https://avanti.proximiti.se'
const GAP=15*60*1000
const MONTHS=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec']
// A release time in seconds as a date where the player is: 31 Dec 2026.
export function dated(seconds){
  if(!seconds)return ''
  const t=new Date(seconds*1000)
  return t.getDate()+' '+MONTHS[t.getMonth()]+' '+t.getFullYear()
}

export class Release{
  constructor(offline=false,{released=RELEASED,version=VERSION,origin=globalThis.location?.origin,fetcher=globalThis.fetch?.bind(globalThis)}={}){
    this.offline=offline||!released||!fetcher
    this.released=released
    this.version=version
    // The hosted game and its installed app can fetch the new files themselves.
    this.hosted=origin===HOME
    this.fetcher=fetcher
    this.newer=false
    this.next=''
    // What the last question gave: '' not asked, 'latest', 'newer' or 'unknown' without an answer.
    this.state=''
    this.last=-Infinity
  }
  async check(now=Date.now()){
    if(this.offline||this.newer||now-this.last<GAP)return this.newer
    this.last=now
    let state='unknown'
    try{
      const response=await this.fetcher(this.hosted?'/version.json':HOME+'/api/version',{cache:'no-store'})
      if(!response.ok)throw Error('answer')
      const answer=await response.json(),latest=Number(answer.released)
      this.newer=Number.isFinite(latest)&&latest>this.released
      if(latest>0)state=this.newer?'newer':'latest'
      // It ends up in the menu's markup: digits and dots only.
      if(this.newer&&/^\d+(\.\d+){1,2}$/.test(answer.version))this.next=answer.version
    }catch{}
    this.state=state
    return this.newer
  }
  // What the menu shows: a label and where the new release is.
  get offer(){return this.newer?(this.hosted?['Update now',this.next?'Version '+this.next:'New version']:['New version available','avanti.proximiti.se']):null}
  // The line under the heading on the start screen: which release this is, and whether it is the latest.
  get about(){
    return [this.version&&'Version '+this.version,dated(this.released),
      {latest:'Latest version',newer:'Update available',unknown:'Could not check for updates'}[this.state]].filter(Boolean)
  }
  async apply(){
    if(!this.newer)return
    if(!this.hosted){globalThis.open?.(HOME,'_blank','noopener');return}
    try{await (await navigator.serviceWorker?.getRegistration())?.update()}catch{}
    location.reload()
  }
}
