// The car radio: the player's own Apple Music account, played through
// Apple's MusicKit. Nothing is loaded from Apple until the player opens
// the Radio page, and nothing plays until they pick something. Playback
// never follows the driving: the game only starts, pauses and skips on
// the player's own key or tap, and sets the volume from the Music slider.
// Quitting to the start screen is such a tap, and it pauses the music.
// A player with Spotify or any other music app can choose that instead:
// the game then plays no music at all and only shares the loudspeaker.
import {asset} from './asset.js'

const SCRIPT='https://js-cdn.music.apple.com/musickit/v3/musickit.js'
const $=id=>globalThis.document?.getElementById(id)
const escape=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const row=(id,label,right='')=>'<button class="row" data-action="radio-'+id+'"><span>'+label+'</span>'+(right?'<span class="end">'+right+'</span>':'')+'</button>'
// What MusicKit's queue calls each kind of thing the API returns.
const kinds={songs:'song','library-songs':'song',albums:'album','library-albums':'album',playlists:'playlist','library-playlists':'playlist',stations:'station'}
const kindNames={song:'Song',album:'Album',playlist:'Playlist',station:'Station'}

// One playable line from an Apple Music API resource, or null for a
// resource the radio cannot queue.
export function entry(item){
  const kind=kinds[item?.type],a=item?.attributes
  if(!kind||typeof item.id!=='string'||!a?.name)return null
  const by=a.artistName||a.curatorName||''
  return {kind,id:item.id,title:String(a.name),note:by?String(by):kindNames[kind]}
}
const entries=list=>(Array.isArray(list)?list:[]).map(entry).filter(Boolean)

export class Radio{
  constructor(app,offline=false){
    this.app=app
    this.offline=offline
    this.kit=null
    this.notice=''
    this.busy=false
    this.shelves=[]
    this.found=null
    this.term=''
    this.items=[]
    this.now=null
    this.playing=false
  }
  // Apple Music is the chosen source, so the built-in soundtrack is off.
  get on(){return this.app.prefs.source===1}
  // The player's own music app is the chosen source, so the game stays out of the music.
  get own(){return this.app.prefs.source===2}
  get connected(){return !!this.kit?.isAuthorized}
  get label(){return this.on?(this.now?escape(this.now.title):'Apple Music'):this.own?'My own music app':''}
  // Load MusicKit and hand it a developer token from our own server.
  ready(){
    if(this.kit)return Promise.resolve(true)
    if(this.offline)return Promise.resolve(false)
    this.loading||=this.boot().then(ok=>{if(!ok)this.loading=null;return ok})
    return this.loading
  }
  async boot(){
    try{
      const response=await fetch('/api/music',{method:'POST',cache:'no-store'})
      const data=await response.json().catch(()=>({}))
      if(!data.token){
        this.notice=response.status===503?'Apple Music is not set up on this server.':'Apple Music could not be reached. Try again in a moment.'
        return false
      }
      if(!globalThis.MusicKit)await new Promise((done,fail)=>{
        document.addEventListener('musickitloaded',done,{once:true})
        const tag=document.createElement('script')
        tag.src=SCRIPT;tag.async=true;tag.onerror=fail
        document.head.append(tag)
      })
      this.kit=await MusicKit.configure({developerToken:data.token,app:{name:'Avanti!',build:'1'}})
      this.kit.addEventListener('nowPlayingItemDidChange',()=>this.sync(true))
      this.kit.addEventListener('playbackStateDidChange',()=>this.sync(false))
      this.kit.addEventListener('authorizationStatusDidChange',()=>this.refresh())
      this.level()
      return true
    }catch{
      this.notice='Apple Music could not be loaded. Check the connection and try again.'
      return false
    }
  }
  // The Music slider and the Sound switch govern Apple Music too.
  level(){
    if(!this.kit)return
    const p=this.app.prefs
    this.kit.volume=p.muted?0:p.music
  }
  sync(){
    const item=this.kit.nowPlayingItem
    this.playing=!!this.kit.isPlaying
    this.now=item?{title:item.title||'',artist:item.artistName||'',url:item.attributes?.url||''}:null
    this.show()
    this.refresh()
  }
  // The strip on the driving screen, only while Apple Music is the source.
  show(){
    this.app.hud.radio?.(this.on&&this.connected?this.now:null,this.playing)
  }
  // One tap to pause or play from the start screen and the pause menu, for
  // as long as there is a song. The driving screen has its own strip.
  get control(){
    return this.on&&this.connected&&this.now?{label:this.playing?'Pause music':'Play music',icon:this.playing?'pause':'resume',title:escape(this.now.title)}:null
  }
  refresh(){
    const menu=this.app.menu
    if(menu.page==='home'||menu.page==='pause'){
      // The menu notes in drawn what its row says. Rebuild only when that changes, and keep the player's place in the list.
      const c=this.control,drawn=c?c.label+c.title:''
      if(drawn!==this.drawn)menu.rebuild?.()
      return
    }
    if(menu.page!=='radio')return
    const field=$('radioSearch'),held=field&&document.activeElement===field
    if(field)this.term=field.value
    menu.build()
    if(held)$('radioSearch')?.focus()
  }
  // Opening the page loads MusicKit, so a later Connect tap can open
  // Apple's sign-in window straight away, inside that tap.
  // With the player's own app chosen, Apple is left alone.
  async open(){
    if(this.own&&!this.kit)return
    if(await this.ready()&&this.connected&&!this.shelves.length)await this.browse()
    this.refresh()
  }
  async get(path,params){
    try{return (await this.kit.api.music(path,params)).data}catch{return null}
  }
  async browse(){
    const [lists,recent,stations]=await Promise.all([
      this.get('/v1/me/library/playlists',{limit:12}),
      this.get('/v1/me/recent/played',{limit:10}),
      this.get('/v1/me/recent/radio-stations',{limit:6})
    ])
    this.shelves=[['Your playlists',entries(lists?.data)],['Recently played',entries(recent?.data)],['Stations',entries(stations?.data)]].filter(([,list])=>list.length)
  }
  async search(){
    const term=this.term.trim()
    if(!term){this.found=null;return}
    const data=await this.get('/v1/catalog/'+this.kit.storefrontId+'/search',{term,types:'songs,albums,playlists,stations',limit:5})
    const r=data?.results
    this.found=r?['songs','playlists','albums','stations'].flatMap(type=>entries(r[type]?.data)):[]
  }
  async play(item){
    if(!item)return
    try{
      await this.kit.setQueue({[item.kind]:item.id})
      await this.kit.play()
      this.notice=''
    }catch{
      this.notice='That could not be played. An Apple Music subscription is needed, and some browsers block protected playback.'
    }
  }
  // Play or pause, from the page or from the Music key while driving.
  async toggle(){
    if(!this.kit||!this.connected)return false
    try{
      if(this.kit.isPlaying)await this.kit.pause()
      else if(this.kit.nowPlayingItem)await this.kit.play()
      else return false
    }catch{return false}
    return true
  }
  // The drive is over, so the music stops with it. Play picks it up again.
  async hush(){
    if(!this.kit?.nowPlayingItem)return
    try{await this.kit.pause()}catch{ /* Nothing was playing. */ }
  }
  async skip(step=1){
    if(!this.kit||!this.kit.nowPlayingItem)return false
    try{await (step<0?this.kit.skipToPreviousItem():this.kit.skipToNextItem())}catch{return false}
    return true
  }
  source(value){
    const app=this.app
    app.prefs.source=value
    if(value!==1&&this.kit?.isPlaying)this.kit.pause().catch(()=>{})
    app.applyPrefs()
    this.show()
  }
  async act(name){
    if(this.busy)return
    const field=$('radioSearch')
    if(field)this.term=field.value
    this.notice=''
    this.busy=true
    try{
      if(name==='connect'){
        // Apple's sign-in opens in its own window and must start from
        // this tap, so MusicKit has to be loaded already.
        if(!this.kit){
          await this.ready()
          if(this.kit&&!this.connected)this.notice='Apple Music is ready. Choose Connect once more to sign in.'
        }else{
          try{await this.kit.authorize()}catch{ /* Closed or blocked. */ }
          if(this.connected){this.source(1);this.app.tally?.count('radio');await this.browse()}
          else this.notice='Not connected. The Apple sign-in window was closed or blocked by the browser.'
        }
      }else if(name==='disconnect'&&this.kit){
        try{await this.kit.stop()}catch{ /* Nothing was playing. */ }
        try{await this.kit.unauthorize()}catch{ /* Already signed out. */ }
        this.shelves=[];this.found=null;this.now=null;this.playing=false
        this.source(0)
        this.notice='Disconnected. The built-in soundtrack is back.'
      }else if(name==='apple'){
        if(this.connected)this.source(1)
        // Not signed in yet: show the Connect page, with the soundtrack until then.
        else{this.source(0);await this.ready()}
      }else if(name==='builtin')this.source(0)
      else if(name==='own')this.source(2)
      else if(name==='toggle')await this.toggle()
      else if(name==='next')await this.skip(1)
      else if(name==='prev')await this.skip(-1)
      else if(name==='search'&&this.connected)await this.search()
      else if(name.startsWith('play-')&&this.connected){
        if(!this.on)this.source(1)
        await this.play(this.items[Number(name.slice(5))])
      }
    }finally{this.busy=false}
    this.app.audio.cue('tap')
    this.refresh()
  }
  bind(){
    const input=$('radioSearch')
    input?.addEventListener('keydown',e=>{
      if(e.key==='Escape'){e.preventDefault();input.blur()}
      if(e.key==='Enter'){e.preventDefault();this.act('search')}
    })
  }
  page(){
    this.items=[]
    const note=this.notice?'<p class="driveMessage" role="status">'+escape(this.notice)+'</p>':''
    const shelf=(title,list)=>'<span class="driveTag">'+title+'</span>'+(list.length?list.map(item=>{
      const i=this.items.push(item)-1
      return row('play-'+i,escape(item.title),escape(item.note))
    }).join(''):'<p class="driveNote">Nothing found.</p>')
    if(this.own){
      return '<div class="stack lobbyBody radio">'+note+
        '<p class="driveNote">Your own music app is on. Start your music in Spotify, YouTube Music or any other app, then come back and drive. Avanti! plays the engine and the road and no music of its own.</p>'+
        '<p class="driveNote">Change songs and volume in your music app.'+
        // Sound that may mix with other apps also obeys the iPhone's silent mode.
        (globalThis.navigator?.audioSession&&globalThis.navigator.maxTouchPoints>0?' If the car is silent, turn off silent mode on your phone.':'')+'</p>'+
        row('builtin','Use the built-in soundtrack')+row('apple',this.connected?'Use Apple Music in the car':'Connect Apple Music')+'</div>'
    }
    const own=row('own','Use my own music app','Spotify and others')
    if(!this.connected){
      return '<div class="stack lobbyBody radio">'+note+
        '<p class="driveNote">Play your own music in the car. Connect your Apple Music account and choose a playlist, a station or a song. It needs an Apple Music subscription. Avanti! never sees your Apple password.</p>'+
        row('connect',this.busy||this.loading&&!this.kit?'Loading…':'Connect Apple Music')+
        '<p class="driveNote">Do you use Spotify, YouTube Music or something else? Let that app play and keep only the car sounds here.</p>'+own+
        '<p class="driveNote">Until you choose, the car plays the built-in soundtrack.</p></div>'
    }
    const now=this.now
    const link=escape(now?.url||'https://music.apple.com/')
    const air='<div class="onAir"><div><span class="driveTag">'+(this.playing?'Now playing':now?'Paused':'Nothing playing')+'</span>'+
      (now?'<b>'+escape(now.title)+'</b><span>'+escape(now.artist)+'</span>':'<span>Pick something below.</span>')+'</div>'+
      '<a class="appleBadge" href="'+link+'" target="_blank" rel="noopener"><img src="'+asset('./apple-music/listen-white.svg')+'" alt="Listen on Apple Music"></a></div>'
    const controls=now?row('toggle',this.playing?'Pause':'Play')+row('next','Next song')+row('prev','Previous song'):''
    const search='<label for="radioSearch" class="driveTag">Search Apple Music</label>'+
      '<input id="radioSearch" class="field" placeholder="Song, artist, playlist or station" autocomplete="off" spellcheck="false" maxlength="60" enterkeyhint="search" value="'+escape(this.term)+'">'+
      row('search','Search')
    return '<div class="stack lobbyBody radio">'+note+air+controls+
      (this.on?'':'<p class="driveNote">The built-in soundtrack is selected. Choosing something here switches the car to Apple Music.</p>')+
      search+(this.found?shelf('Results',this.found):'')+
      this.shelves.map(([title,list])=>shelf(title,list)).join('')+
      (this.on?row('builtin','Use the built-in soundtrack'):row('apple','Use Apple Music'))+own+
      row('disconnect','Disconnect Apple Music')+
      '<p class="driveNote">The Music slider in Settings sets the volume. While driving, use the strip at the top of the screen, or the Next song, Previous song and Music keys.</p></div>'
  }
}
