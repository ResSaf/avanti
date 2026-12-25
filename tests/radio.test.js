// The car radio's logic, with MusicKit replaced by a small stand-in.
import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Radio,entry} from '../src/radio.js'
import {lockReason,groups} from '../src/settings.js'
import {actions} from '../src/keymap.js'
import {AudioDirector} from '../src/audio.js'

function car(prefs={source:0,music:.5,muted:false}){
  const app={prefs,menu:{page:'',build(){}},hud:{shown:[],radio(now,playing){this.shown.push(now&&{...now,playing})},toast(){}},audio:{cue(){}},applied:0,applyPrefs(){this.applied++}}
  app.radio=new Radio(app,true)
  return app
}
function kit(){
  return {
    isAuthorized:true,isPlaying:false,nowPlayingItem:null,volume:1,storefrontId:'se',calls:[],
    async setQueue(q){this.calls.push(['queue',q]);this.nowPlayingItem={title:'Song',artistName:'Band',attributes:{url:'https://music.apple.com/x'}}},
    async play(){this.calls.push(['play']);this.isPlaying=true},
    async pause(){this.calls.push(['pause']);this.isPlaying=false},
    async stop(){this.isPlaying=false},
    async unauthorize(){this.isAuthorized=false},
    async skipToNextItem(){this.calls.push(['next'])},
    async skipToPreviousItem(){this.calls.push(['prev'])},
    api:{music:async()=>({data:{data:[]}})}
  }
}

test('API resources become playable lines, and unknown kinds are dropped',()=>{
  assert.deepEqual(entry({id:'p.1',type:'library-playlists',attributes:{name:'Road'}}),{kind:'playlist',id:'p.1',title:'Road',note:'Playlist'})
  assert.deepEqual(entry({id:'9',type:'songs',attributes:{name:'Volare',artistName:'Gipsy Kings'}}),{kind:'song',id:'9',title:'Volare',note:'Gipsy Kings'})
  assert.equal(entry({id:'1',type:'music-videos',attributes:{name:'Clip'}}),null)
  assert.equal(entry({id:'1',type:'songs'}),null)
  assert.equal(entry(null),null)
})

test('nothing is loaded from Apple before the player asks, and the page offers to connect',async()=>{
  const app=car()
  assert.equal(app.radio.kit,null)
  assert.equal(app.radio.connected,false)
  assert.equal(await app.radio.toggle(),false)
  assert.equal(await app.radio.skip(),false)
  const html=app.radio.page()
  assert.match(html,/data-action="radio-connect"/)
  assert.doesNotMatch(html,/radio-play-/)
})

test('picking something switches the car to Apple Music and plays it',async()=>{
  const app=car()
  const k=app.radio.kit=kit()
  app.radio.shelves=[['Your playlists',[{kind:'playlist',id:'p.1',title:'Road <b>',note:'Playlist'}]]]
  const html=app.radio.page()
  assert.match(html,/data-action="radio-play-0"/)
  assert.match(html,/Road &#60;b&#62;/)
  assert.match(html,/alt="Listen on Apple Music"/)
  await app.radio.act('play-0')
  assert.equal(app.prefs.source,1)
  assert.deepEqual(k.calls,[['queue',{playlist:'p.1'}],['play']])
  assert.equal(await app.radio.skip(),true)
  assert.equal(await app.radio.toggle(),true)
  assert.equal(k.isPlaying,false)
})

test('the Music slider and the Sound switch set the Apple Music volume',()=>{
  const app=car({source:1,music:.25,muted:false})
  const k=app.radio.kit=kit()
  app.radio.level()
  assert.equal(k.volume,.25)
  app.prefs.muted=true
  app.radio.level()
  assert.equal(k.volume,0)
})

test('the strip on the driving screen follows the song and disconnecting returns to the built-in soundtrack',async()=>{
  const app=car({source:1,music:.5,muted:false})
  const k=app.radio.kit=kit()
  await k.setQueue({});await k.play()
  app.radio.sync()
  assert.deepEqual(app.hud.shown.at(-1),{title:'Song',artist:'Band',url:'https://music.apple.com/x',playing:true})
  app.prefs.source=0
  app.radio.show()
  assert.equal(app.hud.shown.at(-1),null)
  app.prefs.source=1
  await app.radio.act('disconnect')
  assert.equal(app.prefs.source,0)
  assert.equal(app.radio.connected,false)
  assert.equal(app.radio.now,null)
})

test('settings carry the source and the built-in track choice steps aside for Apple Music',()=>{
  const audio=groups.find(([name])=>name==='Audio')[1].map(([key])=>key)
  assert.ok(audio.includes('source')&&audio.includes('radio'))
  const app={state:{car:{}},prefs:{source:1},reducedMotion:{matches:false}}
  assert.equal(lockReason(app,'track'),'Apple Music')
  app.prefs.source=0
  assert.equal(lockReason(app,'track'),'')
  assert.ok(actions.some(([id,,code])=>id==='music'&&code==='KeyK'))
  assert.ok(actions.some(([id,,code])=>id==='prev'&&code==='KeyJ'))
})

test('quitting pauses the music, and one tap on the start screen or the pause menu pauses or plays it',async()=>{
  const app=car({source:1,music:.5,muted:false})
  let drawn=0
  app.menu.rebuild=()=>{drawn++;const c=app.radio.control;app.radio.drawn=c?c.label+c.title:''}
  const k=app.radio.kit=kit()
  // Nothing chosen yet: no row, and nothing to pause.
  await app.radio.hush()
  assert.deepEqual(k.calls,[])
  assert.equal(app.radio.control,null)
  await app.radio.play({kind:'song',id:'9'})
  app.menu.page='pause'
  app.radio.sync()
  assert.equal(app.radio.control.label,'Pause music')
  assert.equal(drawn,1)
  app.radio.sync()
  assert.equal(drawn,1,'an unchanged row is left alone')
  await app.radio.hush()
  assert.equal(k.isPlaying,false)
  app.menu.page='home'
  app.radio.sync()
  assert.equal(app.radio.control.label,'Play music')
  assert.equal(drawn,2)
  await app.radio.act('toggle')
  assert.equal(k.isPlaying,true)
})

test('leaving the game on an iPhone closes the sound, and the next tap starts it fresh at the same place in the song',()=>{
  const log=[]
  const player=()=>({src:'a.mp3',currentTime:42,getAttribute(){return this.src||null},removeAttribute(){this.src=''},load(){},pause(){}})
  const build=()=>{
    const audio=Object.create(AudioDirector.prototype)
    const el=player()
    return Object.assign(audio,{prefs:{source:0,music:.5,sfx:.8,muted:false},i:1,cues:{clear(){}},decks:[{el}],music:el,
      ac:{state:'running',async suspend(){log.push('suspend')},async resume(){log.push('resume')},async close(){log.push('close')}}})
  }
  const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  const device=(userAgent,maxTouchPoints)=>Object.defineProperty(globalThis,'navigator',{value:{userAgent,maxTouchPoints},configurable:true})
  try{
    // Chrome on an iPhone names itself CriOS but is WebKit all the same.
    device('Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 CriOS/143.0 Mobile/15E148 Safari/604.1',5)
    const phone=build()
    phone.sleep(true)
    assert.deepEqual(log,['close'])
    assert.equal(phone.ac,null)
    assert.deepEqual(phone.place,[1,42])
    phone.sleep(false)
    assert.deepEqual(log,['close'],'nothing is resumed outside a tap')
    // Everywhere else the sound sleeps and wakes as before.
    for(const [agent,touch] of [['Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/143.0',0],['Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile',5]]){
      log.length=0;device(agent,touch)
      const other=build()
      other.sleep(true);other.sleep(false)
      assert.deepEqual(log,['suspend','resume'])
    }
  }finally{
    if(saved)Object.defineProperty(globalThis,'navigator',saved);else delete globalThis.navigator
  }
})

test('a call that cuts the sound on an iPhone gives a fresh start at the next tap, even if iOS says that all is well again',()=>{
  const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  const device=userAgent=>Object.defineProperty(globalThis,'navigator',{value:{userAgent,maxTouchPoints:5},configurable:true})
  const build=()=>{
    const audio=Object.create(AudioDirector.prototype)
    const ac={state:'running',currentTime:0,addEventListener(type,run){this.run=run},async resume(){},async close(){}}
    Object.assign(audio,{prefs:{source:0,music:.5,sfx:.8,muted:false},i:0,ac,closed:0,close(){this.closed++;this.ac=null},musicPlay(){}})
    audio.watch(ac)
    return [audio,ac,state=>{ac.state=state;ac.run()}]
  }
  try{
    device('Mozilla/5.0 (iPhone; CPU iPhone OS 26_2 like Mac OS X) AppleWebKit/605.1.15 CriOS/143.0 Mobile/15E148')
    const [audio,,change]=build()
    globalThis.window??={}
    audio.start()
    assert.equal(audio.closed,0,'an ordinary tap leaves the sound alone')
    change('interrupted');change('running')
    audio.start()
    assert.equal(audio.closed,1)
    // A timer from another app can stop the sound clock without any event.
    const [quiet,clock]=build()
    clock.currentTime=5
    assert.equal(quiet.stalled(1000),false)
    clock.currentTime=7
    assert.equal(quiet.stalled(3000),false,'a clock that moves is fine')
    assert.equal(quiet.stalled(3200),false,'two quick taps say nothing')
    assert.equal(quiet.stalled(5000),true)
    device('Mozilla/5.0 (Linux; Android 16) Chrome/143.0 Mobile')
    const [other,,shift]=build()
    shift('interrupted');shift('running')
    other.start()
    assert.equal(other.closed,0)
  }finally{
    if(saved)Object.defineProperty(globalThis,'navigator',saved);else delete globalThis.navigator
  }
})
