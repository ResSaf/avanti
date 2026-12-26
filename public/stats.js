// The owner's statistics page. Kept in a file of its own so the page can forbid inline scripts.
const trip=[['visit','Besök'],['ready','Laddat klart'],['first','Började köra'],['done','Kom i mål'],['again','Nya starter'],['wait10','Väntade under 10 s'],['wait20','10 till 20 s'],['wait40','20 till 40 s'],['waitmore','Över 40 s'],['left0','Slutade i första fjärdedelen'],['left1','Andra'],['left2','Tredje'],['left3','Sista'],['free1','Fri körning 1 km'],['free4','4 km'],['free12','12 km'],['free24','Hela vägen']]
const cols=[['visit','Besök'],['drive','Fri körning'],['trial','Tidskörning'],['race','Lopp'],['finish','I mål'],['app','Som app'],['touch','Pekskärm'],['radio','Apple Music'],['car2','Strale'],['car6','Corrente'],['car7','Vetta'],['car0','Corsa'],['car1','Falco'],['car8','Strale Rally'],['car9','Venom'],['car10','Asparta Coupe'],['car11','Asparta Roadster']]
const $=id=>document.getElementById(id)
$('ask').onsubmit=async e=>{
  e.preventDefault()
  $('note').textContent='Hämtar…';$('out').hidden=$('trip').hidden=true
  let data={}
  try{
    const r=await fetch('/api/tally',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'view',key:$('key').value})})
    data=await r.json()
  }catch{data={error:'net'}}
  if(!data.rows){
    $('note').textContent={closed:'Fel kod.',off:'Ingen kod är inlagd på servern än.',net:'Servern gick inte att nå.',slow:'För många försök. Vänta en minut.'}[data.error]||'Det gick inte att hämta siffrorna.'
    return
  }
  const days={},sum={}
  for(const {day,event,n} of data.rows){(days[day]??={})[event]=n;sum[event]=(sum[event]||0)+n}
  const cell=n=>'<td'+(n?'':' class="zero"')+'>'+(n||0)+'</td>'
  const fill=(id,cols)=>{
    const row=(label,set,cls='')=>'<tr class="'+cls+'"><td>'+label+'</td>'+cols.map(([k])=>cell(set[k])).join('')+'</tr>'
    $(id).innerHTML='<thead><tr><th>Dag</th>'+cols.map(([,t])=>'<th>'+t+'</th>').join('')+'</tr></thead><tbody>'+
      row('Summa, '+data.days+' dagar',sum,'sum')+Object.keys(days).sort().reverse().map(d=>row(d,days[d])).join('')+'</tbody>'
    $(id).hidden=false
  }
  fill('trip',trip);fill('out',cols)
  // Dagens förbrukning av de två dagsransonerna som skyddar databasen.
  const today=days[new Date().toISOString().slice(0,10)]||{}
  $('guard').textContent='Skydd i dag: '+(today['guard-profiles']||0)+' av 500 nya profiler, '+((today['guard-drive-bytes']||0)/1048576).toFixed(1)+' av 60 MB uppladdade körningar, '+(today['guard-refused']||0)+' nekade körningar.'
  $('note').textContent=Object.keys(days).length?'':'Inga händelser är räknade än.'
}
$('drop').onsubmit=async e=>{
  e.preventDefault()
  const id=/([A-Za-z0-9_-]{12})\s*$/.exec($('run').value.trim())?.[1]
  if(!id){$('dropNote').textContent='Det där är ingen körning: tolv tecken behövs.';return}
  $('dropNote').textContent='Tar bort…'
  let data={}
  try{
    const r=await fetch('/api/board',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'remove',id,key:$('key').value})})
    data=await r.json()
  }catch{data={error:'net'}}
  $('dropNote').textContent=data.removed?'Borttagen: '+data.stage+', '+data.time.toFixed(1)+' s.':
    ({closed:'Fel kod.',off:'Ingen kod är inlagd på servern än.',net:'Servern gick inte att nå.',slow:'För många försök. Vänta en minut.',unknown:'Ingen körning har det id:t.'}[data.error]||'Det gick inte att ta bort körningen.')
  if(data.removed)$('run').value=''
}
