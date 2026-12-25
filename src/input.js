import {clamp} from './route.js'
import {TouchDeck} from './touch.js'
import {Feedback} from './feedback.js'
import {Keymap,fixedKeys,held,menuCodes} from './keymap.js'
import {Tilt} from './tilt.js'

// Controller buttons are named by the default key of their command, so
// they keep working whatever the player binds on the keyboard.
const commands={
  Escape:'pause',KeyP:'photo',KeyH:'hud',KeyC:'camera',KeyV:'pilot',
  KeyM:'sound',KeyN:'next',KeyF:'full',KeyR:'recover',KeyX:'upshift',KeyZ:'downshift'
}
const padButtons=['Space','Escape','KeyR','KeyC',null,null,null,null,'KeyP','Escape','KeyV',null,'ArrowUp','ArrowDown','ArrowLeft','ArrowRight']
const deadZone=x=>Math.sign(x)*clamp((Math.abs(x)-.098)/.902,0,1)
export class Input {
  constructor(app){
    this.app=app
    this.keymap=app.keymap||new Keymap(true)
    this.keys=new Set()
    this.deck=new TouchDeck(app.prefs)
    this.tilt=new Tilt()
    this.pressed=[]
    this.pad=null
    this.feedback=new Feedback()
    this.readPads=true
    this.controller=false
    this.values={turn:0,throttle:0,brake:0,hand:0,look:0,back:0}
    const unlock=()=>app.audio.start()
    addEventListener('keydown',e=>{
      if(e.metaKey||e.ctrlKey||e.altKey||!app.ready||e.target?.closest?.('input,textarea,select,[contenteditable]'))return
      this.controller=false
      const code=e.code
      // The Controls page is waiting for the key to bind.
      if(app.menu.capture){
        e.preventDefault()
        if(!e.repeat)app.menu.bind(code)
        return
      }
      if(app.menu.page){
        if(!menuCodes.has(code))return
        e.preventDefault()
        if(!e.repeat)unlock()
        if(!e.repeat||code.startsWith('Arrow'))app.menu.key(code)
        return
      }
      const action=code==='Escape'?'pause':fixedKeys[code]||this.keymap.actionFor(code)
      if(!action)return
      e.preventDefault()
      if(!e.repeat)unlock()
      if(held.has(action))this.keys.add(code)
      else if(!e.repeat)app.action(action)
    })
    addEventListener('keyup',e=>this.keys.delete(e.code))
    // Phones count the lifted finger, not the first touch, as the player's
    // permission to play. Sound that is still waiting starts here.
    for(const lift of ['pointerup','click'])addEventListener(lift,()=>{
      if(app.ready&&app.audio.ac&&app.audio.ac.state!=='running')unlock()
    })
    addEventListener('pointerdown',e=>{
      if(!app.ready)return
      this.controller=false
      unlock()
      const target=e.target.closest?.('[data-hold]')
      if(target&&!app.menu.page){
        e.preventDefault()
        this.deck.begin(e,target)
      }
    })
    addEventListener('pointermove',e=>this.deck.move(e),{passive:true})
    for(const ev of ['pointerup','lostpointercapture','pointercancel'])addEventListener(ev,e=>{
      this.deck.end(e.pointerId)
      // A saved tilt choice needs motion access again after each page load,
      // and the browser only grants it from inside a tap.
      if(ev==='pointerup'&&app.ready&&app.prefs.steering===2&&!this.tilt.active)this.armTilt()
    })
    // iOS ignores the viewport's user-scalable=no. Stop pinch and
    // double-tap zoom here so two thumbs on the pedals never scale the page.
    for(const type of ['gesturestart','gesturechange','gestureend'])addEventListener(type,e=>e.preventDefault(),{passive:false})
    addEventListener('touchmove',e=>{if(e.touches?.length>1)e.preventDefault()},{passive:false})
    addEventListener('dblclick',e=>e.preventDefault())
    addEventListener('resize',()=>this.deck.clear())
    addEventListener('gamepaddisconnected',()=>{this.pad=null;this.pressed=[];this.feedback.attach(null)})
    addEventListener('blur',()=>this.clear())
    addEventListener('contextmenu',e=>{if(e.target.closest?.('#touch'))e.preventDefault()})
  }
  // Turn tilt on from a tap. Without motion access or a motion sensor the
  // player would have no steering, so fall back to the slider and say so.
  async armTilt(){
    if(this.arming)return
    this.arming=true
    const {app,tilt}=this
    const ok=await tilt.enable()&&await tilt.confirm(1500)
    this.arming=false
    if(ok||app.prefs.steering!==2)return
    tilt.disable()
    app.prefs.steering=0
    app.applyPrefs()
    app.save()
    app.hud.toast('Tilt steering is unavailable here. Using the slider.',4)
  }
  clear(){
    this.feedback.stop()
    this.keys.clear()
    this.deck.clear()
    this.tilt.value=0
    this.values.turn=this.values.throttle=this.values.brake=this.values.hand=this.values.look=this.values.back=0
  }
  read(){
    const {app,values:v}=this
    v.turn=v.throttle=v.brake=v.hand=v.look=v.back=0
    const apply=type=>{
      if(type==='left')v.turn--
      else if(type==='right')v.turn++
      else if(type==='lookLeft')v.look--
      else if(type==='lookRight')v.look++
      else if(type)v[type]=1
    }
    let pad
    // A denied Gamepad API in an embedded browser must not block keys.
    if(this.readPads)try{pad=navigator.getGamepads?.()}catch{this.readPads=false}
    this.pad=null
    if(pad)for(const p of pad)if(p&&p.connected&&p.mapping==='standard'){
      this.pad=p
      const val=i=>p.buttons[i]?.value||0
      for(let i=0;i<padButtons.length;i++){
        const active=val(i)>.52
        if(active&&!this.pressed[i]){
          this.controller=true
          const code=app.menu.page==='settings'&&i===4?'KeyQ':
            app.menu.page==='settings'&&i===5?'KeyE':
            app.menu.page==='photo'&&i===4?'KeyF':
            app.menu.page==='photo'&&i===5?'KeyG':
            app.prefs.gearbox&&!app.menu.page&&i===4?'KeyZ':
            app.prefs.gearbox&&!app.menu.page&&i===5?'KeyX':padButtons[i]
          if(!app.audio.ac)app.audio.start()
          if(code){
            if(app.menu.page)app.menu.key(code)
            else if(commands[code]&&i!==1)app.action(commands[code])
            // On the road the D-pad is the radio: left and right skip, down pauses.
            else if(i>=13)app.action(i===13?'music':i===14?'prev':'next')
          }
        }
        this.pressed[i]=active
      }
      if(!app.menu.page){
        v.turn=deadZone(p.axes[0]||0)
        v.brake=deadZone(val(6));v.throttle=deadZone(val(7))
        v.hand=val(0)
        v.look=deadZone(p.axes[2]||0)
        v.back=(!app.prefs.gearbox&&val(5)>.49)||(p.axes[3]||0)>.69?1:0
        if(v.throttle||v.brake||v.hand||v.look||v.back||Math.abs(v.turn)>.12)this.controller=true
        if((v.throttle||v.brake)&&!app.audio.ac)app.audio.start()
      }
      break
    }
    this.feedback.attach(app.prefs.vibration&&this.controller&&!app.menu.page?this.pad:null)
    for(const code of this.keys)apply(fixedKeys[code]||this.keymap.actionFor(code))
    this.deck.read(v)
    if(app.prefs.steering!==2)this.tilt.disable()
    else if(this.tilt.active&&!app.menu.page&&!this.controller){
      this.tilt.reach=app.prefs.reach
      v.turn+=this.tilt.value
    }
    v.turn=clamp(v.turn,-1,1)
    v.look=clamp(v.look,-1,1)
    return v
  }
}
