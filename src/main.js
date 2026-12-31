import {profiles,pixelBudget} from './fidelity.js'
import {showPlates} from './plates.js'
import {warmDevice,loaderProgress} from './warmup.js'
import {Journey} from './journey.js'
import {StageRace,LEGS} from './stage-race.js'
import {Release} from './release.js'
import {FramePacer,frameRates} from './pacing.js'
import {nextScale,resolutionPlan,WorkTimer} from './driving-resolution.js'
import {stillSamples} from './lens.js'
import {impactRate,captureImpact,wreckDuration} from './incident.js'
import {designFor,normalizedPaint} from './livery.js'
import {SectorBook} from './sectors.js'
import {Trial} from './trial.js'
import {StageBook,stageStart} from './stages.js'
import {Progress,START_CAR,rewardName} from './progress.js'
import {Profile} from './profile.js'
import {Board} from './board.js'
import {climate} from './climate.js'
import {Renderer} from './renderer.js'
import {Drive,TICK} from './drive.js'
import {lineup,colours,paint} from './motor.js'
import {clamp,tunnelShade,sections,STAGE,SVEZIA,WORLD,routeName} from './route.js'
import {Input} from './input.js'
import {Keymap} from './keymap.js'
import {HUD} from './hud.js'
import {Menu} from './menu.js'
import {Duo} from './duo.js'
import {AudioDirector,tracks} from './audio.js'
import {Radio} from './radio.js'
import {Tally} from './tally.js'
import {Visit} from './visit.js'

const params=new URLSearchParams(location.search)
const staging=params.get('test')==='1'
const canvas=document.getElementById('world')
const loader=document.getElementById('load')
const saveKey='strada-passo-sera-1'
// Phones and tablets start with tilt steering and two thumb pedals.
const tiltFirst=()=>typeof DeviceMotionEvent!=='undefined'&&matchMedia('(pointer:coarse)').matches
function settings(){
  const p={
    sky:0,weather:0,layout:0,difficulty:0,camera:0,car:0,assist:0,gearbox:0,quality:0,dynamic:true,frameLimit:0,traffic:true,hands:true,imperial:true,vibration:false,cinematic:!matchMedia('(prefers-reduced-motion: reduce)').matches,motion:!matchMedia('(prefers-reduced-motion: reduce)').matches,
    steering:tiltFirst()?2:0,reach:1,controlSize:1,contrast:1,leftPedals:false,
    muted:false,track:0,source:0,rival:0,sfx:.8,music:.38,fps:false,best:0,paints:lineup.map(c=>c.tint),designs:lineup.map(car=>designFor(null,car.design)),tunes:lineup.map(()=>false)
  }
  if(staging)return p
  let data
  try{data=JSON.parse(localStorage.getItem(saveKey))}catch{}
  if(!data)return p
  // Source 2 was the player's own music app, withdrawn on 25 December 2026. It becomes the built-in soundtrack.
  if(data.source===2)data.source=0
  const caps={steering:2,reach:2,controlSize:2,contrast:2,layout:1,difficulty:1,sky:2,weather:3,car:lineup.length-1,assist:1,gearbox:1,camera:4,quality:profiles.length-1,frameLimit:2,rival:2,track:tracks.length-1,source:1}
  for(const key in p){
    const value=data[key]
    if(typeof value==='boolean'&&typeof p[key]==='boolean')p[key]=value
    if(typeof p[key]==='number'&&Number.isFinite(value)){
      if(key in caps)p[key]=clamp(Math.round(value),0,caps[key])
      else p[key]=clamp(value,0,key==='best'?1e6:1)
    }
  }
  p.paints=p.paints.map((col,i)=>normalizedPaint(colours,col,data.paints?.[i]))
  p.designs=lineup.map((car,i)=>designFor(data.designs?.[i],car.design))
  p.tunes=lineup.map((_,i)=>data.tunes?.[i]===true)
  if(!lineup[p.car])p.car=0
  return p
}
function fatal(e){
  console.error(e)
  loader.hidden=false;loader.className='error'
  document.getElementById('loadMessage').textContent=/webgl|context/i.test(e?.message)?
    'WebGL 2 is unavailable. Enable graphics acceleration in your browser and refresh this page.':
    'The game could not load. '+(e?.message||'Please check the game files and refresh.')
}
export class Strada {
  constructor(){
    this.prefs=settings()
    this.pacer=new FramePacer()
    this.hud=new HUD(name=>this.action(name))
    this.state=new Drive((type,data)=>this.event(type,data))
    this.trial=new Trial()
    this.stages=new StageBook(staging)
    this.progress=new Progress(staging,staging)
    this.stageRace=new StageRace(staging)
    this.unlocked=[]
    this.profile=new Profile(this,staging)
    this.board=new Board(this,staging)
    if(!this.progress.has('car',this.prefs.car))this.prefs.car=START_CAR
    this.sectors=new SectorBook(staging)
    this.journey=new Journey(staging)
    this.release=new Release(staging)
    this.audio=new AudioDirector(this.prefs)
    this.audio.onTrack=id=>{
      this.save()
      if(!this.menu.page)this.hud.toast('Now playing   /   '+tracks[id],3)
    }
    this.radio=new Radio(this,staging)
    this.tally=new Tally(staging)
    this.visit=new Visit((...names)=>this.tally.count(...names))
    this.tally.count('visit',matchMedia('(display-mode: standalone)').matches||navigator.standalone?'app':'',matchMedia('(pointer: coarse)').matches?'touch':'')
    this.keymap=new Keymap(staging)
    this.hud.keys=this.keymap
    // The loading screen lists the default keys. Show the player's own.
    const board=document.querySelector('.boarding')
    if(board&&this.keymap.custom){
      const k=id=>'<kbd>'+this.keymap.label(id)+'</kbd>'
      board.innerHTML='<span>'+k('throttle')+' Drive</span><span>'+k('left')+k('right')+' Steer</span><span>'+k('brake')+' Brake</span><span>'+k('camera')+' Camera</span><span><kbd>Esc</kbd> Menu</span>'
    }
    this.input=new Input(this)
    this.menu=new Menu(this)
    this.duo=new Duo(this,staging)
    this.hideHud=false
    this.record=false
    this.fps=0
    this.reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
    this.still=true;this.samples=0;this.saving=false
    this.step=0
    this.last=0;this.lastDraw=0;this.autoScale=.88;this.cooldown=0
    this.resetStats()
    this.frame=this.frame.bind(this)
    this.dirty=true
  }
  async prepare(){
    const report=loaderProgress(loader,document.getElementById('loadMessage'),!!window.__stradaFiles)
    report(0,'Opening the route')
    const game=this.game=new Renderer(canvas,v=>report(.54*v,v<.49?'Loading the landscape':'Preparing the road'))
    await Promise.all([game.prepare(this.prefs.quality,()=>{game.force=true;this.invalidate()}),this.trial.prepare(this.prefs.best,staging)])
    this.hud.chart.attach(game)
    this.workTimer=new WorkTimer(game.r.getContext())
    const sample=this.audio.surfaceMaps(game.rig.u,game.r,game.funivia?.run)
      .then(()=>{this.state.sampleWater=game.trails.sample=this.audio.sonic.water})
    if(this.prefs.car)await this.select(this.prefs.car)
    else this.applyDesign()
    this.applyPrefs()
    this.state.reset()
    this.journey.begin(this.state)
    report(.55,'Preparing the light')
    await Promise.all([sample,warmDevice(game,(v,stage)=>report(.55+.4*v,stage),this.prefs.camera===4)])
    report(.97,'Ready at Lago di Sera')
    game.draw(this.state,0,null,true)
    this.samples=1;this.dirty=false
    this.hud.update(this.state,performance.now(),0)
    report(1,'Ready at Lago di Sera')
    this.hud.root.hidden=staging&&!params.has('hud')
    if(staging)loader.hidden=true
    else{
      loader.classList.add('done')
      setTimeout(()=>loader.hidden=true,470)
    }
    this.ready=true
    this.visit.loaded(performance.now()/1000)
    this.duo.ready()
    // Bring in progress saved on the server. The game does not wait for it.
    this.profile.start()
    // A challenge link opens on the run it points at.
    const shared=/^#run=([A-Za-z0-9_-]{12})$/.exec(location.hash||'')
    if(shared&&!staging)this.board.ghost(shared[1]).then(run=>{
      if(!run||this.state.started)return
      this.challenge=run
      if(this.menu.page==='home')this.menu.go('challenge')
      else this.menu.show('challenge')
    })
    // Every visit begins on the start screen, unless an invitation has already opened its own page.
    if(!staging&&!this.menu.page)this.menu.show('home')
    this.lookForRelease()
    if(staging||import.meta.env.DEV||params.has('diagnostics')){
      Object.assign(window,{game,state:this.state,app:this,ready:true})
      if(staging)this.installStudio()
    }
    if(!staging)requestAnimationFrame(this.frame)
    const checkpoint=()=>this.state.pair?this.duo.checkpoint():this.journey.checkpoint(this.state,true)
    addEventListener('pagehide',()=>{checkpoint();this.visit.leave(this.state)})
    addEventListener('resize',()=>{this.plan=null;this.quality();game.resize();this.invalidate()})
    document.addEventListener('fullscreenchange',()=>{
      if(this.menu.page==='settings')this.menu.build()
    })
    document.addEventListener('visibilitychange',()=>{
      if(document.hidden)checkpoint()
      else this.lookForRelease()
      if(document.hidden&&this.state.started&&!this.menu.page&&!staging)this.menu.show('pause')
      this.audio.sleep(document.hidden)
      this.last=0
      this.clearInput()
      this.invalidate()
    })
    canvas.addEventListener('webglcontextlost',event=>{
      event.preventDefault()
      this.lost=true
      this.audio.sleep(true)
      if(!this.menu.page)this.menu.show('pause')
      loader.hidden=false;loader.className='error'
      document.getElementById('loadMessage').textContent='Graphics paused. Waiting for the browser to restore WebGL.'
    })
    canvas.addEventListener('webglcontextrestored',()=>{
      game.force=true
      this.workTimer=new WorkTimer(game.r.getContext())
      this.lost=false;this.last=0
      this.audio.sleep(false)
      loader.hidden=true
      this.invalidate()
    })
  }
  installStudio(){
    const g=this.game,s=this.state
    g.scale=1;g.nature.density=1;g.resize()
    // The test page can reach the game, to compare what the scenery worker built with the road itself.
    window.game=g
    window.show=(d=0,style='afternoon',view=0,orb=null,l=1.38)=>{
      s.select(g.car.data.variant??g.car.data.id)
      s.weather=g.rig.weather
      s.reset(d);s.l=l;s.lamps=tunnelShade(d)
      g.rig.style=style;g.camIndex=view
      this.hud.updatePrefs({...this.prefs,camera:view})
      g.force=true
      g.draw(s,0,orb)
      g.draw(s,0,orb)
      for(let i=1;i<Math.min(8,Number(params.get('samples')));i++)g.refine(s,i)
      this.hud.nextMap=0
      if(!this.hud.root.hidden)this.hud.update(s,performance.now(),0)
    }
    window.show()
  }
  save(){
    if(!staging)try{localStorage.setItem(saveKey,JSON.stringify(this.prefs))}catch{}
  }
  invalidate(){this.dirty=true}
  clearInput(){this.pacer.reset();this.input.clear();this.state.request=0;this.step=0;this.last=0;this.resetStats()}
  resetStats(){this.stats={start:0,count:0,steady:0,seconds:0,fast:0,lag:0}}
  // With no arguments, repeat what is in hand: the same stage in a time
  // trial, otherwise the whole route from the lake.
  restart(distance,mode=this.state.mode,stage=null,guest=null,heat=null){
    if(distance===undefined){
      heat=this.state.heat
      stage=mode==='trial'?this.state.stage:null
      distance=stage?stageStart(stage):0
      // A retry keeps the run it was racing.
      guest=this.trial.guest
    }
    this.trial.guest=mode==='trial'?guest:null
    this.visit.leave(this.state)
    if(mode!=='trial')stage=null
    this.state.difficulty=this.prefs.difficulty
    this.state.reset(distance,mode,stage,heat)
    this.trial.select(stage,this.stages.best(stage),staging)
    this.journey.begin(this.state)
    this.trial.start(this.state)
    this.sectors.result=null
    this.record=false
    this.unlocked=[]
    this.game.crashes.reset()
    this.hud.peer('')
    this.hud.expire(Infinity)
    this.game.trails.reset()
    this.game.leaves.reset()
    this.game.cockpit.repair?.()
    this.game.force=true
    this.hud.nextMap=0
    this.audio.bird=3
    this.menu.close()
    this.applyPrefs()
  }
  // Ask whether a newer release is out. The start screen and the pause menu offer it; on the road a
  // short notice says so once, outside timed runs.
  async lookForRelease(){
    const known=this.release.newer,said=this.release.state
    await this.release.check()
    if(this.release.newer===known){
      // Nothing new to offer, but the start screen says how the question went.
      if(this.release.state!==said&&this.menu.page==='home')this.menu.build()
      return
    }
    if(['home','pause'].includes(this.menu.page))this.menu.build()
    else if(!this.menu.page&&!this.state.racing&&!this.state.competing)this.hud.toast('New version available · pause to update',5)
  }
  async select(id){
    if(id===this.state.carId||(this.state.competing||this.state.racing)&&this.state.started)return
    await this.game.changeCar(id,this.prefs.paints[id])
    this.state.select(id)
    this.prefs.car=id
    this.applyDesign()
    this.save()
    this.invalidate()
  }
  applyDesign(){
    const id=this.state.carId
    this.game.car.setPaint(this.prefs.paints[id])
    this.state.railPaint=paint(this.prefs.paints[id]).toArray()
    this.game.car.setDesign(this.prefs.designs[id])
    this.state.tune=this.prefs.tunes[id]&&this.progress.has('tune',id)?1:0
  }
  setPaint(){
    this.applyDesign()
    this.save()
    this.invalidate()
  }
  quality(){
    const g=this.game,q=this.prefs.quality
    const rate=frameRates[this.prefs.frameLimit]||60
    if(!this.plan||q!==this.plan.profile||rate!==this.plan.rate){
      g.images?.select(q)
      this.plan=resolutionPlan(profiles[q],g.canvas.clientWidth,g.canvas.clientHeight,devicePixelRatio,rate)
      Object.assign(this.plan,{profile:q,rate})
      this.autoScale=this.plan.initial
      this.cooldown=0
    }
    const {view,scale,mirrorScale,driving}=pixelBudget(q,this.autoScale,this.still,this.prefs.dynamic)
    if(g.view!==view||g.scale!==scale||g.mirrorScale!==mirrorScale||g.adaptive!==driving){
      this.workTimer?.reset()
      g.setFidelity(view,scale,mirrorScale,driving)
    }
  }
  applyPrefs(){
    const p=this.prefs,g=this.game,s=this.state
    const light=s.pair&&this.duo.setup||p
    const style=['journey','afternoon','sunset'][light.sky]
    if(g.rig.style!==style||g.rig.weather!==light.weather)g.force=true
    s.weather=g.rig.weather=light.weather
    climate(s,light.weather,s.d)
    g.rig.style=style
    g.camIndex=p.camera;g.motion=p.motion
    if(s.pair||!p.cinematic||this.reducedMotion.matches)s.incident=null
    g.cockpit.imperial=!!p.imperial
    g.cockpit.hands=p.hands
    this.quality()
    s.assist=p.assist?'sport':'tour'
    s.manual=p.gearbox===1
    if(!s.manual)s.request=0
    if(!s.competing)s.difficulty=p.difficulty
    // A special stage is closed to traffic.
    if(WORLD!=='italia'&&globalThis.document)document.title='Avanti! · '+routeName
    s.trafficEnabled=p.traffic&&!SVEZIA&&!s.racing&&!s.competing&&!s.pair
    s.updateTraffic(0)
    this.trial.show(s,p.rival)
    this.audio.apply()
    this.radio.level()
    this.radio.show()
    this.hud.updatePrefs(p)
    this.hud.nextMap=0
    this.save()
    this.invalidate()
  }
  async fullscreen(){
    try{
      if(document.fullscreenElement)await document.exitFullscreen()
      else await document.documentElement.requestFullscreen()
    }catch{this.hud.toast('Fullscreen is unavailable in this browser')}
    this.invalidate()
  }
  async photo(){
    if(this.saving||this.lost||this.menu.page!=='photo')return
    const {state:s,game:g}=this
    const orbit=this.menu.orbit
    const button=this.menu.root.querySelector('[data-action="download"]')
    const label=button?.innerHTML
    const name=sections[Math.min(sections.length-1,s.sector)].name
    const pixels=matchMedia('(pointer:coarse)').matches?2073600:3686400
    this.saving=true
    if(button){button.disabled=true;button.textContent='Exposing…'}
    try{
      g.resize(pixels)
      g.draw(s,s.time,{...orbit},true)
      // One GPU submission per refresh keeps large captures responsive.
      for(let i=1;i<stillSamples(orbit,true);i++){
        await new Promise(resolve=>requestAnimationFrame(resolve))
        if(this.lost||this.menu.page!=='photo'||this.menu.orbit!==orbit||g.force)return
        g.refine(s,i)
      }
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'))
      if(!blob)throw new Error('Empty image')
      const a=document.createElement('a')
      a.href=URL.createObjectURL(blob)
      a.download='Avanti - '+name+' - '+Date.now()+'.png'
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),3000)
    }catch(error){
      console.warn('Photo unavailable',error)
      this.hud.toast('Could not save this photo')
    }finally{
      if(button){button.disabled=false;button.innerHTML=label}
      this.saving=false
      if(!this.lost)g.resize()
      this.invalidate()
    }
  }
  action(name){
    if(!this.ready||this.menu.page)return
    const s=this.state,p=this.prefs
    if(name==='pause'||name==='photo'){
      this.audio.cue('confirm')
      this.menu.show(name)
    }
    if(name==='sound'){
      p.muted=!p.muted
      this.applyPrefs()
      this.audio.cue('tap')
    }
    if(name==='hud'){
      this.hideHud=!this.hideHud
      this.hud.root.hidden=this.hideHud
      this.hud.nextMap=0
    }
    if(name==='recover')s.recover()
    if(name==='upshift'||name==='downshift')s.paddle(name==='upshift'?1:-1)
    if(name==='pilot'){
      if(s.competing)this.hud.toast('Cruise is off during races')
      else if(s.racing)this.hud.toast('Cruise is off during time trials')
      else s.toggleCruise()
    }
    if(name==='camera'){
      if(s.wrecked&&s.incident){s.incident=null;this.invalidate();return}
      p.camera=(p.camera+1)%5
      this.applyPrefs()
    }
    if(name==='next'){
      p.muted=false
      if(!p.music)p.music=.38
      // With Apple Music chosen the key skips there, never in the built-in set.
      if(this.radio.on)this.radio.skip().then(ok=>{if(!ok)this.hud.toast('Open Radio from Pause to pick your music',3)})
      else this.audio.switchTrack((p.track+1)%tracks.length)
      this.applyPrefs()
    }
    if(name==='prev'&&this.radio.on)this.radio.skip(-1)
    if(name==='radioOpen'){this.menu.show('pause');this.menu.go('radio');this.radio.open();return}
    if(name==='music'&&this.radio.on)this.radio.toggle().then(ok=>{if(!ok)this.hud.toast('Open Radio from Pause to pick your music',3)})
    if(name==='full')this.fullscreen()
    this.invalidate()
  }
  event(type,data){
    const {state:s,hud,game:g}=this
    this.audio.cue(type,data)
    if(type==='start'&&!s.pair)this.visit.start(s)
    if(type==='finish'&&!s.pair)this.visit.finish()
    if(type==='start'&&!s.pair)this.tally.count(s.competing?'race':s.racing?'trial':'drive','car'+s.carId)
    if(type==='finish'&&(s.racing||s.competing))this.tally.count('finish')
    if(type==='blowout')this.input.feedback.blowout()
    if(type==='impact'){
      hud.expire(Infinity)
      if(data.critical)s.incident=captureImpact(s,data,!s.pair&&this.prefs.cinematic&&!this.reducedMotion.matches)
      this.input.feedback.impact(data)
      g.crashes.impact(data)
      g.cockpit.impact?.(data)
      if(data.penalty>0)hud.toast('Impact   +'+data.penalty+' s',1.45)
    }
    if(type==='recover'){
      this.input.feedback.stop()
      g.crashes.reset(s)
      g.trails.reset()
      g.leaves.reset()
      g.cockpit.repair?.()
      g.force=true
      hud.toast(data?.penalty?'Car repaired   +'+data.penalty+' s':'Car repaired',1.55)
    }
    if(type==='shiftLimit')hud.toast('Too fast for that gear',1.18)
    if(type==='pilot')this.audio.cue(data?'confirm':'back')
    // Free drive earns the road a sector at a time, wherever the drive began.
    const toured=()=>{
      const index=s.sector-1
      // The six sectors are those of Passo Sera, not the parts of another road.
      if(WORLD!=='italia'||s.racing||s.competing||s.pair||s.entry>index*STAGE+100)return []
      return this.progress.record({kind:'sector',index})
    }
    if(type==='split'){
      const earned=toured()
      if(earned.length){
        hud.toast(earned.map(a=>a.name+(a.unlocks.length?' · Unlocked '+a.unlocks.map(rewardName).join(', '):'')).join('   /   '),6)
        this.profile.push()
      }else hud.toast(this.sectors.notice(s,this.trial,this.prefs.rival),3)
    }
    // A pursuit start: the last seconds on the line, then go.
    if(type==='count'){
      hud.toast(data?'Start in '+data:'Go',data?1.2:1)
      this.audio.cue(data?'tap':'confirm')
    }
    if(type==='finish'){
      if(s.pair){this.menu.show('duoFinish');return}
      // Achievements. A timed run counts only when it is valid.
      const peak=s.peak
      this.unlocked=this.progress.record(
        s.heat&&s.heat.leg+1<LEGS?{}:
        s.competing?{kind:'race',place:s.race.place}:
        s.racing&&s.valid&&s.stage?{kind:'stage',id:s.stage.id,penalty:s.penalty,time:s.timing,pace:this.trial.paceTime,peak,weather:this.prefs.weather}:
        s.racing&&s.valid?{kind:'tour',time:s.timing,peak,weather:this.prefs.weather}:
        {})
      if(!s.racing&&!s.competing)this.unlocked=toured()
      if(s.racing&&s.valid&&s.stage)this.record=this.stages.submit(s.stage,s.timing)
      else if(s.racing&&s.valid&&(!this.prefs.best||s.timing<this.prefs.best)){
        this.record=true;this.prefs.best=s.timing;this.save()
      }
      if(s.heat)this.stageRace.finish(s.heat,s.race)
      this.journey.finish(s)
      this.sectors.finish(s,this.trial,this.prefs.rival)
      this.trial.finish(s,this.record,!staging)
      // Save progress, then put a new personal best on the leaderboard.
      const sent=this.trial.sent,board=s.stage?s.stage.id:'tour',car=s.carId,tune=s.tune
      // Tour handling adds grip, so its times stay off the shared board.
      const aided=s.assist==='tour'
      if(sent&&aided)this.board.notice='Personal best saved. Leaderboard times need Sport handling.'
      this.profile.push().then(()=>sent&&!aided&&this.board.submit(board,car,tune,sent))
      this.menu.show('finish')
    }
  }
  measure(now,dt){
    const f=this.stats
    const target=frameRates[this.prefs.frameLimit]||60
    if(!f.start){f.start=now;return}
    f.count++
    // Include every interval in displayed FPS. Use only normal frame
    // intervals to decide whether fewer shaded pixels would actually help.
    if(dt>0&&dt<.157){
      f.steady++;f.seconds+=dt
      if(dt*target>1.32)f.lag++
      if(dt*target<1.08)f.fast++
    }
    const elapsed=now-f.start
    if(elapsed<1160)return
    this.fps=1000*f.count/elapsed
    if(this.prefs.dynamic&&now>this.cooldown&&f.seconds>.59){
      const next=nextScale(this.autoScale,this.plan,f,target,this.workTimer.cost())
      if(next!==this.autoScale){
        this.cooldown=now+(next>this.autoScale?3390:1060)
        this.autoScale=next
        this.quality()
      }
    }
    this.resetStats()
  }
  frame(now){
    requestAnimationFrame(this.frame)
    if(document.hidden||this.lost||this.saving)return
    const s=this.state,g=this.game
    const seconds=this.last?(now-this.last)*.001:0
    this.last=now
    const input=this.input.read()
    if(s.pair)this.duo.tickGate()
    if(g.look.update(input,seconds,!!this.menu.page,this.reducedMotion.matches))this.invalidate()
    const parked=!s.pair&&!s.time&&!s.started&&!s.autopilot&&s.rain<.01&&
      !input.brake&&!input.hand&&!input.throttle&&!input.turn
    const still=!!this.menu.page||parked||this.duo.locked
    if(this.still!==still){
      this.still=still
      this.dirty=true
      this.fps=0
      this.resetStats()
      this.quality()
    }
    if(!still){
      this.step+=clamp(seconds,0,.1)
      while(this.step>=TICK&&!s.finished){
        const budget=TICK/impactRate(s)
        if(this.step<budget)break
        this.step-=budget
        s.tick(input)
        this.input.feedback.sample(s,TICK)
        if(s.racing)this.trial.tick(s)
        if(s.wrecked&&s.wreckTime>wreckDuration)s.recover()
      }
      this.journey.checkpoint(s)
      this.visit.drive(s)
      this.input.feedback.flush(now)
      if(s.racing&&!s.finished)this.trial.show(s,this.prefs.rival)
      const active=!!s.pair||s.wrecked||s.autopilot||Math.abs(s.vel)>.12||s.idle<1.6||(s.racing||s.competing)&&s.started
      if(!active&&!this.dirty&&now-this.lastDraw<65)return
      if(!this.pacer.present(now,frameRates[this.prefs.frameLimit],this.dirty||s.finished))return
      if(active)this.measure(now,(now-this.lastDraw)*.001)
      else{this.fps=0;this.resetStats()}
      this.audio.update(s)
      if(!this.hud.root.hidden){
        if(s.pair&&now>=this.hud.nextMap)this.hud.peer(this.duo.status())
        this.hud.update(s,now,this.fps)
      }
    }else{
      if(!this.menu.page&&this.dirty){
        this.audio.update(s)
        if(!this.hud.root.hidden)this.hud.update(s,now,0)
      }
      this.hud.expire(now)
      if(!this.dirty){
        if(this.samples<stillSamples(this.menu.page==='photo'?this.menu.orbit:null))g.refine(s,this.samples++)
        return
      }
    }
    this.lastDraw=now
    this.dirty=false
    this.samples=1
    const measure=!still&&this.prefs.dynamic&&this.workTimer.begin()
    try{g.draw(s,s.time,this.menu.page?this.menu.orbit:null,still)}
    finally{if(measure)this.workTimer.end()}
  }
}

async function start(){
  const release=showPlates(loader)
  try{const app=new Strada();await app.prepare()}finally{release()}
}
// Keep what the game has loaded, so an installed copy starts without a
// network. Never in the studio and test builds, and never fatal.
function keepOffline(){
  if(staging||!globalThis.navigator?.serviceWorker||location.protocol!=='https:')return
  addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}),{once:true})
  if(document.readyState==='complete')navigator.serviceWorker.register('/sw.js').catch(()=>{})
}
export function launch(){keepOffline();return start().catch(fatal)}
