import {defineConfig} from 'vite'
import {execSync} from 'node:child_process'
import {readFileSync} from 'node:fs'

// When this copy of the game was released: the time of its last commit, in seconds. A copy downloaded
// as an archive has no history, so GitHub writes the same time into release.stamp instead.
function released(){
  try{
    const text=readFileSync('release.stamp','utf8').trim()
    if(/^\d+$/.test(text))return Number(text)
  }catch{}
  try{return Number(execSync('git log -1 --format=%ct',{stdio:['ignore','pipe','ignore']}).toString().trim())||0}catch{}
  return 0
}
const stamp=released()

export default defineConfig({
  define:{__RELEASED__:String(stamp)},
  plugins:[{
    name:'avanti-release',
    // The hosted game answers /version.json with its own release time, for older copies to compare with.
    generateBundle(){this.emitFile({type:'asset',fileName:'version.json',source:JSON.stringify({released:stamp})})}
  }]
})
