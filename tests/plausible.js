import {heading} from '../src/route.js'

// A drive a real car could make, for tests that need one the server accepts: it leaves the line from
// rest, slows for each corner and never asks more of the tyres than a road car has. `at(time)`
// gives the metres covered, `total` the seconds it takes.
export function plan(from,to,{lat=9,up=5,down=8,top=62}={}){
  const h=2,n=Math.round((to-from)/h),v=new Float64Array(n+1),t=new Float64Array(n+1)
  for(let i=0;i<=n;i++){
    const d=from+i*h,bend=Math.abs(heading(d+3)-heading(d-3))/6
    v[i]=Math.min(top,Math.sqrt(lat/Math.max(bend,1e-5)))
  }
  v[0]=0
  for(let i=1;i<=n;i++)v[i]=Math.min(v[i],Math.sqrt(v[i-1]**2+2*up*h))
  for(let i=n-1;i>=0;i--)v[i]=Math.min(v[i],Math.sqrt(v[i+1]**2+2*down*h))
  for(let i=0;i<n;i++)t[i+1]=t[i]+2*h/(v[i]+v[i+1])
  return {total:t[n],at(time){
    if(time>=t[n])return to-from
    let a=0,b=n
    while(b-a>1){const m=a+b>>1;if(t[m]<=time)a=m;else b=m}
    return (a+(time-t[a])/(t[b]-t[a]))*h
  }}
}
