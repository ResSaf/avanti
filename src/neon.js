// Baia Luminosa: the last part of the Riviera road runs through a city at night. The old streets by the
// water come from the village kit; this module stands the towers behind them and hangs the neon.
import * as T from 'three'
import {towns,roadPoint,groundPoint,heading,terrainHeight,random} from './route.js'

const vertex=/*glsl*/`
  attribute vec4 facade;
  attribute vec3 extent;
  varying vec3 P,N;
  varying vec4 F;
  varying vec3 E;
  void main(){
    P=position;N=normal;F=facade;E=extent;
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(position-cameraPosition),1.);
  }
`
const fragment=/*glsl*/`
  uniform float clock,night;
  varying vec3 P,N;
  varying vec4 F;
  varying vec3 E;
  float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
  vec3 tube(float k){
    k=fract(k)*5.;
    if(k<1.)return vec3(1.,.08,.55);
    if(k<2.)return vec3(.05,.85,1.);
    if(k<3.)return vec3(1.,.5,.06);
    if(k<4.)return vec3(.55,.22,1.);
    return vec3(.35,1.,.3);
  }
  // Lettering is suggested by lit blocks of uneven width, the way a sign reads from a moving car.
  float glyphs(vec2 q,float seed){
    vec2 cell=floor(q),f=fract(q);
    float on=step(.22,hash(cell+seed*13.));
    float kind=hash(cell*2.3+seed);
    float bar=kind<.33?step(.3,f.x)*step(f.x,.7):kind<.66?max(step(f.y,.3),step(.7,f.y))*step(.15,f.x)*step(f.x,.85):step(abs(f.x-.5),.38)*step(abs(f.y-.5),.38)*(1.-step(abs(f.x-.5),.17)*step(abs(f.y-.5),.17));
    return on*bar*step(.1,f.y)*step(f.y,.9);
  }
  void main(){
    float seed=F.z, kind=F.w;
    vec3 V=P-cameraPosition;
    float dist=length(V);
    vec3 hue=tube(seed*7.31), second=tube(seed*3.17+.4);
    float flick=.9+.1*step(.04,fract(sin(floor(clock*9.)+seed*91.)*43758.5));
    vec3 c;
    if(kind<.5){
      // Tower face: a dark curtain wall, a share of its rooms lit, neon on the crown and corners.
      float w=E.x,h=E.y;
      vec2 g=vec2(F.x/3.1,F.y/3.4);
      vec2 cell=floor(g),f=fract(g);
      float pane=step(.12,f.x)*step(f.x,.88)*step(.22,f.y)*step(f.y,.84);
      float room=hash(cell+seed*71.);
      float lit=step(.56,room)*step(3.4,F.y);
      vec3 lamp=mix(vec3(1.,.7,.36),vec3(.5,.78,1.),step(.78,hash(cell*1.7+seed)));
      c=vec3(.012,.014,.024)+pane*(lit*lamp*(.3+.6*hash(cell+5.))+(1.-lit)*vec3(.012,.018,.036));
      float crown=smoothstep(h-3.4,h-3.1,F.y)*(1.-smoothstep(h-1.5,h-1.2,F.y));
      c=mix(c,hue*1.5,crown*step(.25,E.z));
      float corner=max(1.-smoothstep(.22,.3,F.x),smoothstep(w-.3,w-.22,F.x))*step(6.,F.y);
      c=mix(c,second*1.3,corner*step(.55,E.z));
      // A large sign part of the way up the face.
      float y0=h*(.34+.3*hash(vec2(seed,2.))), sh=min(9.,h*.2);
      vec2 s=vec2((F.x-w*.14)/(w*.72),(F.y-y0)/sh);
      if(E.z>.4&&s.x>0.&&s.x<1.&&s.y>0.&&s.y<1.){
        float edge=min(min(s.x,1.-s.x)*w*.72,min(s.y,1.-s.y)*sh);
        float frame=1.-smoothstep(.22,.3,edge);
        float text=glyphs(vec2(s.x*floor(w*.26),s.y*1.6-.3),seed)*step(.19,s.y)*step(s.y,.81);
        c=vec3(.02,.014,.03)+second*frame*1.35*flick+hue*text*1.5*flick;
      }
    }else if(kind<1.5){
      c=vec3(.01,.011,.018);
    }else if(kind<2.5){
      // A hanging street sign, read edge-on from the road.
      vec2 s=F.xy/E.xy;
      float edge=min(min(s.x,1.-s.x)*E.x,min(s.y,1.-s.y)*E.y);
      float frame=1.-smoothstep(.05,.09,edge);
      float text=glyphs(vec2(s.x,s.y*floor(E.y*1.5)),seed)*step(.12,s.x)*step(s.x,.88);
      c=vec3(.03,.02,.04)+hue*frame*1.5*flick+second*text*1.6;
    }else{
      // Tubes: arches over the street.
      float pulse=.82+.18*sin(clock*1.7+seed*40.+F.x*.25);
      c=hue*1.7*pulse;
    }
    float haze=1.-exp(-dist*.0011);
    c=mix(c,vec3(.03,.026,.055),haze*.8);
    gl_FragColor=vec4(c*mix(.25,1.,night),1.);
  }
`

export function loadNeon(u){
  const position=[],normal=[],facade=[],extent=[],index=[]
  const p=new T.Vector3()
  let v=0
  // One flat panel from four world points; u runs along the first edge, v up the second.
  function panel(a,b,c,d,w,h,seed,kind,flag,n){
    for(const [q,x,y] of [[a,0,0],[b,w,0],[c,w,h],[d,0,h]]){
      position.push(q.x,q.y,q.z);normal.push(n.x,n.y,n.z)
      facade.push(x,y,seed,kind);extent.push(w,h,flag)
    }
    index.push(v,v+1,v+2,v,v+2,v+3);v+=4
  }
  function tower(d,l,w,dp,h,seed,flag){
    const base=groundPoint(d,l)
    const y=Math.max(-6,base.y)-5
    const hd=heading(d)
    const ax=new T.Vector3(Math.sin(hd),0,-Math.cos(hd)), lat=new T.Vector3(Math.cos(hd),0,Math.sin(hd))
    const corner=(i,j,k)=>new T.Vector3(base.x,y+k*(h+5),base.z).addScaledVector(ax,i*w*.5).addScaledVector(lat,j*dp*.5)
    const faces=[[[-1,-1],[1,-1],lat.clone().negate(),w],[[1,-1],[1,1],ax,dp],[[1,1],[-1,1],lat,w],[[-1,1],[-1,-1],ax.clone().negate(),dp]]
    for(const [[i0,j0],[i1,j1],n,width] of faces)
      panel(corner(i0,j0,0),corner(i1,j1,0),corner(i1,j1,1),corner(i0,j0,1),width,h+5,seed+width*.001,0,flag,n)
    panel(corner(-1,-1,1),corner(1,-1,1),corner(1,1,1),corner(-1,1,1),w,dp,seed,1,0,new T.Vector3(0,1,0))
  }
  const rng=random(0x9e0c17)
  const up=new T.Vector3(0,1,0)
  for(const [start,end] of towns){
    // Towers stand behind the old street fronts, taller away from the water.
    for(let d=start-150;d<end+150;d+=34+rng()*16){
      for(const side of [1,-1]){
        const l=side>0?30+rng()*26:-(31+rng()*16)
        if(side<0&&terrainHeight(d,l)<-2.5)continue
        if(rng()<.14)continue
        tower(d,l,13+rng()*13,13+rng()*9,(side>0?42:22)+rng()*rng()*(side>0?80:38),rng(),rng())
      }
      if(rng()<.62)tower(d+rng()*20,96+rng()*90,16+rng()*16,15+rng()*10,60+rng()*95,rng(),rng())
      // A second skyline stands across the bay.
      if(rng()<.8)tower(d+rng()*30,-(250+rng()*150),20+rng()*22,18+rng()*12,45+rng()*rng()*150,rng(),rng())
    }
    // Signs hang from the street fronts on both sides, and an arch of tube crosses the road now and then.
    for(let d=start+12;d<end-12;d+=17+rng()*15){
      const side=rng()<.5?-1:1, l=side*(8.9-rng()*.5), h0=3.1+rng()*2.2, w=.72+rng()*.5, h=1.9+rng()*2.6
      const a=roadPoint(d,l,h0).clone(),b=roadPoint(d,l-side*w,h0).clone()
      const c=b.clone().addScaledVector(up,h),e=a.clone().addScaledVector(up,h)
      const hd=heading(d)
      panel(a,b,c,e,w,h,rng(),2,0,new T.Vector3(Math.sin(hd),0,-Math.cos(hd)))
    }
    for(let d=start+60;d<end-40;d+=150+rng()*70){
      const seed=rng(), t=.2, top=7.7, reach=8.7
      const hd=heading(d), n=new T.Vector3(Math.sin(hd),0,-Math.cos(hd))
      const q=(l,h)=>roadPoint(d,l,h).clone()
      for(const s of [-1,1])panel(q(s*reach-t,.3),q(s*reach+t,.3),q(s*reach+t,top),q(s*reach-t,top),2*t,top,seed,3,0,n)
      panel(q(-reach,top-t),q(reach,top-t),q(reach,top+t),q(-reach,top+t),2*reach,2*t,seed,3,0,n)
      panel(q(-reach+1.1,top-1.3),q(reach-1.1,top-1.3),q(reach-1.1,top-1.3+.24),q(-reach+1.1,top-1.3+.24),2*reach,.24,seed+.37,3,0,n)
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.Float32BufferAttribute(position,3))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normal,3))
  geometry.setAttribute('facade',new T.Float32BufferAttribute(facade,4))
  geometry.setAttribute('extent',new T.Float32BufferAttribute(extent,3))
  geometry.setIndex(index)
  geometry.computeBoundingSphere()
  const material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,uniforms:{...u},side:T.DoubleSide})
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  const root=new T.Group()
  root.add(mesh)
  const first=towns[0][0], last=towns.at(-1)[1]
  return {root,update(d){root.visible=d>first-2600&&d<last+600}}
}
