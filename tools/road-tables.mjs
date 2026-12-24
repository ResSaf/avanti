// The server checks a submitted drive against the shape of the road: no car corners harder than its
// tyres allow. For that it needs the road's direction along its length, and nothing else of the game.
// This writes server/roads.js from the three roads. Run after any change to a road:
//   node tools/road-tables.mjs
import {spawnSync} from 'node:child_process'
import {writeFileSync} from 'node:fs'
import {fileURLToPath} from 'node:url'
const here=fileURLToPath(import.meta.url)
const STEP=2
if(process.argv[2]){
  globalThis.AVANTI_WORLD=process.argv[2]
  const {heading,LENGTH,STAGE}=await import('../src/route.js')
  const n=Math.floor(LENGTH/STEP)+1,table=new Float32Array(n)
  for(let i=0;i<n;i++)table[i]=heading(i*STEP)
  process.stdout.write(JSON.stringify({LENGTH,STAGE,turn:Buffer.from(table.buffer).toString('base64')}))
}else{
  const roads={}
  for(const world of ['italia','svezia','riviera']){
    const run=spawnSync(process.execPath,[here,world],{encoding:'utf8',maxBuffer:1<<26})
    if(run.status)throw Error(run.stderr)
    roads[world]=JSON.parse(run.stdout)
  }
  const text=`// Made by tools/road-tables.mjs from src/route.js. Do not edit by hand.
// For each road: its length, the length of a sector, and its direction in radians every ${STEP} m
// (32-bit floats, base64).
export const STEP=${STEP}
export const roads={
${Object.entries(roads).map(([k,r])=>`  ${k}:{LENGTH:${r.LENGTH},STAGE:${r.STAGE},turn:'${r.turn}'}`).join(',\n')}
}
`
  writeFileSync(new URL('../server/roads.js',import.meta.url),text)
  console.log('server/roads.js',Math.round(text.length/1024)+' KB')
}
