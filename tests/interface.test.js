// Logic-only interface tests. linkedom does not load the page scripts.
// The drawing context is a numeric argument validator which stores no pixels.
import {StageRace} from '../src/stage-race.js'
import {test} from 'node:test'
import {plan} from './plausible.js'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {parseHTML} from 'linkedom'
import {lineup,colours} from '../src/motor.js'
import {Drive} from '../src/drive.js'
import {lockReason} from '../src/settings.js'
import {sections,LENGTH,STAGE} from '../src/route.js'
import {dial} from '../src/hud.js'
import {LightRig} from '../src/light.js'
import {Glance} from '../src/glance.js'
import {Renderer} from '../src/renderer.js'
import {profiles} from '../src/fidelity.js'
import {WorkTimer} from '../src/driving-resolution.js'
import {cartography} from '../src/chart.js'
import {Trial} from '../src/trial.js'
import {loadFunivia} from '../src/funivia.js'
import {loadVillages} from '../src/villages.js'
import {TextureLoader,Texture} from 'three'

const by=id=>document.getElementById(id)
const {window,document}=parseHTML(await readFile(new URL('../index.html',import.meta.url),'utf8'))
const saved=new Map(), listeners=new Map()
const ops={lines:0,text:[],draw:0}
function finite(...args){
  for(const a of args)if(typeof a==='number'&&!Number.isFinite(a))assert.fail('nonfinite map position')
}
class Pen{
  setTransform=finite;save=finite;restore=finite;clip=finite
  beginPath=finite;closePath=finite;arc=finite;moveTo=finite
  lineTo(...args){finite(...args);ops.lines++}
  clearRect=finite;fillRect=finite
  rotate=finite;translate=finite;scale=finite
  fill=finite;stroke=finite;setLineDash=finite
  fillText(str,...args){ops.text.push(str);finite(...args)}
  createLinearGradient(...args){finite(...args);return {addColorStop:finite}}
}
Object.assign(globalThis,{
  window,document,devicePixelRatio:1,location:{search:''},Path2D:Pen,matchMedia:()=>({matches:false}),
  localStorage:{setItem:(k,v)=>saved.set(k,v),getItem:k=>saved.get(k),removeItem:k=>saved.delete(k)},
  addEventListener:(type,fn)=>listeners.set(type,fn),requestAnimationFrame:()=>{}
})
window.HTMLElement.prototype.scrollIntoView=()=>{}
window.HTMLCanvasElement.prototype.getContext=function(kind){
  assert.equal(kind,'2d');assert.notEqual(this.id,'world')
  return new Pen()
}
TextureLoader.prototype.loadAsync=async()=>new Texture()
globalThis.fetch=async p=>new Response(await readFile(new URL('../public/'+p,import.meta.url)))
const {Strada}=await import('../src/main.js')
const {achievements}=await import('../src/progress.js')
const u=new LightRig({}).u
const villages=await loadVillages(u)
const funivia=await loadFunivia(u)
const empty=()=>{}
function fakeGame(){
  return {
    canvas:{clientWidth:1920,clientHeight:1200},rig:new LightRig({}),look:new Glance(),data:{},cockpit:{repair:empty},villages,funivia,
    resize:empty,crashes:{reset:empty,impact:empty},trails:{reset:empty},leaves:{reset:empty},
    nature:{density:1},draw:()=>{ops.draw++},refine:empty,
    setFidelity:Renderer.prototype.setFidelity,u,sunCache:{},
    landscape:{configure(view){this.ahead=view.ahead;this.back=view.back}},
    cubeTarget:{setSize(width,height){this.width=width;this.height=height}},
    async changeCar(id,tint){this.id=id;this.color=tint},
    car:{setPaint(tint){this.tint=tint},setDesign(order){this.order=[...order]}}
  }
}
// Most tests exercise the interface with everything earned.
const everything=JSON.stringify({done:achievements.map(a=>a.id)})
function app(earned=true){
  saved.clear()
  if(earned)saved.set('avanti-progress-1',everything)
  const a=new Strada()
  a.ready=true
  a.game=fakeGame()
  a.workTimer=new WorkTimer({getExtension:()=>null})
  a.hud.chart.attach(a.game)
  a.applyPrefs()
  a.hud.root.hidden=false
  a.menu.close()
  return a
}
function uniqueIds(){
  const nodes=[...document.querySelectorAll('[id]')],ids=nodes.map(el=>el.id)
  assert.equal(ids.length,new Set(ids).size)
}
const key=(code,kind='keydown',repeat=false)=>listeners.get(kind)({code,repeat,preventDefault:empty})

test('The shoreline and every contour are finite, connected and continuous at all 300 survey boundaries',()=>{
  let end
  for(let i=-8;i<313;i++){
    const {shore,relief,creek}=cartography(i)
    assert.equal(shore.length,22)
    if(end)assert.deepEqual(end,shore.slice(0,2))
    assert.equal(relief.length%4,0)
    for(const n of [...shore,...relief,...creek])assert(Number.isFinite(n))
    end=shore.slice(-2)
  }
  assert(villages.plots.length>200)
  for(const p of villages.plots)assert(p.width>0&&p.depth>0)
})
test('Each model has the correct scale, needle and red zone in both units',async()=>{
  const a=app(),s=a.state,h=a.hud
  assert(s instanceof Drive)
  for(const id of [1,2,0]){
    await a.select(id)
    assert.equal(a.game.id,id)
    assert.equal(a.game.color,lineup[id].tint)
    for(const imperial of [true,false]){
      a.prefs.imperial=imperial
      a.applyPrefs()
      s.rpm=5000;s.vel=160/3.6
      h.update(s,10001+id,60)
      const ticks=document.querySelectorAll('.rpm text')
      assert.equal(ticks.length,Math.ceil(s.maxRPM/1000)+1)
      assert.equal(by('units').textContent,imperial?'mph':'km/h')
      assert.equal(by('speed').textContent,imperial?'99':'160')
      assert(dial(s.maxRPM).includes('id="needle"'))
      assert(Math.abs(parseFloat(by('rpmPath').getAttribute('stroke-dasharray'))-500/(ticks.length-1))<.001)
      uniqueIds()
    }
  }
  s.ride.frontFade=.14;h.update(s,10500,58)
  assert.match(by('signal').textContent,/temperature/)
  s.ride.frontFade=.064;h.update(s,10610,59)
  assert.match(by('signal').textContent,/temperature/)
  s.ride.frontFade=0;h.update(s,10690,60)
  assert.equal(by('signal').textContent,'')
})
test('HUD follows all villages, viaducts, lift, trial opponent and route jumps with a bounded chart cache',async()=>{
  const a=app(),s=a.state,h=a.hud
  const trials=new Trial()
  await trials.prepare(0,true)
  const d=[0,370,732,2290,3712,4844,8627,9143,12000,14130,16912,17102,19102,20430,23321,LENGTH,4920]
  for(const [i,t] of d.entries()){
    s.reset(t,'trial');trials.show(s,1)
    h.update(s,2000+i*333,59.9)
    assert.equal(by('place').textContent,sections[Math.min(5,Math.floor(t/STAGE))].name)
    assert(!by('timer').hidden)
    assert(by('rival').textContent.startsWith('Pace'))
    assert(h.chart.tiles.size<=18)
  }
  assert(ops.lines>40000)
})
test('Menus restore selection and keep controller settings, paint, units and view across reopening',async()=>{
  const a=app(),m=a.menu,s=a.state
  key('Escape')
  assert.equal(m.page,'pause')
  key('ArrowDown');key('Enter')
  assert.equal(m.page,'garage')
  await m.act('car-1')
  assert.equal(s.carId,1)
  await m.act('paint-6')
  assert.equal(a.prefs.paints[1],6)
  assert.equal(document.querySelectorAll('.swatch').length,colours.length)
  key('KeyC')
  assert(m.orbit.azimuth>1.6)
  key('Escape')
  assert.equal(m.page,'pause')
  assert.equal(m.index,1)
  await m.act('settings')
  assert.equal(a.prefs.imperial,true)
  assert.equal(a.game.cockpit.imperial,true)
  for(const k of ['imperial','vibration','hands','motion','traffic','fps'])await m.act('set-'+k)
  await m.act('set-camera',-1)
  assert(!a.game.cockpit.imperial&&a.game.camIndex===4)
  assert(!a.game.cockpit.hands)
  assert(!s.trafficEnabled)
  await m.act('back')
  await m.act('route')
  assert(by('routeMap'))
  assert(ops.text.includes('24.0')||ops.text.includes('24'))
  await m.act('sector-2')
  await m.act('travelNow')
  assert.equal(s.d,8000)
  assert(!m.page&&a.prefs.vibration)
  assert.equal(a.game.camIndex,4)
  const restored=new Strada()
  assert.deepEqual(restored.prefs,a.prefs)
  uniqueIds()
})
test('Settings apply and persist every draw distance and return to automatic resolution',async()=>{
  const a=app(),m=a.menu,g=a.game
  key('Escape')
  await m.act('settings')
  for(const view of [...profiles.slice(1),profiles[0]]){
    await m.act('set-quality')
    assert.equal(g.view,view)
    assert.equal(g.nature.view,view)
    assert.equal(g.landscape.ahead,view.ahead)
    assert.equal(g.sunCache.resolution,view.shadow)
    assert.equal(g.cubeTarget.width,view.probe)
    assert.equal(g.u.sight.value,view.sight)
    assert.equal(new Strada().prefs.quality,profiles.indexOf(view))
  }
})
test('Adaptive Ultra keeps the long view in motion and returns to a full sample for photos',async()=>{
  const a=app(),m=a.menu,g=a.game
  assert.equal(a.prefs.dynamic,true)
  key('Escape')
  await m.act('settings')
  await m.act('set-quality',-1)
  const ultra=profiles.at(-1)
  assert.equal(g.view,ultra)
  assert.equal(g.scale,ultra.scale)
  assert.equal(g.adaptive,false)
  m.close()
  key('KeyW')
  a.frame(900);a.frame(929)
  assert.equal(g.adaptive,true)
  assert(g.scale<1&&g.scale>=a.plan.floor)
  assert.equal(g.landscape.ahead,ultra.ahead)
  assert.equal(g.nature.view.crown,ultra.crown)
  key('KeyP')
  a.frame(953)
  assert.equal(g.adaptive,false)
  assert.equal(g.scale,ultra.scale)
  key('Escape')
  a.action('pause')
  await m.act('settings')
  await m.act('set-dynamic')
  assert.equal(new Strada().prefs.dynamic,false)
  assert.equal(g.scale,ultra.scale)
})
test('Throttle, side looks and paused state never leak across a menu change',()=>{
  const a=app()
  key('KeyW');key('KeyQ')
  a.frame(900);a.frame(929)
  assert(a.state.started&&a.game.look.angle<0)
  key('Escape');a.frame(970)
  assert.equal(a.menu.page,'pause')
  assert(!a.game.look.enabled&&!a.input.keys.size)
  const before=a.state.time
  a.frame(1100);a.frame(1150)
  assert.equal(a.state.time,before)
  key('Escape');a.frame(1180)
  assert(!a.input.read().throttle)
  assert(!a.game.look.enabled)
  key('KeyP')
  assert.equal(a.menu.page,'photo')
  key('ArrowRight');key('Equal')
  assert(a.menu.orbit.azimuth>.01&&a.menu.orbit.fov<38)
  key('KeyP')
  assert(!a.menu.page)
})
test('Time trial rules, leaving the trial and the finish menu remain functional',async()=>{
  const a=app(),s=a.state,m=a.menu
  await a.trial.prepare(0,true)
  a.action('pause')
  await m.act('trial');await m.act('trialNow')
  assert(s.racing&&!m.page&&!s.trafficEnabled)
  a.action('pilot')
  assert(!s.autopilot)
  s.tick({throttle:1})
  a.action('pause')
  assert(!document.querySelector('[data-action=garage]'))
  await m.act('trial');assert.equal(m.page,'endTrial')
  await m.act('endTrialNow')
  assert(!s.racing&&s.trafficEnabled&&!m.page)
  a.restart(LENGTH-.016,'drive')
  s.vel=18;s.tick({throttle:1})
  assert.equal(m.page,'finish')
  await m.act('restartNow')
  assert(!s.finished&&s.d===0&&!m.page)
})

test('The timing board shows the correct sectors, keeps the old rival and restores best sectors',async()=>{
  const a=app(),m=a.menu,s=a.state
  await a.trial.prepare(0,true)
  a.restart(0,'trial')
  const target=a.trial.target(0)
  function cross(i,time){
    s.d=(i+1)*STAGE-.012
    s.vel=31
    s.runTime=time
    s.tick({throttle:1})
    a.trial.tick(s)
  }
  for(let i=0;i<6;i++)cross(i,108*(i+1))
  assert.equal(m.page,'finish')
  assert(a.record)
  assert.equal(s.sectorPeaks.length,6)
  assert(a.sectors.ideal>648&&a.sectors.ideal<649)
  assert.equal(a.sectors.result.name,'Pace')
  assert(Math.abs(a.sectors.result.rows[1].delta-(108-target.split(8000)+target.split(4000)))<.01)
  await m.act('splits')
  assert.equal(m.page,'splits')
  assert.equal(document.querySelectorAll('tbody tr').length,6)
  assert(document.querySelector('thead').textContent.includes('vs Pace'))
  assert(document.querySelector('tfoot').textContent.includes('10:48.'))
  assert(document.querySelector('.ideal'))
  assert(!document.querySelector('.recordNote'))
  const reopened=new Strada()
  assert.deepEqual(reopened.sectors.best,a.sectors.best)
  await m.act('back')
  assert.equal(m.page,'finish')
  await m.act('restartNow')
  assert(s.racing&&!m.page)
  for(let i=0;i<6;i++)cross(i,109*(i+1)-(i===1?4:0))
  await m.act('splits')
  assert(document.querySelector('thead').textContent.includes('vs Best run'))
  assert.equal(document.querySelectorAll('td.record').length,1)
  assert(document.querySelector('.recordNote'))
  assert(Math.abs(a.sectors.best[1]-105)<1e-9)
  await m.act('back')
  await m.act('freeNow')
  assert(!s.racing&&!m.page)
  a.restart(16000,'drive')
  cross(4,193)
  a.action('pause')
  await m.act('splits')
  const row=document.querySelector('tbody tr').textContent
  assert(row.includes('Passo delle Aquile')&&row.includes('mph'))
  assert.equal(document.querySelectorAll('tbody tr').length,1)
  assert.deepEqual(a.sectors.best,reopened.sectors.best.map((b,i)=>i===1?a.sectors.best[1]:b))
  uniqueIds()
})

test('Saved drives resume at rest without overriding the car, time trials or a newer preference',async()=>{
  const a=app(),s=a.state
  a.restart(4000,'drive')
  s.started=true;s.d=4512.791;s.vel=25
  a.journey.checkpoint(s)
  assert.equal(a.journey.saved,4512)
  assert(!a.journey.option(s))
  s.d=5099;s.hitTimer=.3;a.journey.checkpoint(s,true)
  assert.equal(a.journey.saved,4512)
  s.hitTimer=0;s.wrecked=true;a.journey.checkpoint(s,true)
  assert.equal(a.journey.saved,4512)
  const b=new Strada()
  b.ready=true;b.game=fakeGame();b.applyPrefs();b.menu.close()
  assert.equal(b.journey.option(b.state),4512)
  await b.select(1)
  b.action('pause')
  assert(document.querySelector('[data-action=bookmark]').textContent.includes('2.8 mi'))
  await b.menu.act('route')
  await b.menu.act('bookmark')
  assert(b.menu.root.textContent.includes('Bosco Verde'))
  await b.menu.act('bookmarkNow')
  assert(!b.menu.page)
  assert.equal(b.state.d,4512)
  assert.equal(b.state.vel,0)
  assert(!b.state.valid&&!b.state.started&&!b.state.racing)
  assert.equal(b.state.carId,1)
  assert(!b.journey.option(b.state))
  b.restart(0,'trial')
  b.state.started=true;b.state.d=7300;b.journey.checkpoint(b.state)
  assert(!b.journey.option(b.state))
  assert.equal(b.journey.saved,4512)
  b.restart(LENGTH-.016,'drive')
  b.state.vel=9;b.state.tick({throttle:1})
  assert.equal(b.journey.saved,4512)
  b.restart()
  b.state.started=true;b.state.d=19004;b.journey.checkpoint(b.state)
  b.state.finished=true;b.journey.finish(b.state)
  assert.equal(new Strada().journey.saved,0)
})

test('The paddle setting handles both keyboard and controller and keeps rear view available',async()=>{
  const a=app(),m=a.menu,s=a.state
  a.action('pause')
  await m.act('settings');await m.act('set-gearbox')
  assert.equal(a.prefs.gearbox,1)
  assert(s.manual&&!by('paddles').hidden)
  m.close()
  s.started=true;s.vel=17
  key('KeyX')
  s.tick({throttle:.29},.337)
  a.hud.update(s,1727,60)
  assert.equal(by('gear').textContent,'M2')
  const old=Object.getOwnPropertyDescriptor(navigator,'getGamepads')
  const pad={connected:true,mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:16},()=>({value:0}))}
  try{
    navigator.getGamepads=()=>[pad]
    pad.buttons[5].value=1
    assert(!a.input.read().back)
    s.tick({throttle:.23},.246)
    assert.equal(s.gear,3)
    a.input.read();s.tick()
    assert.equal(s.gear,3)
    pad.buttons[5].value=0;pad.buttons[4].value=1
    a.input.read();s.tick()
    assert.equal(s.gear,2)
    pad.axes[3]=.94
    assert(a.input.read().back)
    a.action('pause')
    await m.act('settings');await m.act('set-gearbox')
    assert(!s.manual&&by('paddles').hidden)
  }finally{
    if(old)Object.defineProperty(navigator,'getGamepads',old)
    else delete navigator.getGamepads
  }
})

test('The three garage orders persist independently, with both directions and per-car restoration',async()=>{
  const a=app(),m=a.menu
  m.show('pause')
  await m.act('garage')
  for(const id of [1,0,2]){
    await m.act('car-'+id)
    assert.equal(a.game.car.tint,lineup[id].tint)
    await m.act('workshop')
    assert(m.orbit.garage)
    const previousAzimuth=m.orbit.azimuth
    key('KeyC')
    assert(Math.cos(previousAzimuth)*Math.cos(m.orbit.azimuth)<0)
    key('ArrowRight')
    assert.equal(a.game.car.tint,(lineup[id].tint+1)%colours.length)
    key('ArrowDown')
    for(let i=0;i<=id;i++)key('ArrowRight')
    key('ArrowDown');key('ArrowLeft')
    key('ArrowDown');key('ArrowRight')
    assert.deepEqual(a.game.car.order,[id+1,2,1])
    key('Escape')
    assert.equal(m.page,'garage')
    assert.equal(m.index,id)
    uniqueIds()
  }
  const b=new Strada()
  assert.deepEqual(b.prefs.designs.slice(0,3),[[1,2,1],[2,2,1],[3,2,1]])
  assert.deepEqual(b.prefs.designs[6],[0,0,0])
  await m.act('car-1')
  await m.act('workshop')
  await m.act('factory')
  assert.deepEqual(a.game.car.order,[0,0,0])
  assert.equal(a.game.car.tint,lineup[1].tint)
  assert.deepEqual(new Strada().prefs.designs.slice(0,3),[[1,2,1],[0,0,0],[3,2,1]])
})
test('Paint, trim and wheel preferences reject malformed storage fields',()=>{
  saved.set('strada-passo-sera-1',JSON.stringify({paints:['map',null,7],designs:[[2,1,-1],{},['2',100,2]]}))
  const p=new Strada().prefs
  assert.deepEqual(p.paints.slice(0,3),[lineup[0].tint,lineup[1].tint,7])
  assert.equal(p.paints[6],lineup[6].tint)
  assert.deepEqual(p.designs.slice(0,3),[[2,1,0],[0,0,0],[0,0,2]])
})

test('The photo camera keeps its aperture and subject while cycling views',()=>{
  const a=app()
  key('KeyP')
  assert.equal(a.menu.orbit.aperture,0)
  assert.equal(document.querySelector('[data-action=focus]'),null)
  key('KeyF');key('KeyG')
  assert.equal(a.menu.orbit.aperture,1)
  assert.equal(a.menu.orbit.focus,1)
  assert(document.querySelector('[data-action=focus]'))
  key('KeyC')
  assert.equal(a.menu.orbit.focus,1)
  assert.equal(a.menu.orbit.aperture,1)
  assert(a.menu.orbit.azimuth<-.1)
  key('KeyF');key('KeyF')
  assert.equal(a.menu.orbit.aperture,0)
  key('KeyP')
  assert.equal(a.menu.page,'')
})

test('A critical hit uses the free-drive camera, can be skipped, and respects reduced motion',async()=>{
  const a=app(),s=a.state
  s.reset(3837);s.started=true;s.vel=23
  s.impact(22,1)
  assert(s.wrecked&&s.incident)
  const v=a.prefs.camera
  key('KeyC')
  assert(!s.incident&&s.wrecked)
  assert.equal(a.prefs.camera,v)
  key('KeyR')
  assert(!s.wrecked)
  a.reducedMotion={matches:true}
  s.impact(22,-1);assert(!s.incident)
  a.action('recover')
  a.reducedMotion={matches:false}
  a.menu.show('pause')
  await a.menu.act('settings');await a.menu.act('set-cinematic');a.menu.close()
  assert(!a.prefs.cinematic)
  s.impact(22,-1);assert(!s.incident)
})

test('Every scenic start opens a real point on the uninterrupted road and preserves the current car',async()=>{
  const {lookouts}=await import('../src/lookouts.js')
  const a=app(),m=a.menu,s=a.state
  await a.select(2)
  a.prefs.imperial=true
  a.prefs.paints[2]=6
  a.setPaint()
  let prev=0
  for(const [i,site] of lookouts.entries()){
    assert(site.d>prev&&site.d<LENGTH)
    prev=site.d
    m.show('pause')
    await m.act('route')
    assert(m.root.querySelector('[data-action=lookouts]'))
    await m.act('lookouts')
    m.highlight(i);m.key('Enter')
    assert.equal(m.page,'viewpoint')
    assert(m.root.textContent.includes(site.description))
    assert(m.root.textContent.includes(' mi'))
    m.key('Escape')
    assert.equal(m.index,i)
    m.key('Enter');m.key('Enter')
    assert(!m.page)
    assert.equal(s.entry,site.d)
    assert.equal(s.d,site.d)
    assert.equal(s.carId,2)
    assert.equal(a.game.car.tint,6)
    assert.equal(sections[s.sector].name,site.section)
    assert.equal(s.vel,0)
    assert(!s.racing&&!s.started)
  }
  a.restart(0,'trial')
  m.show('route')
  assert(!m.root.querySelector('[data-action=lookouts]'))
  await m.act('lookouts');await m.act('site-5');await m.act('siteNow')
  assert.equal(s.d,0);assert(s.racing);assert.equal(m.page,'route')
})

test('The race grid, event locks, standings and transition to free drive work with the real physics state',async()=>{
  const a=app(),s=a.state,m=a.menu,h=a.hud
  key('Escape')
  const rows=()=>[...document.querySelectorAll('.places tbody tr')]
  assert(m.root.querySelector('[data-action="race"]'))
  await m.act('race')
  assert.equal(rows().length,6)
  assert.match(rows()[5].textContent,/You/)
  key('ArrowRight')
  assert.equal(a.prefs.difficulty,1)
  await m.act('raceNow')
  assert(s.competing&&!s.racing&&!m.page&&!s.trafficEnabled)
  assert.equal(s.race.difficulty,1)
  assert.equal(s.traffic.length,5)
  h.update(s,70,60)
  assert(!by('standing').hidden&&!by('timer').hidden)
  assert.equal(by('rank').textContent,'6')
  assert.equal(by('discipline').textContent,'Road race')
  key('Escape')
  await m.act('garage')
  await m.act('car-2')
  assert.equal(s.race.player.carId,2)
  key('Escape');key('Escape')
  a.action('pilot')
  assert(!s.autopilot)
  for(let i=0;i<60;i++)s.tick({throttle:1,brake:0,turn:0,hand:false})
  h.update(s,520,58)
  assert(s.started&&s.runTime>0)
  assert.match(by('rival').textContent,/Lead|Next/)
  a.action('pause')
  assert(!m.root.querySelector('[data-action="garage"]'))
  assert(!m.root.querySelector('[data-action="trial"]'))
  const traffic=a.prefs.traffic
  for(const name of ['lookouts','garage','car-0','set-traffic','set-difficulty','sector-1','trialNow','bookmarkNow','endTrialNow'])await m.act(name)
  assert.equal(s.carId,2)
  assert.equal(m.page,'pause')
  assert.equal(a.prefs.traffic,traffic)
  assert.equal(a.prefs.difficulty,1)
  assert(s.competing)
  await m.act('standings')
  assert.equal(rows().length,6)
  assert.equal(rows()[s.race.place-1].className,'playerRow')
  key('Escape')
  await m.act('endRace')
  const where=s.d
  await m.act('endRaceNow')
  assert.equal(s.mode,'drive')
  assert.equal(s.d,where)
  assert(!s.race&&s.trafficEnabled&&!s.started)
  h.update(s,2000,60)
  assert(by('standing').hidden&&by('timer').hidden)
  uniqueIds()
})
test('Finishing a race distinguishes times from distance left and cannot overwrite a trial result',async()=>{
  const a=app(),s=a.state,m=a.menu
  a.prefs.best=719.83
  a.restart(0,'race')
  s.d=LENGTH-.03;s.vel=32;s.started=true;s.sector=5;s.runTime=s.race.elapsed=711
  s.race.order[0].finishTime=701
  s.race.order[0].car.finished=true
  s.tick({throttle:1,turn:0,hand:false,brake:0})
  assert.equal(m.page,'finish')
  assert.equal(s.race.place,2)
  const rows=m.root.querySelectorAll('.places tbody tr')
  assert.equal(rows.length,6)
  assert.match(rows[1].textContent,/You.*\+10\./)
  assert.match(rows[2].textContent,/left/)
  assert.equal(a.prefs.best,719.83)
  assert(!a.record)
  await m.act('restartNow')
  assert.equal(s.mode,'race')
  assert(!s.started&&!s.finished&&s.d===0&&s.race.place===6)
})
test('A stage race goes on from stage to stage, can be left and picked up, and counts only at the end',async()=>{
  localStorage.removeItem('avanti-stage-race-1')
  const a=app(),s=a.state,m=a.menu,h=a.hud
  const finish=()=>{
    s.started=true;s.d=s.goal-.03;s.vel=32;s.race.elapsed=s.race.release+130
    s.tick({throttle:1,turn:0,hand:false,brake:0})
    assert.equal(m.page,'finish')
  }
  key('Escape')
  await m.act('race')
  await m.act('raceTour')
  assert(s.competing&&s.heat.leg===0&&s.goal===4000&&!m.page)
  h.update(s,70,60)
  assert.equal(by('discipline').textContent,'Stage 1 of 6')
  const place=a.progress.data.place
  finish()
  assert.equal(a.progress.data.place,place,'no place until the last stage')
  assert.match(m.root.textContent,/Stage 1 of 6/)
  assert(!/left/.test(m.root.querySelector('.places').textContent),'every car has a time')
  await m.act('raceStop')
  assert.equal(m.page,'home')
  assert.equal(s.mode,'drive')
  assert.match(m.root.querySelector('[data-action="race"]').textContent,/Stage 2 of 6/)
  // Another visit reads it back.
  assert.deepEqual(new StageRace().saved,a.stageRace.saved)
  await m.act('race')
  assert.equal(m.root.querySelectorAll('.places tbody tr').length,6)
  await m.act('raceNext')
  for(let leg=1;leg<6;leg++){
    assert.equal(s.heat.leg,leg)
    assert.equal(s.sector,leg)
    assert.equal(s.goal,(leg+1)*4000)
    // The same stage again starts with the same gaps.
    const release=s.race.release
    if(leg===2){a.restart();assert.equal(s.heat.leg,2);assert.equal(s.race.release,release)}
    finish()
    if(leg<5)await m.act('raceNext')
  }
  assert.equal(a.progress.data.place,s.race.place)
  assert.equal(a.stageRace.saved,null)
  assert.match(m.root.textContent,/Race again|New stage race/)
  uniqueIds()
})
test('Minimal instruments and the accessible speed text survive camera changes and reloads',async()=>{
  const a=app(),s=a.state,m=a.menu,h=a.hud
  a.action('pause');await m.act('settings');await m.act('set-layout')
  assert.equal(a.prefs.layout,1)
  assert(h.root.classList.contains('compact'))
  m.close()
  s.vel=64;h.update(s,100,60)
  assert.equal(by('speed').textContent,'143')
  assert.equal(by('units').textContent,'mph')
  assert(by('speedFace').innerHTML.includes('<path'))
  for(let i=0;i<4;i++)a.action('camera')
  assert(h.root.querySelector('.instruments').hidden)
  a.action('camera')
  assert(!h.root.querySelector('.instruments').hidden)
  const next=new Strada()
  assert.equal(next.prefs.layout,1)
  uniqueIds()
})

test('Photo starts inside the selected car, protects an exposure and restores the live view',()=>{
  const a=app(),m=a.menu
  a.prefs.camera=4
  a.applyPrefs()
  key('KeyP')
  assert.equal(m.orbit.seat,1)
  key('KeyF');key('KeyG');key('KeyG')
  assert.equal(m.orbit.focus,2)
  assert.equal(document.querySelector('[data-action=focus]').textContent.trim(),'Dials')
  key('KeyC')
  assert.equal(m.orbit.seat,2)
  assert(m.orbit.x>0)
  const copy={...m.orbit}
  a.saving=true
  for(const name of ['KeyF','KeyG','KeyC','Equal','KeyS','KeyD'])key(name)
  assert.deepEqual(m.orbit,copy)
  a.saving=false
  key('KeyC')
  assert.equal(m.orbit.seat,3)
  assert.equal(m.orbit.focus,2)
  assert(m.orbit.fov<40)
  key('KeyC')
  assert.equal(m.orbit.seat,4)
  key('KeyG')
  assert.equal(document.querySelector('[data-action=focus]').textContent.trim(),'Selector')
  key('KeyC')
  assert(!m.orbit.seat)
  assert.equal(m.orbit.focus,0)
  assert.equal(m.orbit.aperture,1)
  assert.equal(document.querySelector('[data-action=focus]').textContent.trim(),'Car')
  key('KeyP')
  assert.equal(m.page,'')
  assert.equal(a.prefs.camera,4)
  assert.equal(a.game.camIndex,4)
})

test('The puncture indicator locates all four corners, separates the warning from the action and clears after repair',()=>{
  const a=app(),h=a.hud,s=a.state
  s.tyreDamage[0]=1;s.tyreDamage[2]=.58;s.ride.burstMask=1
  s.ride.wheels[0].burst=true;s.ride.wheels[0].pressure=0
  h.update(s,330,60)
  const button=by('signal')
  assert.equal(button.hidden,false)
  assert.equal(button.querySelectorAll('svg.axle rect').length,4)
  assert.equal(button.querySelector('b').textContent,'Front left tyre burst')
  assert.match(button.getAttribute('aria-label'),/to repair/)
  s.ride.wheels[3].burst=true;s.ride.burstMask=9
  h.update(s,355,60)
  assert.equal(button.querySelector('b').textContent,'2 tyres burst')
  assert.equal(button.querySelectorAll('rect[fill="#ff6246"]').length,2)
  s.recover()
  h.update(s,426,60)
  assert.equal(button.hidden,true)
  assert.equal(button.hasAttribute('aria-label'),false)
})
test('Driving keys can be rebound on the Controls page, swap on conflict, persist and reset',async()=>{
  const a=app(),m=a.menu,map=a.keymap
  assert.equal(map.actionFor('KeyW'),'throttle')
  a.action('pause')
  await m.act('controls')
  assert.equal(m.page,'controls')
  const rowFor=id=>m.root.querySelector('[data-action="bind-'+id+'"]')
  assert.match(rowFor('throttle').textContent,/Accelerate\s*W/)
  assert.equal(m.root.querySelector('[data-action="bind-reset"]'),null)
  // Esc cancels a capture and leaves the page open.
  await m.act('bind-throttle')
  assert.equal(m.capture,'throttle')
  assert.match(rowFor('throttle').textContent,/Press a key/)
  key('Escape')
  assert.equal(m.capture,null)
  assert.equal(m.page,'controls')
  assert.equal(map.actionFor('KeyW'),'throttle')
  // A free key moves the action.
  await m.act('bind-throttle')
  key('KeyI')
  assert.equal(map.actionFor('KeyI'),'throttle')
  assert.equal(map.actionFor('KeyW'),undefined)
  assert.match(rowFor('throttle').textContent,/Accelerate\s*I/)
  assert(m.root.querySelector('[data-action="bind-reset"]'))
  // A key in use swaps the two actions, so none is left without a key.
  await m.act('bind-camera')
  key('KeyR')
  assert.equal(map.actionFor('KeyR'),'camera')
  assert.equal(map.actionFor('KeyC'),'recover')
  assert.match(m.bindNote,/Recover/)
  // Reserved keys are refused and nothing changes.
  await m.act('bind-brake')
  key('Tab')
  assert.equal(map.actionFor('KeyS'),'brake')
  assert.match(m.bindNote,/cannot be used/)
  // The new keys drive, the old one no longer does, arrows always do.
  m.close()
  key('KeyW')
  assert.equal(a.input.read().throttle,0)
  key('KeyI')
  assert.equal(a.input.read().throttle,1)
  key('KeyI','keyup')
  key('ArrowUp')
  assert.equal(a.input.read().throttle,1)
  key('ArrowUp','keyup')
  // Menus keep their fixed keys: W still resumes from Pause.
  key('Escape')
  assert.equal(m.page,'pause')
  key('KeyW')
  assert.equal(m.page,'')
  // The choice survives a reload, and a reset restores every default.
  const again=new Strada()
  assert.equal(again.keymap.actionFor('KeyI'),'throttle')
  assert.equal(again.keymap.label('recover'),'C')
  a.action('pause')
  await m.act('controls')
  await m.act('bind-reset')
  assert.equal(map.actionFor('KeyW'),'throttle')
  assert.equal(map.custom,false)
  assert.equal(new Strada().keymap.actionFor('KeyI'),undefined)
  m.close()
})
test('A stored key map with a duplicate or unknown key falls back to defaults',()=>{
  app()
  saved.set('avanti-keys-1',JSON.stringify({throttle:'KeyS',camera:'F5',left:7}))
  const k=new Strada().keymap
  assert.equal(k.actionFor('KeyW'),'throttle')
  assert.equal(k.actionFor('KeyS'),'brake')
  assert.equal(k.custom,false)
  saved.clear()
})
test('The stage list starts a stage, a finish records its best and Retry repeats the same stage',async()=>{
  const a=app(),m=a.menu,s=a.state
  a.action('pause')
  await m.act('trial')
  assert.equal(m.page,'stages')
  assert(m.root.querySelector('[data-action="tour"]'))
  assert.equal(m.root.querySelectorAll('[data-action^="stage-"]').length,10)
  assert.match(m.root.querySelector('[data-action="stage-s2"]').textContent,/Bosco Verde.*—/)
  await m.act('stage-s2')
  assert.equal(m.page,'')
  assert.equal(s.mode,'trial')
  assert.equal(s.stage.id,'s2')
  assert.equal(s.d,4000)
  assert.equal(s.goal,8000)
  // Cross the stage goal.
  s.started=true
  Object.assign(s,{d:8000.3,runTime:88.5})
  s.tick()
  assert.equal(s.finished,true)
  assert.equal(m.page,'finish')
  assert.equal(a.record,true)
  const first=s.timing
  assert(first>88.5&&first<88.52)
  assert.equal(a.stages.best(s.stage),first)
  assert.equal(a.prefs.best,0,'a stage never becomes the whole-road best')
  assert.match(m.root.textContent,/New personal best/)
  assert.match(m.root.textContent,/Retry stage/)
  assert.match(m.root.textContent,/2\.5 mi/)
  // Retry keeps the stage. A slower run is not a record.
  await m.act('restartNow')
  assert.equal(s.stage.id,'s2')
  assert.equal(s.d,4000)
  assert.equal(s.finished,false)
  s.started=true
  Object.assign(s,{d:8000.3,runTime:120})
  s.tick()
  assert.equal(a.record,false)
  assert.equal(a.stages.best(s.stage),first)
  // From the finish, the list shows the time and the whole road stays reachable.
  await m.act('stages')
  assert.equal(m.page,'stages')
  assert.match(m.root.querySelector('[data-action="stage-s2"]').textContent,/1:28\.5/)
  await m.act('tour')
  assert.equal(m.page,'trial')
  await m.act('trialNow')
  assert.equal(s.stage,null)
  assert.equal(s.goal,24000)
  assert.equal(s.d,0)
  // Leaving a stage for free drive removes its goal.
  a.action('pause')
  await m.act('trial')
  assert.equal(m.page,'endTrial')
  a.restart(4000,'trial',a.state.stage)
  await m.act('stage-s1')
  assert.equal(s.stage,null,'a running trial cannot jump stage')
  m.close()
  a.restart(0,'trial',(await import('../src/stages.js')).stageById('s1'))
  s.started=true
  a.action('pause')
  await m.act('trial')
  await m.act('endTrialNow')
  assert.equal(s.mode,'drive')
  assert.equal(s.stage,null)
  assert.equal(s.goal,24000)
})
test('A new player starts in the Strale with two stages, sees what opens the rest and earns it at the finish',async()=>{
  const a=app(false),m=a.menu,s=a.state
  assert.equal(a.prefs.car,2)
  // Loading selects the saved car. The helper skips loading, so do it here.
  await a.select(a.prefs.car)
  assert.equal(s.carId,2)
  assert.equal(a.progress.count,0)
  a.action('pause')
  assert.match(m.root.querySelector('[data-action="awards"]').textContent,/0 \/ 25/)
  assert.equal(m.root.querySelector('[data-action="race"]'),null)
  assert.match(m.root.textContent,/Road race.*Drive all six sectors of the road in free drive/)
  // Locked actions do nothing, whether clicked or sent directly.
  await m.act('locked')
  assert.equal(m.page,'pause')
  await m.act('race')
  assert.equal(m.page,'pause')
  await m.act('trial')
  assert.equal(m.root.querySelectorAll('[data-action^="stage-"]').length,2)
  assert.equal(m.root.querySelectorAll('.row.locked').length,9)
  assert.equal(m.root.querySelector('[data-action="tour"]'),null)
  await m.act('stage-s5')
  assert.equal(s.mode,'drive')
  await m.act('tour')
  assert.equal(m.page,'stages')
  await m.act('trialNow')
  assert.equal(s.mode,'drive')
  // Finish the first stage cleanly: two achievements, two new stages.
  await m.act('stage-s1')
  assert.equal(s.stage.id,'s1')
  s.started=true
  Object.assign(s,{d:4000.3,runTime:300})
  s.tick()
  assert.equal(m.page,'finish')
  assert.deepEqual(a.unlocked.map(x=>x.id),['first','clean'])
  assert.match(m.root.textContent,/First run.*Unlocked San Luca/)
  assert.match(m.root.textContent,/Clean hands.*Unlocked Val di Rocca/)
  await m.act('stages')
  assert.equal(m.root.querySelectorAll('[data-action^="stage-"]').length,4)
  // The garage offers the Strale, the Corrente and the Vetta, and names what opens the others and the tune.
  await m.act('restartNow')
  assert.deepEqual(a.unlocked,[])
  a.action('pause')
  await m.act('garage')
  assert.deepEqual([...m.root.querySelectorAll('[data-action^="car-"]')].map(b=>b.dataset.action),['car-2','car-6','car-7'])
  assert.match(m.root.textContent,/Corsa 6S.*Finish three different stages/)
  assert.match(m.root.textContent,/Clubsport tune.*Set a bronze time on any stage/)
  await m.act('car-0')
  assert.equal(s.carId,2)
  await m.act('tune')
  assert.equal(s.tune,0)
  // Achievements page lists all sixteen with two earned, and it all survives a reload.
  m.close();a.action('pause')
  await m.act('awards')
  assert.equal(m.root.querySelectorAll('.award').length,25)
  assert.equal(m.root.querySelectorAll('.award.done').length,2)
  // Each one opens a page that says how, and starts what it asks for or shows what comes first.
  await m.act('award-valley')
  assert.equal(m.root.querySelector('h1').textContent,'Upper valley')
  assert.match(m.root.textContent,/Open Time trial on the start screen.*Choose Val di Rocca.*finish line/)
  await m.act('award-climb')
  assert.match(m.root.textContent,/First earn Going long/)
  await m.act('award-double')
  await m.act('back')
  assert.equal(m.page,'awards')
  await m.act('award-valley')
  assert.match(m.root.textContent,/Finish or leave the run/)
  a.restart(0,'drive');m.show('awards')
  await m.act('award-valley')
  await m.act('stage-s4')
  assert.equal(s.stage.id,'s4')
  const again=new Strada()
  assert.equal(again.progress.count,2)
  assert.equal(again.prefs.car,2)
  m.close()
})
test('An earned tune switches on in the garage, changes the car and is remembered',async()=>{
  const a=app(),m=a.menu,s=a.state
  assert.equal(s.tune,0)
  a.action('pause')
  await m.act('garage')
  assert.match(m.root.querySelector('[data-action="tune"]').textContent,/Clubsport tune.*Off/)
  await m.act('tune')
  assert.equal(s.tune,1)
  assert.match(s.car.name,/Corsa 6S Clubsport/)
  assert.match(m.root.textContent,/Corsa 6S Clubsport/)
  assert.equal(new Strada().prefs.tunes[0],true)
  await m.act('car-2')
  assert.equal(s.tune,0,'each car keeps its own choice')
  await m.act('car-0')
  assert.equal(s.tune,1)
  await m.act('tune')
  assert.equal(s.tune,0)
  m.close()
})
test('A personal best reaches the leaderboard, and another player races its ghost from the board and from a link',async t=>{
  const {DatabaseSync}=await import('node:sqlite')
  const {player}=await import('../server/player.js')
  const {board}=await import('../server/board.js')
  const db=new DatabaseSync(':memory:')
  const DB={prepare(sql){
    const query=db.prepare(sql)
    return {bind(...args){return {async first(){return query.get(...args)??null},async run(){return query.run(...args)},async all(){return {results:query.all(...args)}}}}}
  }}
  const files=globalThis.fetch
  globalThis.fetch=async(path,init)=>{
    if(!String(path).startsWith('/api/'))return files(path,init)
    const handler=path==='/api/board'?board:player
    return handler(new Request('https://avanti.example'+path,{...init,headers:{...init.headers,Origin:'https://avanti.example'}}),{DB})
  }
  globalThis.location.origin='https://avanti.example';globalThis.location.pathname='/'
  t.after(()=>{globalThis.fetch=files;db.close()})
  const settle=async a=>{for(let i=0;i<6;i++){await a.profile.queue;await new Promise(done=>setTimeout(done,5))}}
  // First player: drive stage s1 for real samples, finish, and the run is posted.
  const a=app(),m=a.menu,s=a.state
  a.prefs.assist=1;a.applyPrefs()
  a.action('pause');await m.act('trial');await m.act('stage-s1')
  s.started=true
  // A drive a car could make: away from rest and slower through the corners. The server checks that.
  const real=plan(0,4000)
  for(let i=1;i<=200;i++){Object.assign(s,{d:Math.min(3999.9,real.at(i*.5*real.total/100.5)),runTime:i*.5});a.trial.tick(s)}
  Object.assign(s,{d:4000.3,runTime:100.5});s.tick()
  assert.equal(m.page,'finish')
  assert.equal(a.record,true)
  await settle(a)
  assert.equal(a.profile.linked,true)
  const mine=a.board.cache.s1?.mine
  assert.equal(mine?.rank,1)
  assert(Math.abs(mine.time-s.timing)<.002)
  assert.match(m.root.textContent,/Copy challenge link/)
  let copied=''
  Object.defineProperty(globalThis,'navigator',{value:{...globalThis.navigator,clipboard:{writeText:async text=>{copied=text}}},configurable:true})
  await m.act('board-share')
  assert.equal(copied,'https://avanti.example/#run='+mine.id)
  // The board lists it under a generated driver name until a name is set.
  await m.act('stages');await m.act('board')
  await settle(a);await new Promise(done=>setTimeout(done,20))
  assert.equal(m.page,'board')
  assert.match(m.root.textContent,/Lago di Sera/)
  assert.match(m.root.textContent,/Driver /)
  assert.match(m.root.textContent,/place 1/)
  // Second player on another device: reads the board and races that ghost.
  const b=app(),n=b.menu,r=b.state
  assert.equal(b.profile.linked,false)
  b.action('pause');await n.act('trial');await n.act('board')
  await new Promise(done=>setTimeout(done,30))
  assert.equal(n.root.querySelectorAll('[data-action^="board-run-"]').length,1)
  await n.act('board-run-'+mine.id)
  assert.equal(n.page,'')
  assert.equal(r.stage.id,'s1')
  assert.equal(r.mode,'trial')
  r.started=true
  b.trial.show(r,b.prefs.rival)
  assert.match(r.rival.label,/^Driver /)
  assert(Math.abs(r.rival.target-mine.time)<.002)
  // The same run from a challenge link, which may open a stage still locked.
  const run=await b.board.ghost(mine.id)
  assert.equal(run.stage,'s1')
  b.progress.all=false;b.progress.data.done=[]
  b.challenge={...run,stage:'s1'}
  b.restart(0,'drive')
  n.show('challenge')
  assert.match(n.root.textContent,/Time to beat/)
  await n.act('challengeNow')
  assert.equal(r.stage.id,'s1')
  assert.equal(b.trial.visitor.line,run.line)
  // Retry keeps the ghost. Choosing another stage drops it.
  await b.restart()
  assert.equal(b.trial.visitor?.line,run.line)
  b.restart(4000,'trial',(await import('../src/stages.js')).stageById('s2'))
  assert.equal(b.trial.visitor,null)
  n.close();m.close()
})
test('Free drive credits each sector from wherever it began, and the finish names what to do next',async()=>{
  const a=app(false),m=a.menu,s=a.state
  await a.select(6)
  // Join at the third sector: the half sector before the first line does not count.
  a.restart(9000,'drive')
  s.started=true
  for(const d of [12000.3,16000.3,20000.3]){s.d=d;s.tick()}
  assert.deepEqual(a.progress.data.sectors,[3,4])
  s.d=24000.3;s.tick()
  assert.equal(m.page,'finish')
  assert.deepEqual(a.progress.data.sectors,[3,4,5])
  assert.deepEqual(a.unlocked,[])
  assert.match(m.root.textContent,/Next.*Finish any stage.*Unlocks San Luca/)
  // The rest from the lake. The achievement arrives at the third line, with a notice.
  await m.act('restartNow')
  s.started=true
  for(const d of [4000.3,8000.3])s.d=d,s.tick()
  assert(!a.progress.earned('tourist'))
  s.d=12000.3;s.tick()
  assert(a.progress.earned('tourist')&&a.progress.has('mode','race'))
  // A timed stage earns no free-drive sector.
  const b=app(false)
  await b.menu.act('stage-s1')
  b.state.started=true
  Object.assign(b.state,{d:4000.3,runTime:300});b.state.tick()
  assert.deepEqual(b.progress.data.sectors,[])
})
test('Menus say what they will do: restart names the run, and fixed settings say why',async()=>{
  const a=app(),m=a.menu,s=a.state
  a.action('pause');await m.act('restart')
  assert.match(m.root.textContent,/Back to the lake/)
  m.close()
  await m.act('stage-s2')
  a.action('pause');await m.act('restart')
  assert.match(m.root.textContent,/Retry .*start line of this stage/)
  m.close()
  s.started=true
  assert.equal(lockReason(a,'weather'),'Fixed during a run')
  s.started=false
  assert.equal(lockReason(a,'weather'),'')
  a.restart(0,'drive')
  assert.equal(lockReason(a,'gearbox'),'')
  await a.select(6)
  assert.equal(lockReason(a,'gearbox'),'Single speed')
})
test('A personal best goes to the leaderboard only when it was driven with Sport handling',async()=>{
  for(const [assist,expected] of [[0,0],[1,1]]){
    const a=app(),m=a.menu,s=a.state
    a.prefs.assist=assist;a.applyPrefs()
    const calls=[]
    a.board.submit=(...args)=>{calls.push(args);return Promise.resolve()}
    a.profile.push=()=>Promise.resolve()
    await m.act('stage-s1')
    s.started=true
    assert.equal(lockReason(a,'assist'),'Fixed during a run')
    a.trial.finish=()=>{a.trial.sent='AAAA'}
    Object.assign(s,{d:4000.3,runTime:200});s.tick()
    await new Promise(r=>setTimeout(r,0))
    assert.equal(calls.length,expected)
    assert.equal(/need Sport handling/.test(m.root.textContent),!expected)
    if(expected)assert.deepEqual(calls[0].slice(0,3),['s1',s.carId,s.tune])
  }
})

test('The start screen offers the choices before driving, and Quit in the pause menu leads back to it',async()=>{
  const a=app(false),m=a.menu,s=a.state
  await a.select(a.prefs.car)
  m.show('home')
  const actions=()=>[...m.root.querySelectorAll('[data-action]')].map(e=>e.dataset.action)
  assert.equal(m.root.querySelector('h1').textContent,'Start')
  for(const name of ['drive','garage','trial','radio','awards','profile','settings','controls'])assert(actions().includes(name),name)
  assert(!actions().includes('bookmarkNow'),'nothing to resume on a first visit')
  // Nothing lies behind the start screen: Back stays on it.
  await m.act('back')
  assert.equal(m.page,'home')
  // A page opened from it returns to it.
  await m.act('garage');assert.equal(m.page,'garage')
  await m.act('back');assert.equal(m.page,'home')
  await m.act('drive')
  assert.equal(m.page,'')
  // A timed run that goes badly can be left: Quit resets to free drive at the start and shows the start screen.
  await m.act('stage-s1');assert(s.racing)
  m.show('pause')
  assert(actions().includes('restart')&&actions().includes('quit'))
  // Quit asks first. No is selected, and choosing it returns to the pause menu with the run intact.
  await m.act('quit')
  assert.equal(m.page,'quit')
  assert.match(m.root.textContent,/Are you sure\?/)
  assert.deepEqual([...m.root.querySelectorAll('.row')].map(e=>e.dataset.action),['quitNow','back'])
  assert.equal(m.items[m.index].dataset.action,'back')
  await m.act('select')
  assert.equal(m.page,'pause')
  assert(s.racing)
  await m.act('quit');await m.act('quitNow')
  assert.equal(m.page,'home')
  assert(!s.racing&&!s.started&&s.d<1)
  // A free drive that got somewhere is offered again from the start screen.
  await m.act('drive')
  s.started=true;s.d=5200;s.vel=20
  m.show('pause');await m.act('quit');await m.act('quitNow')
  assert.equal(a.journey.saved,5200)
  assert(actions().includes('bookmarkNow'))
  await m.act('bookmarkNow')
  assert.equal(m.page,'')
  assert(Math.abs(s.d-5200)<1)
})
