// How a visit goes, in anonymous steps: did the loading get to the end, was there a first drive, was
// anything finished, and where was a timed run given up. Every step is counted at most once per visit,
// except the restarts and the runs given up. Names only: see tally.js.
export const waits=[[10,'wait10'],[20,'wait20'],[40,'wait40'],[Infinity,'waitmore']]
export const reaches=[[1000,'free1'],[4000,'free4'],[12000,'free12'],[23900,'free24']]
export class Visit{
  constructor(count){this.count=count;this.seen=new Set()}
  once(name){
    if(this.seen.has(name))return ''
    this.seen.add(name)
    return name
  }
  loaded(seconds){this.count(this.once('ready'),waits.find(([most])=>seconds<most)[1])}
  start(s){
    this.count(this.once('first')||'again')
    this.from=s.d
    this.open=s.racing&&!!s.stage
  }
  finish(){this.open=false;this.count(this.once('done'))}
  // Free drive: how far from where it started. Called often, counts each mark once per visit.
  drive(s){
    if(s.racing||s.competing||s.pair||!s.started||s.wrecked)return
    const far=s.d-(this.from??s.d)
    for(const [metres,name] of reaches)if(far>=metres&&!this.seen.has(name))this.count(this.once(name))
  }
  // A stage left before the line, by a restart, another choice in the menu or a closed page.
  leave(s){
    if(!this.open||!s.started||s.finished||!s.stage)return
    this.open=false
    const part=(s.d-s.entry)/(s.goal-s.entry)
    this.count('left'+Math.min(3,Math.max(0,Math.floor(part*4))))
  }
}
