import {groups,preferenceRows,touchLabels,adjustVolume,lockReason} from './settings.js'
import {qualityNames} from './fidelity.js'
import {difficultyNames} from './race.js'
import {raceTable,raceResult,overallTable} from './classification.js'
import {icon,brand} from './icons.js'
import {apertures,focusLabels,cabinFocus} from './lens.js'
import {interiorFirst,limitView,photoCount,photoLabels,photoView} from './photo-views.js'
import {OrbitGesture} from './orbit.js'
import {lookouts} from './lookouts.js'
import {sections,LENGTH,STAGE,SVEZIA,RIVIERA,WORLD,routeName,bridges,tunnels,altitude,clamp,timeStr,finishName} from './route.js'
import {lineup,colours,garage} from './motor.js'
import {designOptions,designFor,raceNumbers} from './livery.js'
import {weatherNames} from './climate.js'
import {tracks} from './audio.js'
import {actions,fixedLabels} from './keymap.js'
import {stages,nextStage,stageById,stageStart,stageLength} from './stages.js'
import {guide,sorted} from './guide.js'
import {LEGS,MAX_GAP,legName,overall} from './stage-race.js'
import {achievements,rewardName,medalNames,medalTime,medalFor} from './progress.js'
import {boards,carName,driver} from './board.js'
// Text that did not come from this code is written into the page as text, never as markup.
const plain=s=>String(s??'').replace(/[&<>"']/g,c=>'&#'+c.charCodeAt(0)+';')
const $=id=>document.getElementById(id)
const row=(id,label,pic,right='')=>'<button class="row" data-action="'+id+'">'+(pic?.startsWith('#')?'<span class="ordinal">'+pic.slice(1)+'</span>':pic?icon(pic):'')+'<span>'+label+'</span>'+(right?'<span class="end">'+right+'</span>':'')+'</button>'
// A row for something not yet earned. It names what will open it, and leads to how.
const lockedRow=(label,need)=>'<button class="row locked" data-action="'+(need?'award-'+need.id:'locked')+'">'+icon('lock')+'<span>'+label+'</span><span class="end">'+(need?need.text:'Locked')+'</span></button>'
const adjust=(id,label,right,pic)=>row(id,label,pic,icon('left',14)+right+icon('arrow',14))
const hints=(...list)=>'<div class="hints">'+list.map(([id,label,key])=>'<button data-action="'+id+'"><kbd>'+key+'</kbd>'+label+'</button>').join('')+'</div>'
const stats=list=>'<div class="dataRows">'+list.map(([label,val])=>'<div><span>'+label+'</span><b>'+val+'</b></div>').join('')+'</div>'
const labels={
  ...touchLabels,
  layout:['Full','Minimal'],difficulty:difficultyNames,
  quality:qualityNames,frameLimit:['60 FPS','30 FPS','Display'],
  sky:['Journey','Afternoon','Sunset'],weather:weatherNames,
  camera:['Chase','Wide','Hood','Bumper','Cockpit'],
  track:tracks,source:['Built-in','Apple Music'],assist:['Tour','Sport'],gearbox:['Automatic','Paddles'],rival:['Auto','Pace car','Off']
}
function drawRoute(s,imperial,bookmark){
  const c=$('routeMap').getContext('2d')
  const W=932,H=224
  c.clearRect(0,0,W,H)
  const points=[]
  for(let i=0;i<=480;i++){
    const d=i*50
    points.push([23+i/480*(W-46),156-.343*altitude(d)])
  }
  c.save()
  c.lineWidth=1.5
  c.strokeStyle='#ffffff21'
  for(let i=0;i<5;i++){
    c.beginPath();c.moveTo(0,40*i+26);c.lineTo(W,40*i+26);c.stroke()
  }
  c.beginPath()
  c.moveTo(23,182)
  points.forEach(([x,y])=>c.lineTo(x,y))
  c.lineTo(W-23,182);c.closePath()
  const g=c.createLinearGradient(0,31,0,H)
  g.addColorStop(0,'#ffb51256');g.addColorStop(1,'#ffb51202');c.fillStyle=g;c.fill()
  // Bars beneath the longitudinal elevation profile share the portal
  // and abutment stations of the actual road meshes.
  for(const [list,tint] of [[bridges,'#84d5eaad'],[tunnels,'#dadfda7a']]){
    c.fillStyle=tint
    for(const [a,b] of list)c.fillRect(23+a*(W-46)/LENGTH,171,(b-a)*(W-46)/LENGTH,6)
  }
  c.lineJoin='round'
  c.lineWidth=5.1
  const p=Math.round(480*s.d/LENGTH)
  for(const [color,arr] of [['#fff9',points],['#ffb512',points.slice(0,p+1)]]){
    c.strokeStyle=color;c.beginPath();arr.forEach(([x,y])=>c.lineTo(x,y));c.stroke()
  }
  for(let j=0;j<=6;j++){
    const [x,y]=points[j*80]
    c.fillStyle=j*80<=p?'#ffb512':'#eee';c.beginPath();c.arc(x,y,7,0,Math.PI*2);c.fill()
    c.font='21px Bahnschrift,Arial';c.textAlign='center';c.fillText(imperial?(4*j*.621371).toFixed(j===0?0:1):String(4*j),x,214)
  }
  if(bookmark){
    const [x,y]=points[Math.round(480*bookmark/LENGTH)]
    c.strokeStyle='#81f3e7';c.lineWidth=4
    c.beginPath();c.moveTo(x,y-12);c.lineTo(x+12,y);c.lineTo(x,y+12);c.lineTo(x-12,y);c.closePath();c.stroke()
  }
  const [x,y]=points[p]
  c.strokeStyle='#ffd854';c.lineWidth=4;c.beginPath();c.arc(x,y,12,0,Math.PI*2);c.stroke()
  c.fillStyle='#ffb512';c.beginPath();c.arc(x,y,5,0,Math.PI*2);c.fill()
  c.restore()
}
export class Menu {
  constructor(app){
    this.app=app
    this.root=$('overlay')
    this.index=0;this.page='';this.history=[];this.group=0
    this.root.addEventListener('input',e=>adjustVolume(this,e.target,false))
    this.root.addEventListener('change',e=>adjustVolume(this,e.target,true))
    this.root.addEventListener('keydown',e=>{
      // The global bindings ignore inputs so arrow keys operate the slider.
      if(e.target.type==='range'&&e.key==='Escape'){
        e.preventDefault()
        e.stopPropagation()
        this.act('back')
      }
    })
    this.root.addEventListener('focusin',e=>{
      const row=e.target.closest('.row')
      if(row&&this.items?.includes(row))this.highlight(this.items.indexOf(row),false)
    })
    this.root.addEventListener('pointerover',e=>{
      const b=e.target.closest('.row')
      if(b&&e.pointerType!=='touch'&&this.items.includes(b))this.highlight(this.items.indexOf(b),false,false)
    })
    this.root.addEventListener('click',e=>{
      const button=e.target.closest('button[data-action]')
      if(button&&!button.disabled&&button.getAttribute('aria-disabled')!=='true'){
        const {action}=button.dataset
        const end=button.querySelector('.end')
        const less=end?.firstElementChild?.contains(e.target)
        if(this.items?.includes(button))this.index=this.items.indexOf(button)
        this.act(action,less?-1:1)
        button.blur()
      }
    })
    this.gesture=new OrbitGesture()
    const canDrag=()=>['photo','garage','workshop'].includes(this.page)&&!this.app.saving
    this.root.addEventListener('pointerdown',e=>{
      if(!canDrag()||e.target.closest('button,.panel,.hints'))return
      if(!this.gesture.start(e.pointerId,e.clientX,e.clientY))return
      this.root.setPointerCapture(e.pointerId)
      this.root.classList.add('dragging')
    })
    this.root.addEventListener('pointermove',e=>{
      if(canDrag()&&this.gesture.move(this.orbit,e.pointerId,e.clientX,e.clientY))this.app.invalidate()
    })
    const release=e=>{
      if(this.gesture.end(e.pointerId))this.root.classList.remove('dragging')
    }
    for(const ev of ['pointerup','pointercancel','lostpointercapture'])this.root.addEventListener(ev,release)
    this.root.addEventListener('wheel',e=>{
      if(!canDrag()||e.target.closest('.panel,.hints'))return
      e.preventDefault()
      this.zoom(e.deltaY*.034)
    },{passive:false})
  }
  zoom(step){
    if(this.app.saving)return
    this.orbit.fov=clamp(this.orbit.fov+step,18,72)
    this.app.invalidate()
  }
  show(page,select=0){
    this.app.clearInput()
    this.app.audio.paused(true)
    this.gesture.clear()
    this.page=page
    this.index=select
    this.root.hidden=false
    $('hud').hidden=true
    const narrow=['pause','photo'].includes(page)
    this.root.className=page+(narrow?'':' wide')
    if(page==='photo'){
      this.photoIndex=this.app.prefs.camera===4?interiorFirst:0
      this.orbit=photoView(this.photoIndex,this.app.state.carId)
    }else if(page==='garage'||page==='workshop'){
      if(!this.orbit?.garage)this.orbit={azimuth:.759,pitch:.205,radius:7.78,height:.66,fov:37,shift:.193,garage:true}
    }else if(page==='finish'){
      this.orbit={azimuth:-.412,pitch:.176,radius:5.72,height:1.04,fov:46,shift:.186,finish:true}
    }else this.orbit={azimuth:.137,pitch:.246,radius:5.89,height:.966,fov:43,shift:.194}
    this.build()
    this.app.invalidate()
  }
  go(page,select=0){
    this.history.push([this.page,this.index])
    this.show(page,select)
  }
  back(){
    if(!this.page)return
    // The start screen is where the menus begin: there is nothing behind it.
    if(this.page==='home'&&!this.history.length)return
    if(this.page==='lobby')this.app.duo.closeWaiting()
    if(this.page==='duoFinish'){this.app.duo.disconnect();return}
    if(this.history.length){
      const [p,i]=this.history.pop()
      this.show(p,i)
    }else if(this.page==='finish')this.app.restart()
    else this.close()
  }
  close(){
    this.page=''
    this.history=[]
    this.root.hidden=true
    this.root.replaceChildren()
    this.app.clearInput()
    this.app.audio.paused(false)
    $('hud').hidden=this.app.hideHud
    this.app.invalidate()
  }
  // Finish a key capture started on the Controls page. Esc cancels.
  bind(code){
    const id=this.capture
    if(!id)return
    this.capture=null
    const swapped=code==='Escape'?'':this.app.keymap.assign(id,code)
    this.bindNote=swapped===null?'That key cannot be used. Pick a letter, a number, Space or Shift.':swapped?'Swapped with '+swapped+'.':''
    this.app.audio.cue('tap')
    this.build()
  }
  // Draw the page again with the same row selected and the list where it was.
  rebuild(){
    const chosen=this.items?.[this.index]?.dataset.action
    const list=()=>[...this.root.querySelectorAll('.panel,.panel>nav,.panel>.stack')]
    const tops=list().map(e=>e.scrollTop)
    this.build()
    const at=this.items.findIndex(e=>e.dataset.action===chosen)
    if(at>=0)this.highlight(at,false,false)
    list().forEach((e,i)=>{e.scrollTop=tops[i]||0})
  }
  // A short timed run, first on the start screen: the next stage, with roughly how long it takes.
  quickRun(label='Quick run'){
    const stage=nextStage(this.app.progress),pace=this.app.trial.paceFor(stage)
    return row('quick',label,'timer',stage.name+(pace?' &nbsp; about '+Math.max(1,Math.round(pace/60))+' min':''))
  }
  // Which release this is, its date, and whether a later one is out.
  about(){
    const parts=this.app.release.about
    return parts.length?'<p class="about'+(this.app.release.newer?' behind':'')+'">'+parts.map(t=>'<span>'+t+'</span>').join('')+'</p>':''
  }
  build(){
    const {state:s,prefs:p}=this.app
    const song=this.app.radio?.control
    if(this.app.radio)this.app.radio.drawn=song?song.label+song.title:''
    const songRow=song?row('radio-toggle',song.label,song.icon,song.title):''
    if(this.page!=='controls')this.capture=this.bindNote=null
    const event=s.racing||s.competing
    const labelsMap={home:'Start',quit:'Quit',lobby:'Private drive',duoFinish:'Punta Stella',exitPair:'End drive?',pause:'Pause',race:'Road race',standings:'Standings',endRace:'Leave race',settings:'Settings',garage:'Garage',workshop:'Design',controls:'Controls',route:'The route',lookouts:'Scenic starts',viewpoint:'Travel',trial:'Time trial',stages:'Time trial',awards:'Achievements',award:'How to',profile:'Player',radio:'Radio',board:'Leaderboard',challenge:'Challenge',finish:'Finish',splits:'Sector times',restart:'Restart',endTrial:'Leave trial',travel:'Travel',bookmark:'Continue'}
    const km=km=>(km*(p.imperial?.621371:1)).toFixed(1)+(p.imperial?' mi':' km')
    const car=s.car
    const progress=this.app.progress
    const gate=(kind,id,label,html)=>{const need=progress.needs(kind,id);return need?lockedRow(label,need):html}
    const mark=this.app.journey.option(s)
    const bookmark=mark?row('bookmark','Saved drive','pin',km(mark/1000)):''
    const times=s.sectorTimes.length?row('splits','Sector times','flag'):''
    const normalHints=hints(['resume','Drive','W'],['select','Select','Enter'],['back','Back','Esc'])
    const backHint=hints(['select','Select','Enter'],['back','Back','Esc'])
    const tour=this.app.stageRace.saved,legNote=tour?'Stage '+(tour.leg+1)+' of '+LEGS:''
    let body='',footer=normalHints
    if(this.page==='home'){
      // The start screen: choose the car, the music and what to drive before the engine starts.
      const saved=this.app.journey.saved,offer=this.app.release.offer
      body='<nav>'+(offer?row('update',offer[0],'restart',offer[1]):'')+this.quickRun()+row('drive','Free drive','road',routeName+' &nbsp; '+km(LENGTH/1000))+
        (saved?row('bookmarkNow','Resume last drive','pin',km(saved/1000)):'')+
        row('garage','Car','car',car.name)+
        row('trial',SVEZIA?'Special stages':'Time trial','timer')+
        (SVEZIA||RIVIERA?'':gate('mode','race','Road race',row('race','Road race','chequers',legNote)))+
        (this.app.duo.online?row('lobby','Private drive','duo'):'')+
        songRow+row('radio','Music','music',song?'Apple Music':this.app.radio.label)+
        row('worlds','Roads','flag',routeName)+
        row('awards','Achievements','flag',progress.count+' / '+achievements.length)+row('profile','Player','duoKey',plain(this.app.profile.name)||(this.app.profile.linked?'Saved':''))+
        row('settings','Settings','tune')+row('controls','Controls','controls')+'</nav>'
      footer=hints(['select','Select','Enter'])
    }
    if(this.page==='pause'){
      const challenge=s.competing?row('standings','Standings','chequers',s.race.place+' / '+s.race.total)+row('endRace','Leave race','road'):
        (s.racing||SVEZIA||RIVIERA?'':gate('mode','race','Road race',row('race','Road race','chequers',legNote)))+row('trial',s.racing?'Leave time trial':SVEZIA?'Special stages':'Time trial','timer')
      body='<nav>'+row('resume','Resume','resume')+(event&&s.started?'':row('garage','Change car','car'))+
        (!event&&this.app.duo.online?row('lobby','Private drive','duo'):'')+bookmark+row('route','Route map','pin')+challenge+times+
        (event||s.pair?'':row('worlds','Roads','flag',routeName))+
        row('awards','Achievements','flag',progress.count+' / '+achievements.length)+row('profile','Player','duoKey',plain(this.app.profile.name)||(this.app.profile.linked?'Saved':''))+row('photo','Photo mode','photo')+songRow+row('radio','Radio','music',song?'Apple Music':this.app.radio.label)+row('settings','Settings','tune')+row('controls','Controls','controls')+row('restart','Restart','restart')+row('quit','Quit to start screen','close')+
        (this.app.release.offer&&!(event&&s.started)?row('update',this.app.release.offer[0],'restart',this.app.release.offer[1]):'')+'</nav>'
      if(s.pair){
        const t=s.pair.peer
        body='<nav>'+row('resume','Resume','resume')+
          (t.active?row('duo-regroup','Regroup','duo'): '')+
          row('photo','Photo mode','photo')+row('settings','Settings','tune')+row('controls','Controls','controls')+
          row('exitPair','End private drive','close')+'</nav>'
      }
      footer=hints(['select','Select','Enter'],['resume','Resume','Esc'])
      if(matchMedia('(pointer:coarse)').matches){
        const shortcuts=[['repairDrive','Repair','R']]
        if(!event)shortcuts.unshift(['pilotDrive',s.autopilot?'Stop cruise':'Cruise','V'])
        footer=hints(...shortcuts)
      }
    }
    if(this.page==='lobby'){
      body=this.app.duo.markup(adjust)
      footer=this.app.duo.waiting?(!this.app.duo.busy?'':hints(['back','Cancel','Esc'])):hints(['back','Back','Esc'])
    }
    if(this.page==='duoFinish'||this.page==='exitPair'){
      const done=this.page==='duoFinish'
      body='<div class="stack"><p class="driveNote">'+(done?'You reached the lighthouse. Stay connected while the other car finishes, or end the drive for both cars.':'Both drivers will return to solo mode.')+'</p>'+
        (done?'':row('resume','Keep driving','resume'))+row('duo-leave','End for both','close')+'</div>'
      footer=done?'':backHint
    }
    if(this.page==='controls'){
      const map=this.app.keymap
      const keyRow=([id,name])=>'<button class="row bind'+(this.capture===id?' listening':'')+'" data-action="bind-'+id+'"><span>'+name+'</span><span class="end">'+
        (this.capture===id?'<em>Press a key · Esc cancels</em>':'<kbd>'+map.label(id)+'</kbd>'+(fixedLabels[id]?'<kbd>'+fixedLabels[id]+'</kbd>':''))+'</span></button>'
      body='<div class="stack"><p class="bindNote" role="status">'+(this.bindNote||'Select an action, then press the key you want for it. Arrow keys always steer and Esc always pauses.')+'</p>'+
        '<nav class="bindList" aria-label="Keyboard">'+actions.map(keyRow).join('')+
        (map.custom?'<button class="row bind" data-action="bind-reset"><span>Reset keys to defaults</span></button>':'')+'</nav>'+
        '<div class="detail">Controller · Left stick to steer. Triggers for throttle and brake. Right stick to look around or pull it down to look back. LB and RB shift in Paddles mode. A for the handbrake, Y for camera, X for recovery and Menu to pause. In Photo mode, press C to cycle through three exterior views and four cabin views. Use F and G or LB and RB for aperture and focus.</div></div>'
      if(matchMedia('(pointer:coarse)').matches){
        const sliding=p.steering===0
        body='<div class="stack touchGuide">'+
          [['steer','Steer',p.steering===2?'Hold the device in landscape and turn it like a steering wheel. Level is straight ahead.':sliding?'Slide the wheel left or right. Release to centre it.':'Hold either direction. Slide between the two buttons to turn.'],
          ['brake','Pedals','Press the tall pedal for power or the wide one to brake. Hold the brake at a stop to reverse. Slide down to ease off.'],
          ['rear','Cameras','Tap the viewfinder to switch views. Hold the mirror to look behind you.'],
          ['tune','Customise','Open Settings and select Touch to move the pedals or change steering and control size.'],
          ['restart','Repair','Tap a damage warning to repair your car. You can also choose Repair from Pause.']].map(([pic,title,desc])=>
            '<div>'+icon(pic)+'<div><b>'+title+'</b><p>'+desc+'</p></div></div>').join('')+'</div>'
      }
      footer=hints(['back','Back','Esc'])
    }
    if(this.page==='settings'){
      body=preferenceRows(this.app,labels,this.group)
      footer=hints(['nextTab','Category','Q / E'],['decrease','Less','←'],['increase','More','→'],['back','Back','Esc'])
    }
    if(this.page==='garage'){
      const paint=p.paints[s.carId],tuneLabel=lineup[s.carId].tuned?'Performance version':'Clubsport tune'
      body='<div class="stack"><div class="kicker">Verona &nbsp; / &nbsp; '+car.year+'</div><div class="subhead">'+car.name+'</div><div class="detail">'+car.type+'</div>'+
       stats([['Power',car.power+' hp'],['Curb weight',car.weight.toLocaleString('en-US')+' kg'],['Top speed',Math.round(car.speed*(p.imperial?.621371:1))+(p.imperial?' mph':' km/h')]])+
       '<div class="kicker">'+colours[paint][0]+'</div><div class="swatches">'+colours.map(([label,hex],i)=>'<button data-action="paint-'+i+'" aria-label="'+label+'" title="'+label+'" class="swatch '+(i===paint?'on':'')+'" style="--color:'+hex+'"></button>').join('')+'</div>'+
       garage.map((i,n)=>gate('car',i,lineup[i].name,row('car-'+i,lineup[i].name,'#0'+(n+1),s.carId===i?icon('check'):''))).join('')+
       gate('tune',s.carId,tuneLabel,adjust('tune',tuneLabel,p.tunes[s.carId]?'On':'Off','tune'))+
       row('workshop','Customise','tune',icon('arrow',15))+'</div>'
      footer=hints(['decrease','Paint','←'],['increase','Paint','→'],['front','Rotate','C'],['back','Done','Esc'])
    }
    if(this.page==='workshop'){
      const paint=p.paints[s.carId]
      const order=p.designs[s.carId]
      body='<div class="stack"><div class="kicker">Verona &nbsp; / &nbsp; '+car.name+'</div><div class="subhead">'+colours[paint][0]+(order[0]===2?' &nbsp; Nº '+raceNumbers[s.carId]:'')+'</div>'+
        '<div class="swatches">'+colours.map(([label,hex],i)=>'<button data-action="paint-'+i+'" aria-label="'+label+'" title="'+label+'" class="swatch '+(i===paint?'on':'')+'" style="--color:'+hex+'"></button>').join('')+'</div>'+
        adjust('repaint','Colour',colours[paint][0])+
        designOptions.map((choices,i)=>adjust('order-'+i,['Livery','Finish','Wheels'][i],choices[order[i]])).join('')+
        row('factory','Restore original','restart')+'</div>'
      footer=hints(['decrease','Prev','←'],['increase','Next','→'],['front','Rotate','C'],['back','Done','Esc'])
    }
    if(this.page==='route'){
      body='<div class="stack"><div class="kicker">'+routeName+' &nbsp; / &nbsp; '+km(LENGTH/1000)+'</div><canvas id="routeMap" width="932" height="224"></canvas>'+bookmark+
       (event||SVEZIA||RIVIERA?'':row('lookouts','Scenic starts','view',icon('arrow',15)))+
       sections.map((v,i)=>row('sector-'+i,v.name,'#0'+(i+1),km(i*STAGE/1000))).join('')+
       '<p class="detail">'+(event?'Finish or leave the event to start from a different section.':'Choose a section to start a new drive there.')+'</p></div>'
      footer=backHint
    }
    if(this.page==='lookouts'){
      body='<div class="stack"><div class="kicker">'+routeName+' &nbsp; / &nbsp; '+km(LENGTH/1000)+'</div>'+
        lookouts.map(({d,name},i)=>row('site-'+i,name,'#'+String(i+1).padStart(2,'0'),km(d/1000))).join('')+'</div>'
      footer=backHint
    }
    if(this.page==='viewpoint'){
      const site=lookouts[this.site]
      body='<div class="stack"><div class="kicker">'+site.section+' &nbsp; / &nbsp; '+km(site.d/1000)+'</div><div class="subhead">'+site.name+'</div>'+
        '<div class="detail">'+site.description+'</div><br>'+row('siteNow','Start drive','resume')+row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='stages'){
      const book=this.app.stages
      const time=t=>t?timeStr(t):'—'
      // The page lists every stage, so no personal best belongs to it.
      this.app.trial.stage=null
      const medal=id=>{const m=progress.medal(id);return m?'<i class="medal m'+m+'" title="'+medalNames[m]+'"></i>':''}
      const bronze=stage=>{const t=medalTime(this.app.trial.paceFor(stage),1);return progress.medal(stage.id)||!t?'':'<span class="aim">Bronze '+timeStr(t)+'</span> &nbsp; '}
      body='<div class="stack">'+row('board','Leaderboards','chequers',icon('arrow',15))+'<div class="detail">Pick a stage. The clock starts on throttle and stops at the sector line. Bronze is within a fifth of the pace car’s time, silver within a tenth, and gold beats it.</div>'+(SVEZIA?'<div class="detail">Vännäs is a special stage of Rally Sweden. Road © OpenStreetMap contributors, ODbL. Heights: Markhöjdmodell © Lantmäteriet, CC BY 4.0. Stage survey by Simon Aunér.</div>':'')+'<br>'+
        stages.map((stage,i)=>gate('stage',stage.id,stage.name,row('stage-'+stage.id,stage.name,'#'+String(i+1).padStart(2,'0'),bronze(stage)+medal(stage.id)+km(stageLength(stage)/1000)+' &nbsp; '+time(book.best(stage))))).join('')+
        (SVEZIA||RIVIERA?'':gate('mode','tour','The whole road',row('tour','The whole road','flag',km(24)+' &nbsp; '+time(p.best))))+
        row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='board'){
      body=this.app.board.page()
      footer=hints(['decrease','Stage','←'],['increase','Stage','→'],['select','Race','Enter'],['back','Back','Esc'])
    }
    if(this.page==='challenge'){
      const run=this.app.challenge
      const where=boards.find(b=>b.id===run.stage)?.name??''
      body='<div class="stack"><div class="kicker">'+where+'</div><div class="subhead">'+driver(run).replace(/[&<>"']/g,'')+'</div>'+
        stats([['Time to beat',timeStr(run.time)],['Car',carName(run.car,run.tune)]])+
        '<div class="detail">You were sent this run. Race its ghost on the same stage, in any car you have.</div><br>'+
        row('challengeNow','Race this ghost','timer')+row('back','Not now','left')+'</div>'
      footer=backHint
    }
    if(this.page==='profile'){
      body=this.app.profile.page()
      footer=backHint
    }
    if(this.page==='radio'){
      body=this.app.radio.page()
      footer=backHint
    }
    if(this.page==='awards'){
      // What can be driven for now comes first, then what waits for something else.
      const {now,later,done}=sorted(progress)
      const sofar=new Map(progress.next(achievements.length).map(a=>[a.id,a.progress]))
      const item=(a,kind)=>'<button class="row award '+kind+'" data-action="award-'+a.id+'">'+icon(kind==='done'?'check':kind==='later'?'lock':'flag')+
        '<span><b>'+a.name+'</b><span>'+a.text+'</span>'+(a.unlocks.length?'<small>'+(kind==='done'?'Unlocked ':'Unlocks ')+a.unlocks.map(rewardName).join(', ')+'</small>':'')+'</span>'+
        '<span class="end">'+(kind==='done'?'':sofar.get(a.id)||'')+icon('arrow',15)+'</span></button>'
      const part=(label,list,kind)=>list.length?'<div class="kicker awardPart">'+label+'</div>'+list.map(a=>item(a,kind)).join(''):''
      body='<div class="stack"><div class="kicker">'+progress.count+' of '+achievements.length+' earned</div>'+
        '<div class="detail">Choose one to see how it is done.</div>'+
        part('You can do these now',now,'now')+part('These open later',later,'later')+part('Earned',done,'done')+row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='award'){
      const a=achievements.find(x=>x.id===this.award)||achievements[0],won=progress.earned(a.id)
      const how=guide(progress,a,p.imperial)
      labelsMap.award=a.name
      body='<div class="stack"><div class="kicker">'+(won?'Earned':how.first?'Opens later':'How to')+'</div>'+
        '<div class="detail">'+a.text+(a.unlocks.length?'<br>'+(won?'Unlocked ':'Unlocks ')+'<b>'+a.unlocks.map(rewardName).join(', ')+'</b>':'')+'</div>'+
        (how.first&&!won?'<div class="detail howFirst">First earn <b>'+how.first.name+'</b>. It opens this one.</div>':'')+
        '<ol class="howSteps">'+how.steps.map(t=>'<li>'+t+'</li>').join('')+'</ol>'+
        (how.parts.length?'<ul class="howParts">'+how.parts.map(x=>'<li class="'+(x.done?'done':'')+'">'+icon(x.done?'check':x.locked?'lock':'flag',15)+'<span>'+x.name+'</span></li>').join('')+'</ul>':'')+
        (won?'':'<div class="detail howNote">'+how.note+'</div>')+
        (won?'':event?'<div class="detail">Finish or leave the run you are in to start this one.</div>':
          how.first?row('award-'+how.first.id,how.first.name,'arrow','See how'):how.start?row(how.start.action,how.start.label,'resume'):'')+
        row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='race'){
      body=tour?'<div class="stack"><div class="kicker">'+difficultyNames[tour.difficulty]+' &nbsp; / &nbsp; '+legNote+'</div><div class="subhead">Next: '+legName(tour.leg)+'</div>'+
        '<div class="detail">'+pursuitNote(tour)+'</div>'+
        overallTable(tour,s,p)+row('raceNext','Drive stage '+(tour.leg+1),'chequers',legName(tour.leg))+row('raceOver','New race','restart')+row('back','Back','left')+'</div>':
        '<div class="stack"><div class="kicker">'+routeName+' &nbsp; / &nbsp; '+km(LENGTH/1000)+'</div><div class="subhead">Six cars to '+finishName+'</div>'+
        '<div class="detail">Stage race: one sector at a time. You can stop after each and go on another day. Your lead or your gap comes along to the next start.</div>'+
        raceTable(s,p)+row('raceTour','Stage race','chequers',LEGS+' × '+km(STAGE/1000))+row('raceNow','In one go','road',km(LENGTH/1000))+adjust('set-difficulty','Difficulty',difficultyNames[p.difficulty])+row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='standings'){
      body='<div class="stack"><div class="kicker">'+difficultyNames[s.race.difficulty]+' &nbsp; / &nbsp; '+(s.heat?'Stage '+(s.heat.leg+1)+' of '+LEGS:km(24))+'</div><div class="subhead">'+(s.finished?raceResult(s):timeStr(s.timing))+'</div>'+
        raceTable(s,p)+row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='worlds'){
      // Three roads share the garage. Choosing another one builds the page again for it.
      const here=(id,label,note)=>WORLD===id?'<button class="row" data-action="back">'+icon('flag')+'<span>'+label+'</span><span class="end">You are here</span></button>':row('world-'+id,label,'flag',note)
      body='<div class="stack"><div class="subhead">Roads</div>'+
        here('italia','Passo Sera','Italy · lake to lighthouse')+
        (WORLD==='riviera'?here('riviera','Riviera',''):gate('mode','riviera','Riviera',here('riviera','Riviera','Sunset · sea gallery · city at night')))+
        (WORLD==='svezia'?here('svezia','Rally Sweden',''):gate('mode','rally','Rally Sweden',here('svezia','Rally Sweden','Vännäs · snow')))+
        row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='quit'){
      const losing=event&&s.started&&!s.finished
      body='<div class="stack"><div class="subhead">Are you sure?</div><div class="detail">'+
        (losing&&s.heat?(tour?'You can drive this stage again from its start. ':'This stage ends here and does not count. '):losing?'This '+(s.competing?'race':'timed run')+' ends here and does not count. ':'Your place on the road is saved for Resume last drive. ')+
        'You go back to the start screen.</div>'+row('quitNow','Yes','close')+row('back','No','left')+'</div>'
      footer=backHint
    }
    if(['restart','trial','endTrial','endRace','raceOver','travel','bookmark'].includes(this.page)){
      const message={
        restart:s.stage?['Retry '+s.stage.name,'Back to the start line of this stage. The clock starts again on throttle.','Retry stage','restartNow']:
          s.heat?['Back to the start of stage '+(s.heat.leg+1),'Drive '+legName(s.heat.leg)+' again, with the same gaps at the start.','Restart stage','restartNow']:
          s.competing?['Back to the grid','Start this race again from the grid.','Restart race','restartNow']:
          s.racing?['Back to the start','Start the whole road again. The clock starts on throttle.','Retry time trial','restartNow']:
          ['Back to the lake','Start the road again from the first sector, in free drive.','Restart','restartNow'],
        trial:['One road. Six sectors.','Drive all '+km(24)+' to '+finishName+' against the clock. Traffic and cruise are off. Impacts and recoveries add time. The clock starts on throttle.','Start time trial','trialNow'],
        raceOver:['Start a new race?','The race you are in, at '+legNote.toLowerCase()+', is replaced when you finish the first new stage.','New stage race','raceTour'],
        endRace:s.heat&&tour?['Switch to free drive','Continue from here in a repaired car. The race waits at '+legNote.toLowerCase()+'.','Leave race','endRaceNow']:['Switch to free drive','End this race and continue from here in a repaired car.','Leave race','endRaceNow'],
        endTrial:['Switch to free drive','End this attempt and continue driving from here.','Leave time trial','endTrialNow'],
        bookmark:[sections[Math.floor(mark/STAGE)].name,'Pick up at '+km(mark/1000)+' in the '+car.name+'. You’ll start parked with a repaired car.','Continue drive','bookmarkNow'],
        travel:[sections[this.choice||0].name,'Start a new drive here with your current car and paint.','Start drive','travelNow']
      }[this.page]
      const line=this.app.trial.target(p.rival)
      const rival=line===this.app.trial.best&&line?'Best ghost':line?(p.rival===0?'Auto':'Pace car'):'Off'
      body='<div class="stack"><div class="subhead">'+message[0]+'</div><div class="detail">'+message[1]+'</div>'+
        (this.page==='trial'?stats([['Personal best',p.best?timeStr(p.best):'—']]):'<br>')+
        row(message[3],message[2],'resume')+(this.page==='raceOver'?row('raceNow','In one go','road',km(LENGTH/1000))+adjust('set-difficulty','Difficulty',difficultyNames[p.difficulty]):'')+(this.page==='trial'?adjust('set-rival','Rival',rival+(line?' · '+timeStr(line.duration):'')):'')+row('back','Back','left')+'</div>'
      footer=backHint
    }
    if(this.page==='splits'){
      body='<div class="stack"><div class="kicker">'+(s.competing?'Road race':s.racing?'Time trial':'Free drive')+' &nbsp; / &nbsp; '+car.name+'</div>'+
        this.app.sectors.table(s,this.app.trial,p)+row('back','Back','left')+'</div>'
      footer=backHint
    }
    // Achievements earned by the run that just ended, and what they opened.
    const earned=this.app.unlocked.map(a=>'<p class="unlockNote"><b>'+a.name+'</b>'+(a.unlocks.length?' &nbsp; Unlocked '+a.unlocks.map(rewardName).join(', '):'')+'</p>').join('')+
      progress.next(2).map(a=>'<p class="unlockNote goal"><b>Next</b> &nbsp; '+a.text+(a.progress?' &nbsp; '+a.progress:'')+(a.unlocks.length?' &nbsp; Unlocks '+a.unlocks.map(rewardName).join(', '):'')+'</p>').join('')
    // The medal this stage run earned, and the time the next one asks.
    let medalNote=''
    if(this.page==='finish'&&s.racing&&s.stage&&s.valid){
      const pace=this.app.trial.paceFor(s.stage),won=medalFor(s.timing,pace)
      if(pace)medalNote='<p class="unlockNote medalLine">'+(won?'<i class="medal m'+won+'"></i><b>'+medalNames[won]+' time</b>':'<b>No medal yet</b>')+
        (won<3?' &nbsp; '+medalNames[won+1]+' at '+timeStr(medalTime(pace,won+1)):'')+'</p>'
    }
    if(this.page==='finish'&&s.heat&&s.heat.leg+1<LEGS){
      // Between two stages: how it went, how the next one starts, go on or stop.
      const leg=s.heat.leg
      labelsMap.finish=['1st','2nd','3rd','4th','5th','6th'][s.race.place-1]+' overall'
      body='<div class="stack"><div class="kicker">'+difficultyNames[s.race.difficulty]+' &nbsp; / &nbsp; Stage '+(leg+1)+' of '+LEGS+' &nbsp; / &nbsp; '+legName(leg)+'</div>'+
        '<div class="subhead">'+timeStr(s.timing)+'</div>'+(tour?'<div class="detail">'+pursuitNote(tour)+'</div>':'')+
        row('raceNext','Next stage','resume',legName(leg+1))+row('raceStop','Stop for now','close','Saved')+
        raceTable(s,p)+row('restartNow','Drive this stage again','restart')+row('photo','Photo mode','photo')+'</div>'
      footer=hints(['select','Select','Enter'])
    }else if(this.page==='finish'&&s.competing){
      const h=s.race.place===1?'Winner':s.race.place+' of '+s.race.total
      labelsMap.finish=h
      body='<div class="stack"><div class="kicker">'+difficultyNames[s.race.difficulty]+' &nbsp; / &nbsp; '+finishName+' &nbsp; / &nbsp; '+km(24)+'</div>'+
        '<div class="subhead">'+timeStr(s.heat?s.race.base+s.race.player.finishTime:s.timing)+(s.race.place>1?' &nbsp; <small>+'+s.race.leaderGapTime.toFixed(3)+' s</small>':'')+'</div>'+
        earned+raceTable(s,p)+(s.heat?row('raceTour','New stage race','chequers')+row('restartNow','Drive the last stage again','restart'):row('restartNow','Race again','restart')+times)+row('freeNow','Free drive','road')+row('photo','Photo mode','photo')+'</div>'
      footer=hints(['select','Select','Enter'])
    }else if(this.page==='finish'){
      body='<div class="stack"><div class="kicker">'+(s.racing?(this.app.record?'New personal best':s.stage?'Stage':'Time trial'):'Drive complete')+'</div><div class="subhead">'+(s.stage?s.stage.name:finishName)+'</div>'+medalNote+earned+
        stats([['Distance',km((s.goal-s.entry)/1000)],['Time',timeStr(s.timing)],['Peak speed',Math.round(s.peak*(p.imperial?.621371:1))+(p.imperial?' mph':' km/h')],s.racing?['Penalties','+'+s.penalty+' s']:['Overtakes',String(s.passes)]])+
        (s.racing&&s.stage&&nextStage(progress)!==s.stage?this.quickRun('Next stage'):'')+row('restartNow',s.stage?'Retry stage':s.racing?'Retry trial':'Drive again','restart')+(s.racing&&this.app.board.cache[s.stage?s.stage.id:'tour']?.mine?row('board-share','Copy challenge link','duoShare'):'')+(this.app.board.notice&&s.racing?'<p class="driveMessage" role="status">'+this.app.board.notice.replace(/[&<>]/g,'')+'</p>':'')+times+(s.racing?row('stages','Choose a stage','timer')+row('freeNow','Free drive','road'):row('stages','Time trial','timer'))+row('photo','Photo mode','photo')+(s.racing?'':row('route','Route map','pin'))+'</div>'
      footer=hints(['select','Select','Enter'])
    }
    if(this.page==='photo'){
      const seated=!!this.orbit.seat
      const title=photoLabels[this.photoIndex]+(seated?' · Drag to look around':' · Drag to orbit')
      const focus=seated?cabinFocus:focusLabels
      this.root.innerHTML='<div class="tip">'+title+' &nbsp; · &nbsp; Scroll or pinch to zoom</div>'+
        '<div class="focusRing"><button data-action="aperture" aria-label="Aperture" title="Aperture (F)">'+icon('iris',18)+apertures[this.orbit.aperture]+'</button>'+
        (this.orbit.aperture?'<button data-action="focus" aria-label="Focus distance" title="Focus distance (G)">'+icon('view',17)+focus[this.orbit.focus]+'</button>':'')+'</div><div class="hints">'+
        ['front','set-sky','download','back'].map((a,i)=>'<button data-action="'+a+'">'+icon(['view','sun','save','close'][i])+' '+['Camera','Light','Save photo','Exit'][i]+'</button>').join('')+'</div>'
    }else{
      const meta=car.name+'<i></i><span class="dim">'+km(s.d/1000)+'</span>'
      this.root.innerHTML='<div class="panel">'+brand+'<h1>'+labelsMap[this.page]+'</h1>'+(this.page==='home'?this.about():'')+body+'</div><div class="breadcrumb">'+meta+'</div>'+footer
    }
    if(this.page==='lobby')this.app.duo.bind()
    if(this.page==='profile')this.app.profile.bind()
    if(this.page==='radio')this.app.radio.bind()
    if(this.page==='route')drawRoute(s,p.imperial,mark)
    this.items=Array.from(this.root.querySelectorAll('.row'))
    // Keep headings visible on short screens when opening a page. Otherwise
    // scrolling the first action into view skips the brief above a race grid.
    this.highlight(this.index,false,this.index!==0)
  }
  highlight(i,notify=true,scroll=true){
    if(!this.items?.length)return
    const len=this.items.length
    i=(i+len)%len
    if(i!==this.index&&notify)this.app.audio.cue('tap')
    this.index=i
    this.items.forEach((b,k)=>b.classList.toggle('selected',k===i))
    if(this.page==='settings'){
      const [, ,help]=groups[this.group][1][i]
      const text=this.root.querySelector('.optionHelp')
      if(text)text.textContent=help
    }
    if(scroll&&this.page!=='splits')this.items[i].scrollIntoView({block:'nearest'})
  }
  move(step){
    if(this.page==='photo'){
      if(this.app.saving)return
      this.orbit.pitch+=step*.055
      if(this.orbit.seat)limitView(this.orbit)
      else this.orbit.pitch=clamp(this.orbit.pitch,.034,1.36)
      this.app.invalidate()
    }else if(!this.items?.length||this.page==='splits'){
      const box=this.root.querySelector('.stack')
      if(box)box.scrollTop+=step*64
    }else this.highlight(this.index+step)
  }
  key(code){
    if(this.page==='settings'&&(code==='KeyQ'||code==='KeyE')){
      this.act('tab-'+((this.group+groups.length+(code==='KeyQ'?-1:1))%groups.length))
      return
    }
    if(code==='Escape'||code==='KeyP'&&this.page==='photo'){this.act('back');return}
    if(this.page==='photo'&&(code==='KeyF'||code==='KeyG')){
      this.act(code==='KeyF'?'aperture':'focus');return
    }
    if(code==='KeyC'&&['photo','garage','workshop'].includes(this.page)){this.act('front');return}
    if(code==='KeyW'&&this.page==='pause'){this.act('resume');return}
    if(code==='ArrowDown'||code==='KeyS')this.move(1)
    if(code==='ArrowUp'||code==='KeyW')this.move(-1)
    if(code==='ArrowLeft'||code==='KeyA')this.act('decrease')
    if(code==='ArrowRight'||code==='KeyD')this.act('increase')
    if(code==='Enter'||code==='Space')this.act(this.page==='photo'?'download':'select')
    if(this.page==='photo'&&(code==='Equal'||code==='NumpadAdd'))this.zoom(-2)
    if(this.page==='photo'&&(code==='Minus'||code==='NumpadSubtract'))this.zoom(2)
  }
  async act(name,step=1){
    const app=this.app,p=app.prefs,s=app.state
    const event=s.racing||s.competing
    if(this.busy||this.page==='photo'&&app.saving&&name!=='back'&&name!=='resume')return
    if(this.page==='settings'&&name==='nextTab')name='tab-'+((this.group+1)%groups.length)
    if(this.page==='settings'&&name.startsWith('tab-')){
      const index=Number(name.slice(4))
      if(groups[index]){
        this.group=index;this.index=0;this.build();app.audio.cue('tap')
      }
      return
    }
    if(name==='locked')return
    if(name.startsWith('award-')){
      const id=name.slice(6)
      if(s.pair||!achievements.some(a=>a.id===id))return
      this.award=id
      // From one achievement to the one before it: Back still leads to the list.
      if(this.page==='award')this.show('award')
      else this.go('award')
      return
    }
    if(name.startsWith('profile-')){await app.profile.act(name.slice(8));return}
    if(name.startsWith('radio-')){await app.radio.act(name.slice(6));return}
    if(name==='radio'){this.go('radio');app.radio.open();return}
    if(name.startsWith('board-')){await app.board.act(name.slice(6),step);return}
    if(name==='board'){this.go('board');app.board.open();return}
    if(name==='challengeNow'){if(app.challenge)app.board.race(app.challenge,true);return}
    // Nothing locked can be started, whatever sent the action.
    const barred=name.startsWith('stage-')?['stage',name.slice(6)]:name.startsWith('car-')?['car',Number(name.slice(4))]:
      name==='tour'||name==='trialNow'?['mode','tour']:['race','raceNow','raceTour','raceNext'].includes(name)?['mode','race']:null
    if(barred&&!app.progress.has(...barred))return
    if(name==='tune'){
      if(!app.progress.has('tune',s.carId)||event&&s.started)return
      p.tunes[s.carId]=!p.tunes[s.carId]
      app.applyDesign();app.save();app.audio.cue('tap');this.build()
      return
    }
    if(name.startsWith('bind-')){
      const id=name.slice(5)
      if(id==='reset'){
        app.keymap.reset()
        this.capture=null;this.bindNote='Keys reset to defaults.';this.index=0
      }else{
        this.capture=id;this.bindNote=null
      }
      app.audio.cue('tap')
      this.build()
      return
    }
    if(name.startsWith('duo-')){
      app.audio.cue('tap')
      await app.duo.act(name.slice(4),step)
      return
    }
    if(name==='lobby'&&(event||s.pair||!app.duo.online))return
    if(s.pair&&['set-traffic','set-sky','set-weather','set-cinematic','set-rival','garage','route','race','trial','restart','restartNow'].includes(name))return
    if(name==='select'){
      if(this.items[this.index])this.act(this.items[this.index].dataset.action,step)
      return
    }
    if(name==='increase'||name==='decrease'){
      const right=name==='increase'
      if(this.page==='garage'){
        this.act('paint-'+((p.paints[s.carId]+colours.length+(right?1:-1))%colours.length))
      }else if(this.page==='photo'){
        this.orbit.azimuth+=right?.139:-.139;limitView(this.orbit);app.invalidate()
      }else if(this.page==='lobby'&&['duo-car','duo-sector'].includes(this.items[this.index]?.dataset.action))this.act('select',right?1:-1)
      else if(this.page==='settings'||this.page==='workshop'&&this.items[this.index]?.dataset.action!=='factory')this.act('select',right?1:-1)
      else if(this.page==='trial')this.act('set-rival',right?1:-1)
      else if(this.page==='board')this.act('board-stage',right?1:-1)
      else if(this.page==='race'&&!app.stageRace.saved)this.act('set-difficulty',right?1:-1)
      return
    }
    if((name==='repairDrive'||name==='pilotDrive')&&this.page==='pause'){
      this.close()
      app.action(name==='repairDrive'?'recover':'pilot')
      return
    }
    if(name==='update'){app.journey.checkpoint(s,true);await app.release.apply();return}
    if(name==='quick'){app.audio.cue('tap');name='stage-'+nextStage(app.progress).id}
    if(name==='drive'){app.audio.cue('tap');this.close();return}
    // Quit asks first, with No selected, so a slip of the thumb costs nothing.
    if(name==='quit'){if(!s.pair)this.go('quit',1);return}
    // The race is already saved after a stage: stopping is going to the start screen.
    if(name==='raceStop'&&s.heat&&s.finished)name='quitNow'
    if(name==='quitNow'){
      if(s.pair)return
      // Keep the place on the road for Resume last drive, then park at the start behind the start screen.
      app.journey.checkpoint(s,true)
      app.radio?.hush?.()
      app.restart(0,'drive')
      this.show('home')
      return
    }
    if(name==='back'||name==='resume'){
      app.audio.cue('back')
      if(name==='back')this.back()
      else this.close()
      return
    }
    if(name==='aperture'||name==='focus'){
      if(this.page!=='photo'||app.saving||name==='focus'&&!this.orbit.aperture)return
      const n=name==='focus'?(this.orbit.seat?cabinFocus:focusLabels).length:apertures.length
      this.orbit[name]=(this.orbit[name]+step+n)%n
      this.build();app.invalidate();app.audio.cue('tap');return
    }
    if(name==='front'){
      if(this.page==='photo'){
        if(app.saving)return
        this.photoIndex=(this.photoIndex+1)%photoCount
        this.orbit=photoView(this.photoIndex,s.carId,this.orbit)
        this.build()
      }else this.orbit.azimuth=Math.cos(this.orbit.azimuth)>0?2.385:.759
      app.invalidate();return
    }
    if(name==='download'){
      app.photo();app.audio.cue('confirm');return
    }
    if(name.startsWith('set-')){
      const key=name.slice(4)
      if(lockReason(app,key))return
      if(event&&(key==='traffic'||key==='cinematic'||key==='difficulty')||s.competing&&key==='rival')return
      if(key==='fullscreen'){await app.fullscreen()}
      else if(key==='sfx'||key==='music'){
        p[key]=clamp(Math.round(100*p[key]+step*5),0,100)/100
        p.muted=false
      }else if(labels[key]){
        const n=labels[key].length
        p[key]=(p[key]+step+n)%n
        // Tilt needs motion access and a device that reports motion.
        if(key==='steering'&&p.steering===2){
          const tilt=app.input.tilt
          if(!(await tilt.enable()&&await tilt.confirm())){
            tilt.disable()
            p.steering=step<0?1:0
            app.applyPrefs()
            this.build()
            const help=this.root.querySelector('.optionHelp')
            if(help)help.textContent='Tilt steering needs motion access on a phone or tablet. Allow it when the browser asks, then choose Tilt again.'
            return
          }
        }
        if(key==='track'){app.audio.switchTrack(p.track);p.muted=false;if(!p.music)p.music=.35}
        if(key==='source'&&!p.source&&app.radio.kit?.isPlaying)app.radio.kit.pause().catch(()=>{})
      }else if(key==='cinematic'){
        if(!event&&!app.reducedMotion.matches)p.cinematic=!p.cinematic
      }else if(key!=='traffic'||!event)p[key]=!p[key]
      app.applyPrefs()
      this.build();app.audio.cue('tap');return
    }
    app.audio.cue('confirm')
    if(event&&s.started&&(name.startsWith('car-')||name.startsWith('paint-')||name.startsWith('order-')||['factory','repaint','garage','workshop'].includes(name)))return
    if(event&&(name.startsWith('site-')||name.startsWith('sector-')||['siteNow','travelNow','bookmarkNow','race','raceNow','lookouts'].includes(name)))return
    if(event&&!s.finished&&['raceTour','raceNext','raceStop','raceOver'].includes(name))return
    // A finished run may go straight on to another stage or the whole road.
    if(event&&!s.finished&&(name==='trialNow'||name==='tour'||name.startsWith('stage-')))return
    if(s.competing&&['trial','endTrial','endTrialNow'].includes(name))return
    if(!s.competing&&['endRace','endRaceNow','standings'].includes(name))return
    if(name==='raceNow'){app.restart(0,'race');return}
    if(name==='raceTour'){app.restart(0,'race',null,null,app.stageRace.first(p.difficulty));return}
    if(name==='raceNext'){
      if(app.stageRace.saved)app.restart(0,'race',null,null,app.stageRace.saved)
      return
    }
    if(name==='endRaceNow'){app.restart(s.d,'drive');return}
    if(name.startsWith('car-')){
      const id=Number(name.slice(4))
      this.busy=true
      try{await app.select(id);this.index=garage.indexOf(id);this.build()}finally{this.busy=false}
      return
    }
    if(name==='factory'||name==='repaint'||name.startsWith('order-')){
      const id=s.carId
      if(name==='factory'){
        p.designs[id]=designFor(null,lineup[id].design)
        p.paints[id]=lineup[id].tint
      }else if(name==='repaint'){
        p.paints[id]=(p.paints[id]+step+colours.length)%colours.length
      }else{
        const slot=Number(name.slice(6)),n=designOptions[slot].length
        p.designs[id][slot]=(p.designs[id][slot]+step+n)%n
      }
      app.setPaint();this.build();return
    }
    if(name.startsWith('paint-')){
      p.paints[s.carId]=Number(name.slice(6))
      app.setPaint();this.build();return
    }
    if(name.startsWith('site-')){
      const i=Number(name.slice(5))
      if(Number.isInteger(i)&&lookouts[i]){this.site=i;this.go('viewpoint')}
      return
    }
    if(name==='siteNow'){
      const site=lookouts[this.site]
      if(site&&this.page==='viewpoint')app.restart(site.d,'drive')
      return
    }
    if(name.startsWith('sector-')){
      this.choice=Number(name.slice(7));this.go('travel');return
    }
    if(name==='trialNow'){app.restart(0,'trial');return}
    if(name==='worlds'){this.go('worlds');return}
    if(name.startsWith('world-')){
      const to=name.slice(6)
      if(to===WORLD||!['italia','svezia','riviera'].includes(to))return
      if(to==='svezia'&&!app.progress.has('mode','rally'))return
      if(to==='riviera'&&!app.progress.has('mode','riviera'))return
      // Each road is its own world: remember the choice and build the page again for it.
      try{localStorage.setItem('avanti.world',to)}catch{}
      const url=new URL(location.href)
      url.searchParams.delete('world')
      location.replace(url)
      return
    }
    if(name==='tour'){this.go('trial');return}
    if(name.startsWith('stage-')){
      const stage=stageById(name.slice(6))
      if(stage)app.restart(stageStart(stage),'trial',stage)
      return
    }
    if(name==='freeNow'){app.restart(0,'drive');return}
    if(name==='endTrialNow'){app.visit.leave(s);s.mode='drive';s.stage=null;s.goal=LENGTH;app.trial.start(s);s.valid=false;s.penalty=0;app.applyPrefs();this.close();return}
    if(name==='restartNow'){app.restart();return}
    if(name==='bookmarkNow'){
      const d=app.journey.option(s)||(this.page==='home'?app.journey.saved:0)
      if(d)app.restart(d,'drive')
      else this.back()
      return
    }
    if(name==='travelNow'){app.restart(this.choice*STAGE,'drive');return}
    if(name==='garage')this.go(name,s.carId)
    else if(name==='trial'&&s.racing&&!s.finished)this.go('endTrial')
    else if(name==='trial')this.go('stages')
    else this.go(name)
  }
}

// How the next stage starts, for the player: who is ahead and by how much.
const placeNames=['first','second','third','fourth','fifth','last']
function pursuitNote(tour){
  const list=overall(tour),i=list.findIndex(r=>r.name==='You'),me=list[i]
  if(!i)return 'You start first. '+list[1].name+' sets off '+list[1].gap.toFixed(1)+' s behind you.'
  return 'You start '+placeNames[i]+', '+(me.gap-list[i-1].gap).toFixed(1)+' s behind '+list[i-1].name+
    (i>1?' and '+me.gap.toFixed(1)+' s behind the leader':'')+'.'+(me.gap>=MAX_GAP?' Nobody starts more than '+MAX_GAP+' s behind.':'')
}
