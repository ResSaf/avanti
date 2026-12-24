// The player's profile: progress kept on the server as well as in this
// browser, an optional name, and a recovery code that brings both back on
// another device or after the browser has cleared its storage. There is
// no login. The code is the only way in, so it is shown to be written down.
const key='avanti-player-1'
const $=id=>document.getElementById(id)
const escape=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const busy='The server is busy. Try again in a minute.'
export const cleanCode=s=>typeof s==='string'?s.toUpperCase().replace(/[^A-Z0-9]/g,''):''
export const codeText=code=>code.replace(/(.{4})(?=.)/g,'$1-')
const validCode=code=>/^[A-HJKMNP-TV-Z2-9]{12}$/.test(code)
const row=(id,label,right='')=>'<button class="row" data-action="profile-'+id+'"><span>'+label+'</span>'+(right?'<span class="end">'+right+'</span>':'')+'</button>'

export class Profile{
  constructor(app,offline=false){
    this.app=app
    this.offline=offline
    this.code=''
    this.name=''
    this.notice=''
    this.confirm=false
    this.queue=Promise.resolve()
    if(offline)return
    try{
      const data=JSON.parse(localStorage.getItem(key))
      if(data&&validCode(data.code)){this.code=data.code;this.name=typeof data.name==='string'?data.name:''}
    }catch{ /* No profile on this device yet. */ }
  }
  get linked(){return !!this.code}
  store(){
    try{
      if(this.code)localStorage.setItem(key,JSON.stringify({code:this.code,name:this.name}))
      else localStorage.removeItem(key)
    }catch{ /* The profile still works for this visit. */ }
  }
  // Everything worth keeping, as one small document.
  document(){
    const {progress,stages,prefs}=this.app
    return {progress:progress.data,times:stages.times,best:prefs.best||0}
  }
  // Fold a saved document into this device. Nothing earned is ever lost:
  // lists are joined and the better time wins.
  absorb(data){
    if(!data||typeof data!=='object')return
    const {progress,stages,prefs}=this.app
    progress.merge(data.progress)
    stages.merge(data.times)
    if(Number.isFinite(data.best)&&data.best>0&&data.best<1e6&&(!prefs.best||data.best<prefs.best)){
      prefs.best=data.best
      this.app.save()
    }
  }
  async call(msg){
    if(this.offline)return {status:0}
    try{
      const response=await fetch('/api/player',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(msg)})
      const data=await response.json().catch(()=>({}))
      return {...data,status:response.status}
    }catch{return {status:0}}
  }
  // One request at a time, in order, and a failure never blocks the game.
  run(task){
    const next=this.queue.then(task,task)
    this.queue=next.catch(()=>{})
    return next
  }
  // Read the server's copy, fold it in, and send back the union. Reading
  // first means a second device never overwrites what this one has not seen.
  async exchange(){
    const r=await this.call({op:'load',code:this.code})
    if(r.status===404){this.code=this.name='';this.store();return}
    if(r.status!==200)return
    this.name=r.name||''
    this.store()
    this.absorb(r.data)
    await this.call({op:'save',code:this.code,data:this.document()})
  }
  // On load: bring in progress saved from other devices.
  start(){
    return this.run(async()=>{if(this.linked)await this.exchange()})
  }
  // After a finished run. The first run that earns anything creates the profile.
  push(){
    return this.run(async()=>{
      if(this.linked){await this.exchange();return}
      const {progress,stages,prefs}=this.app
      if(!progress.count&&!Object.keys(stages.times).length&&!prefs.best)return
      await this.create()
    })
  }
  async create(){
    const r=await this.call({op:'create',data:this.document()})
    // 429: the server is rationing requests. Worth saying, since trying again in a minute works.
    this.rationed=r.status===429
    if(r.status!==200||!validCode(r.code))return false
    this.code=r.code;this.name=''
    this.store()
    return true
  }
  refresh(){if(this.app.menu.page==='profile')this.app.menu.build()}
  async act(name){
    const typed=cleanCode($('playerCode')?.value)
    const wanted=$('playerName')?.value??''
    this.notice=''
    if(name==='delete'){this.confirm=true;this.refresh();return}
    this.confirm=false
    if(name==='create'){
      this.notice=await this.run(()=>this.create())?'Profile created. Write the code down.':(this.rationed?busy:'The server could not be reached.')+' Your progress is still saved in this browser.'
    }else if(name==='name'&&this.linked){
      const r=await this.run(()=>this.call({op:'name',code:this.code,name:wanted}))
      if(r.status===200){this.name=r.name;this.store();this.notice=r.name?'Name saved.':'Name removed.'}
      else this.notice=r.status===400?'Use 2 to 16 letters, digits, spaces, dots or dashes.':r.status===429?busy:'The server could not be reached.'
    }else if(name==='restore'){
      if(!validCode(typed)){this.notice='Enter the 12 characters of a recovery code.'}
      else{
        const r=await this.run(()=>this.call({op:'load',code:typed}))
        if(r.status===200){
          this.code=typed;this.name=r.name||''
          this.store()
          this.absorb(r.data)
          await this.push()
          this.notice='Progress restored on this device.'
        }else this.notice=r.status===404?'No profile has that code.':r.status===429?busy:'The server could not be reached.'
      }
    }else if(name==='copy'&&this.linked){
      try{await navigator.clipboard.writeText(codeText(this.code));this.notice='Code copied.'}
      catch{this.notice='Copy it by hand: '+codeText(this.code)}
    }else if(name==='deleteNow'&&this.linked){
      const r=await this.run(()=>this.call({op:'delete',code:this.code}))
      if(r.status===200||r.status===404){this.code=this.name='';this.store();this.notice='Profile and name deleted from the server. Progress in this browser is kept.'}
      else this.notice='The server could not be reached. Nothing was deleted.'
    }
    this.app.audio.cue('tap')
    this.refresh()
  }
  page(){
    const note=this.notice?'<p class="driveMessage" role="status">'+escape(this.notice)+'</p>':''
    const restore='<label for="playerCode" class="driveTag">'+(this.linked?'Switch to another profile':'Recovery code')+'</label>'+
      '<input id="playerCode" class="field" placeholder="XXXX-XXXX-XXXX" autocomplete="off" autocapitalize="characters" spellcheck="false" maxlength="24" enterkeyhint="go">'+
      row('restore','Restore progress')
    if(!this.linked)return '<div class="stack lobbyBody">'+note+
      '<p class="driveNote">Your progress is saved in this browser. After your first finished run it is also kept on the server, with a recovery code that brings it back on another device or if the browser clears its storage. No login, no e-mail.</p>'+
      row('create','Create a profile now')+restore+'</div>'
    return '<div class="stack lobbyBody">'+note+
      '<span class="driveTag">Recovery code</span><strong class="roomCode">'+codeText(this.code)+'</strong>'+
      '<p class="driveNote">Write it down. It is the only way back to this progress, and it is not stored on the server in readable form.</p>'+
      row('copy','Copy code')+
      '<label for="playerName" class="driveTag">Player name, optional</label>'+
      '<input id="playerName" class="field" placeholder="Shown on leaderboards" autocomplete="off" spellcheck="false" maxlength="16" enterkeyhint="done" value="'+escape(this.name)+'">'+
      row('name','Save name')+restore+
      (this.confirm?row('deleteNow','Delete now, this cannot be undone'):row('delete','Delete profile'))+
      '<p class="driveNote">The server keeps your achievements, best times and this name. Nothing else.</p></div>'
  }
  bind(){
    for(const [id,action] of [['playerCode','restore'],['playerName','name']]){
      const input=$(id)
      if(!input)continue
      input.addEventListener('keydown',e=>{
        if(e.key==='Escape'){e.preventDefault();input.blur()}
        if(e.key==='Enter'){e.preventDefault();this.act(action)}
      })
    }
  }
}
