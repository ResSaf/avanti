import {GhostLine,decode} from './trial.js'
import {stages,stageById} from './stages.js'
import {SVEZIA,RIVIERA,STAGE,WORLD} from './route.js'
import {lineup,clubsport} from './motor.js'
import {timeStr} from './route.js'

// Leaderboards and shared runs. The server reads every time from the
// recorded drive itself, so this side only sends drives and shows boards.
const $=id=>document.getElementById(id)
const escape=s=>String(s).replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
export const boards=[...(SVEZIA||RIVIERA?[]:[{id:'tour',name:'The whole road'}]),...stages.map(({id,name})=>({id,name}))]
export const carName=(car,tune)=>(tune?clubsport:lineup)[car]?.name??'Car'
export const driver=row=>row.name||'Driver '+row.id.slice(0,4)
const row=(id,label,pic,right='')=>'<button class="row" data-action="board-'+id+'">'+(pic?'<span class="ordinal">'+pic+'</span>':'')+'<span>'+label+'</span>'+(right?'<span class="end">'+right+'</span>':'')+'</button>'

export class Board{
  constructor(app,offline=false){
    this.app=app
    this.offline=offline
    this.index=1
    this.cache={}
    this.notice=''
    this.loading=false
  }
  async call(msg){
    if(this.offline)return {status:0}
    try{
      const response=await fetch('/api/board',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify(msg)})
      const data=await response.json().catch(()=>({}))
      return {...data,status:response.status}
    }catch{return {status:0}}
  }
  refresh(){if(['board','finish'].includes(this.app.menu.page))this.app.menu.build()}
  // Send a finished personal best. Needs a profile, which the first
  // finished run creates.
  async submit(stage,car,tune,ghost){
    const code=this.app.profile.code
    if(!code||!ghost)return false
    const r=await this.call({op:'submit',stage,code,car,tune,ghost})
    if(r.status!==200)return false
    this.cache[stage]=r
    this.refresh()
    return true
  }
  async load(stage){
    this.loading=true
    const code=this.app.profile.code
    const r=await this.call({op:'board',stage,...(code?{code}:{})})
    this.loading=false
    if(r.status===200)this.cache[stage]=r
    else if(!this.cache[stage])this.notice=r.status===429?'The server is busy. Try again in a minute.':'The leaderboard could not be reached.'
    this.refresh()
  }
  // A shared run with its drive ready to race, or null.
  async ghost(id){
    const r=await this.call({op:'ghost',id})
    if(r.status!==200)return null
    try{return {...r,line:new GhostLine(decode(r.ghost)),ghost:undefined}}catch{return null}
  }
  link(id){return location.origin+location.pathname+'#run='+id}
  async copy(id){
    try{await navigator.clipboard.writeText(this.link(id));return 'Challenge link copied. Send it to a friend.'}
    catch{return this.link(id)}
  }
  // Race a run from a board or a link. The stage must be open to the
  // player unless they were invited to it by a challenge link.
  race(run,invited=false){
    const {app}=this
    const stage=run.stage==='tour'?null:stageById(run.stage)
    if(run.stage!=='tour'&&!stage)return false
    // A run belongs to the road it was driven on.
    if((stage?.world??'italia')!==WORLD)return false
    if(!invited&&!app.progress.has(stage?'stage':'mode',stage?stage.id:'tour'))return false
    app.restart(stage?stage.from*STAGE:0,'trial',stage,{line:run.line,label:driver(run).slice(0,12)})
    return true
  }
  open(){
    this.notice=''
    this.load(boards[this.index].id)
  }
  async act(name,step=1){
    const {app}=this
    this.notice=''
    if(name==='stage'){
      this.index=(this.index+step+boards.length)%boards.length
      app.audio.cue('tap')
      app.menu.index=0
      this.open()
      return
    }
    if(name==='share'){
      const mine=this.cache[app.state.stage?.id??'tour']?.mine||this.cache[boards[this.index].id]?.mine
      if(mine)this.notice=await this.copy(mine.id)
      app.audio.cue('tap')
      this.refresh()
      return
    }
    if(name.startsWith('run-')){
      const run=await this.ghost(name.slice(4))
      if(!run)this.notice='That run could not be loaded.'
      else if(!this.race(run))this.notice='Unlock this stage to race it.'
      this.refresh()
    }
  }
  page(){
    const {id,name}=boards[this.index]
    const data=this.cache[id]
    const note=this.notice?'<p class="driveMessage" role="status">'+escape(this.notice)+'</p>':''
    const pick='<button class="row" data-action="board-stage"><span>'+name+'</span><span class="end">‹ &nbsp; Stage &nbsp; ›</span></button>'
    const rows=data?.rows.length?data.rows.map((r,i)=>row('run-'+r.id,escape(driver(r)),String(i+1).padStart(2,'0'),timeStr(r.time)+' &nbsp; '+carName(r.car,r.tune))).join(''):
      '<p class="driveNote">'+(this.loading?'Loading…':data?'No times yet. Set the first one.':'')+'</p>'
    const mine=data?.mine?'<p class="driveNote">Your best is '+timeStr(data.mine.time)+', place '+data.mine.rank+'.</p>'+row('share','Copy challenge link'):''
    return '<div class="stack">'+note+pick+rows+mine+
      '<p class="driveNote">Select a driver to race their ghost. Times are read from the recorded drive on the server.</p></div>'
  }
}
