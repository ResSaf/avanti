import {defineConfig} from 'vite'
import {execSync} from 'node:child_process'
import {readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {gzipSync} from 'node:zlib'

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
// The number players see. Raise it in package.json with every release.
const {version}=JSON.parse(readFileSync('package.json','utf8'))

export default defineConfig({
  define:{__RELEASED__:String(stamp),__VERSION__:JSON.stringify(version)},
  plugins:[{
    name:'avanti-release',
    // The hosted game answers /version.json with its own version and release time, for older copies to compare with.
    generateBundle(){this.emitFile({type:'asset',fileName:'version.json',source:JSON.stringify({released:stamp,version})})}
  },{
    name:'avanti-geometry',apply:'build',
    // A gzip copy beside each geometry file. src/asset.js asks for it first.
    writeBundle({dir}){
      let raw=0,sent=0
      for(const folder of ['models','surface'])for(const name of readdirSync(dir+'/'+folder)){
        if(!/\.(bin|car)$/.test(name))continue
        const data=readFileSync(dir+'/'+folder+'/'+name),small=gzipSync(data,{level:9})
        raw+=data.length;sent+=small.length
        writeFileSync(dir+'/'+folder+'/'+name+'.gz',small)
      }
      console.log('Geometry: '+(raw/1e6).toFixed(1)+' MB, sent as '+(sent/1e6).toFixed(1)+' MB')
    }
  }]
})
