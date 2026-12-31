import {lineup,colours} from './motor.js'
import {raceGrid} from './race.js'
import {timeStr} from './route.js'
import {overall} from './stage-race.js'
import {lengthLabel} from './hud.js'

// Keep finished times separate from the live distance to the leader.
// The field freezes the instant you cross. No invented times for cars behind,
// except in a stage race, where the next start needs a gap for each of them.
export function raceTable(s,p){
  const grid=!s.competing
  const rows=grid?[...raceGrid,{name:'You',player:true,carId:s.carId}]:s.race.order
  const first=rows[0]
  const gap=r=>{
    if(grid)return ''
    if(r===first)return r.finishTime==null?'Leader':timeStr(r.finishTime+s.race.base)
    if(r.finishTime!=null)return '+'+(r.finishTime-first.finishTime).toFixed(3)+' s'
    const d=first.d-r.d
    if(d<.05)return 'Level'
    return lengthLabel(d,p.imperial)+(first.finishTime==null?'':' left')
  }
  return '<table class="lapChart places"><thead><tr><th>Pos</th><th>Driver</th><th>Car</th>'+
    (grid?'':'<th>'+(first.finishTime==null?'Gap':'Result')+'</th>')+'</tr></thead><tbody>'+
    rows.map((r,i)=>{
      const tint=r.player?p.paints[s.carId]:r.tint
      return '<tr'+(r.player?' class="playerRow"':'')+'><td>'+(i+1)+'</td><th scope="row">'+r.name+'</th>'+
        '<td><i style="--paint:'+colours[tint][1]+'"></i>'+lineup[r.carId].name+'</td>'+
        (grid?'':'<td>'+gap(r)+'</td>')+'</tr>'
    }).join('')+'</tbody></table>'
}
// The standings between two stages, in starting order.
export function overallTable(heat,s,p){
  const cars=new Map(raceGrid.map(g=>[g.name,g]))
  return '<table class="lapChart places"><thead><tr><th>Pos</th><th>Driver</th><th>Car</th><th>Starts</th></tr></thead><tbody>'+
    overall(heat).map((r,i)=>{
      const g=cars.get(r.name),tint=g?g.tint:p.paints[s.carId]
      return '<tr'+(g?'':' class="playerRow"')+'><td>'+(i+1)+'</td><th scope="row">'+r.name+'</th>'+
        '<td><i style="--paint:'+colours[tint][1]+'"></i>'+lineup[g?g.carId:s.carId].name+'</td>'+
        '<td>'+(i?'+'+r.gap.toFixed(1)+' s':'First')+'</td></tr>'
    }).join('')+'</tbody></table>'
}
export function raceResult(s){
  const r=s.race
  const pos=['Victory','2nd place','3rd place','4th place','5th place','6th place'][r.place-1]
  return '<span class="raceResult">'+pos+'</span> &nbsp; '+timeStr(s.timing)
}
