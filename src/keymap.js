// Rebindable driving keys. Menus keep their fixed keys, the arrow keys
// always drive and Esc always pauses, so a player can never lock
// themselves out of the game or out of this page.
const storageKey='avanti-keys-1'
export const actions=[
  ['throttle','Accelerate','KeyW'],['brake','Brake / Reverse','KeyS'],
  ['left','Steer left','KeyA'],['right','Steer right','KeyD'],
  ['hand','Handbrake','Space'],['downshift','Paddle down','KeyZ'],['upshift','Paddle up','KeyX'],
  ['recover','Recover & repair','KeyR'],['camera','Camera','KeyC'],
  ['lookLeft','Look left','KeyQ'],['lookRight','Look right','KeyE'],['back','Look back','KeyB'],
  ['pilot','Cruise','KeyV'],['photo','Photo mode','KeyP'],['hud','Toggle HUD','KeyH'],
  ['sound','Sound','KeyM'],['next','Next song','KeyN'],['music','Music play / pause','KeyK'],['prev','Previous song','KeyJ'],['full','Fullscreen','KeyF']
]
// Actions that act for as long as the key is down. The rest fire once.
export const held=new Set(['throttle','brake','left','right','hand','lookLeft','lookRight','back'])
export const fixedKeys={ArrowLeft:'left',ArrowRight:'right',ArrowUp:'throttle',ArrowDown:'brake'}
export const fixedLabels={throttle:'↑',brake:'↓',left:'←',right:'→'}
// Codes the menus listen for. These never change with the driving keys.
export const menuCodes=new Set([
  'Escape','Enter','Space','ArrowLeft','ArrowRight','ArrowUp','ArrowDown',
  'KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','KeyB','KeyC','KeyF','KeyG','KeyH','KeyM','KeyN','KeyP','KeyR','KeyV','KeyX','KeyZ',
  'Equal','Minus','NumpadAdd','NumpadSubtract'
])
const names={
  Space:'Space',ShiftLeft:'L Shift',ShiftRight:'R Shift',Comma:',',Period:'.',Slash:'/',Semicolon:';',
  Quote:"'",BracketLeft:'[',BracketRight:']',Backslash:'\\',Backquote:'`',Backspace:'Backspace'
}
export const bindable=code=>typeof code==='string'&&(/^(Key[A-Z]|Digit[0-9]|Numpad[0-9])$/.test(code)||code in names)
export const keyLabel=code=>names[code]??(code.startsWith('Key')?code.slice(3):code.startsWith('Digit')?code.slice(5):'Num '+code.slice(6))
const defaults=()=>Object.fromEntries(actions.map(([id,,code])=>[id,code]))

export class Keymap{
  constructor(offline=false){
    this.offline=offline
    this.codes=defaults()
    if(!offline){
      try{
        const data=JSON.parse(localStorage.getItem(storageKey))
        const next=defaults()
        if(data&&typeof data==='object')for(const id in next)if(bindable(data[id]))next[id]=data[id]
        // A stored map with two actions on one key is discarded whole.
        if(new Set(Object.values(next)).size===actions.length)this.codes=next
      }catch{ /* Default keys still work when storage is disabled. */ }
    }
    this.index()
  }
  index(){
    this.byCode=new Map(Object.entries(this.codes).map(([id,code])=>[code,id]))
  }
  actionFor(code){return this.byCode.get(code)}
  label(id){return keyLabel(this.codes[id])}
  get custom(){return actions.some(([id,,code])=>this.codes[id]!==code)}
  // Returns null for a key that cannot be bound, otherwise the label of
  // the action that gave up this key and took the old one ('' if none).
  assign(id,code){
    if(!(id in this.codes)||!bindable(code))return null
    const other=this.byCode.get(code)
    let swapped=''
    if(other&&other!==id){
      this.codes[other]=this.codes[id]
      swapped=actions.find(([name])=>name===other)[1]
    }
    this.codes[id]=code
    this.index()
    this.save()
    return swapped
  }
  reset(){
    this.codes=defaults()
    this.index()
    this.save()
  }
  save(){
    if(this.offline)return
    try{
      if(this.custom)localStorage.setItem(storageKey,JSON.stringify(this.codes))
      else localStorage.removeItem(storageKey)
    }catch{ /* The keys still apply for this visit. */ }
  }
}
