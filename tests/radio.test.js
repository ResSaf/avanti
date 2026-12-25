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

test('with the player\'s own music app the game leaves the music and Apple alone',async()=>{
  const app=car({source:1,music:.5,muted:false})
  const k=app.radio.kit=kit()
  await k.play()
  await app.radio.act('own')
  assert.equal(app.prefs.source,2)
  assert.equal(k.isPlaying,false)
  assert.equal(app.radio.on,false)
  assert.equal(app.radio.label,'My own music app')
  assert.match(app.radio.page(),/data-action="radio-builtin"/)
  await app.radio.act('builtin')
  assert.equal(app.prefs.source,0)
  // Both the Connect page and the connected page offer it.
  assert.match(app.radio.page(),/data-action="radio-own"/)
  app.radio.kit=null
  assert.match(app.radio.page(),/data-action="radio-own"/)
  // Apple Music without a sign-in never leaves the car silent.
  app.prefs.source=2
  await app.radio.act('apple')
  assert.equal(app.prefs.source,0)
  assert.match(app.radio.page(),/data-action="radio-connect"/)
  const rows={state:{car:{}},prefs:{source:2},reducedMotion:{matches:false}}
  assert.equal(lockReason(rows,'track'),'In your own app')
  assert.equal(lockReason(rows,'music'),'In your own app')
})

test('the engine shares the phone with the player\'s own music app and lets go of the built-in players',()=>{
  const player=src=>({src,paused:!src,plays:0,getAttribute(){return this.src||null},removeAttribute(){this.src=''},load(){},pause(){this.paused=true},play(){this.plays++;this.paused=false;return Promise.resolve()}})
  const session={type:'auto'}
  const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{value:{audioSession:session},configurable:true})
  try{
    const audio=Object.create(AudioDirector.prototype)
    audio.prefs={source:2,music:.5,muted:false}
    audio.i=0
    audio.decks=[{el:player('a.mp3')},{el:player('')}]
    audio.music=audio.decks[0].el
    audio.share();audio.musicPlay()
    assert.equal(session.type,'ambient')
    assert.equal(audio.music.src,'')
    assert.equal(audio.music.paused,true)
    audio.prefs.source=0
    audio.share();audio.musicPlay()
    assert.equal(session.type,'auto')
    assert.ok(audio.music.src)
    assert.equal(audio.music.plays,1)
  }finally{
    if(saved)Object.defineProperty(globalThis,'navigator',saved);else delete globalThis.navigator
  }
})

test('coming back from the music app on an iPhone gives the game a new sound context, in the order Safari needs',async()=>{
  const log=[]
  const session={get type(){return this.now},set type(v){this.now=v;log.push(v)},now:'ambient'}
  const saved=Object.getOwnPropertyDescriptor(globalThis,'navigator')
  Object.defineProperty(globalThis,'navigator',{value:{audioSession:session,maxTouchPoints:5},configurable:true})
  const context=()=>({state:'running',suspend:async()=>{},resume:async()=>{log.push('resume')},close:async()=>{log.push('close')}})
  try{
    const audio=Object.create(AudioDirector.prototype)
    Object.assign(audio,{prefs:{source:2,music:.5,sfx:.8,muted:false},ac:context(),cues:{clear(){}},decks:[],music:null,motorActive:undefined})
    // Stand in for the part of start() that needs a real browser.
    const start=audio.start
    audio.start=function(){if(!this.ac&&!this.renewing){this.share();log.push('new');this.ac=context();this.cues={clear(){}};return}return start.call(this)}
    audio.sleep(true)
    assert.equal(audio.stale,true)
    audio.sleep(false)
    assert.deepEqual(log,[],'no resume outside a tap')
    audio.start()
    audio.start()
    await new Promise(done=>setTimeout(done,10))
    assert.deepEqual(log,['auto','close','ambient','new'])
    assert.equal(audio.stale,false)
    // With the built-in soundtrack or Apple Music nothing is rebuilt.
    audio.prefs.source=0
    audio.sleep(true);audio.sleep(false)
    assert.equal(log.at(-1),'resume')
    assert.ok(!audio.stale)
  }finally{
    if(saved)Object.defineProperty(globalThis,'navigator',saved);else delete globalThis.navigator
  }
})
