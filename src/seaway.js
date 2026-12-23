// Galleria del Mare: the Riviera road dips under the bay in a glass gallery. The lining is drawn here from
// the road's own centre line; the water outside the glass is painted by the shader.
import * as T from 'three'
import {SEAWAY,roadPoint,heading} from './route.js'

const R=6.5, FOOT=.62, RISE=5.7, ARC=22, STEP=4

const vertex=/*glsl*/`
  attribute vec3 outward;
  attribute vec3 lining;
  varying vec3 P,O,L;
  void main(){
    P=position;O=outward;L=lining;
    gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*(position-cameraPosition),1.);
  }
`
const fragment=/*glsl*/`
  uniform float clock,night,span;
  uniform vec3 mist;
  varying vec3 P,O,L;
  float hash(vec2 p){p=fract(p*vec2(.1031,.1030));p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x);}
  float vnoise(vec2 p){
    vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
    return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y);
  }
  // Light through the swell: two drifting ridged fields multiplied into bright threads.
  float caustic(vec2 q){
    float a=abs(vnoise(q+vec2(clock*.11,clock*.07))-.5);
    float b=abs(vnoise(q*1.7-vec2(clock*.09,-clock*.05)+7.3)-.5);
    return pow(max(0.,1.-2.2*(a+b)),5.);
  }
  vec3 water(vec3 V){
    float up=V.y, day=1.-.82*night;
    vec3 c=mix(vec3(.006,.05,.1),vec3(.015,.21,.33),smoothstep(-.55,.2,up));
    c=mix(c,vec3(.1,.56,.62),smoothstep(.2,1.,up));
    // The surface lies some nine metres above the crown at the deepest point.
    vec2 q=(P.xz+V.xz*(9./max(up,.14)))*.11;
    c+=vec3(.5,.72,.6)*caustic(q)*smoothstep(.02,.7,up);
    float az=atan(V.x,V.z);
    float shaft=vnoise(vec2(az*9.+clock*.02,up*1.5));
    c+=vec3(.05,.15,.14)*shaft*shaft*smoothstep(-.25,.5,up);
    // The low sun reaches under the surface from the west.
    c+=vec3(.5,.24,.08)*pow(max(0.,dot(V,normalize(vec3(-.5,.25,-.84)))),6.)*.5;
    c*=day;
    // Sea bed: a broken line of rock low in the view, weed standing on it.
    float bed=-.2+.09*vnoise(vec2(az*7.,3.))+.04*vnoise(vec2(az*23.,9.));
    float weed=bed+.07*pow(vnoise(vec2(az*61.+.25*sin(clock*.6+az*40.),1.)),2.);
    c=mix(c,vec3(.002,.03,.034)*day,.75*smoothstep(0.,.02,weed-up));
    c=mix(c,vec3(.001,.012,.02)*day,.9*smoothstep(0.,.035,bed-up));
    return c;
  }
  // Shoals keep to their own band of the glass and pass in both directions.
  float shoal(float st,float th){
    float row=floor(th*3.7);
    float dir=mod(row,2.)<.5?1.:-1.;
    float speed=.6+1.5*hash(vec2(row,4.));
    vec2 g=vec2(st*.27+dir*clock*speed*.27,th*3.7);
    vec2 cell=floor(g),f=fract(g)-.5;
    float there=step(.7,hash(cell+11.));
    f.y+=(hash(cell+3.)-.5)*.5+.05*sin(clock*2.+cell.x);
    f.x*=dir;
    float body=1.-smoothstep(.8,1.,length(f*vec2(4.6,13.)));
    float tail=(1.-smoothstep(.0,.03,abs(f.y)-(-f.x-.19)*.9))*step(-.31,f.x)*step(f.x,-.18);
    return there*max(body,tail);
  }
  void main(){
    vec3 V=normalize(P-cameraPosition);
    float st=L.x, th=L.y, kind=L.z;
    float ends=min(st,span-st);
    vec3 concrete=vec3(.36,.37,.38)*(.72+.28*vnoise(P.xz*.9+P.y*1.7))*(.8+.2*vnoise(vec2(st*.13,th*9.)));
    // Seen from outside the gallery is a plain concrete shell.
    if(dot(V,O)<0.||kind>1.5){
      vec3 c=concrete*(mist*.9+vec3(.03))*(.6+.4*max(0.,O.y));
      gl_FragColor=vec4(c,1.);
      return;
    }
    float rib=1.-smoothstep(.03,.036,abs(fract(st/12.+.5)-.5));
    float girder=max(1.-smoothstep(.02,.027,abs(th-1.5708)),max(1.-smoothstep(.012,.017,abs(th-.72)),1.-smoothstep(.012,.017,abs(th-2.4216))));
    float collar=1.-smoothstep(13.,16.,ends);
    float solid=kind<.5?1.:max(max(rib,girder),collar);
    // A line of light under the crown girder and a fine one at the foot of the glass.
    float crown=1.-smoothstep(.004,.011,abs(th-1.5708));
    float foot=kind<.5?0.:1.-smoothstep(.0,.03,min(th,3.14159-th));
    float lampWash=.34+.5*sin(th)*sin(th);
    vec3 steel=vec3(.085,.095,.105)*(.7+.9*lampWash);
    vec3 lit=kind<.5?concrete*vec3(.5,.62,.68)*(.55+.45*smoothstep(0.,.6,P.y-roadY())):mix(steel,concrete*.7*lampWash,collar);
    vec3 sea=water(V);
    sea=mix(sea,sea*.16,shoal(st,th)*(1.-.5*night));
    // The glass returns a little of the gallery's own light at a shallow angle.
    float fres=pow(1.-abs(dot(V,O)),3.);
    sea+=vec3(.16,.3,.34)*fres*.5;
    vec3 c=mix(sea,lit,solid);
    c+=vec3(.82,.97,1.)*crown*1.25+vec3(.1,.75,.85)*foot*.55;
    gl_FragColor=vec4(c,1.);
  }
`

export function loadSeaway(u){
  const [a,b]=SEAWAY
  const rings=Math.round((b-a)/STEP)+1
  // One cross section: kerb face, walkway, wall foot, the glass arch, and the same on the other side.
  const profile=[]
  profile.push([-4.52,-.06,0,0,-1,0],[-4.52,.22,0,0,-1,0],[-R,.22,0,0,-1,0],[-R,FOOT,0,-1,0,0])
  for(let i=0;i<=ARC;i++){
    const t=Math.PI*(1-i/ARC)
    profile.push([R*Math.cos(t),FOOT+RISE*Math.sin(t),1,Math.cos(t),Math.sin(t),Math.PI-t])
  }
  profile.push([R,FOOT,0,1,0,0],[R,.22,0,0,-1,0],[4.52,.22,0,0,-1,0],[4.52,-.06,0,0,-1,0])
  const m=profile.length
  const wall=10.8, wide=17
  const count=rings*m+2*(ARC+1)*2
  const position=new Float32Array(count*3),outward=new Float32Array(count*3),lining=new Float32Array(count*3)
  const index=[]
  const p=new T.Vector3()
  let v=0
  const put=(d,l,h,ox,oy,oz,st,th,kind)=>{
    roadPoint(d,l,h,p)
    position.set([p.x,p.y,p.z],v*3);outward.set([ox,oy,oz],v*3);lining.set([st,th,kind],v*3)
    return v++
  }
  for(let r=0;r<rings;r++){
    const d=Math.min(b,a+r*STEP), hd=heading(d), cx=Math.cos(hd), cz=Math.sin(hd)
    for(let j=0;j<m;j++){
      const [l,h,kind,nl,nh,th]=profile[j]
      put(d,l,h,nl*cx,nh,nl*cz,d-a,th,kind)
      if(r&&j){
        const i=r*m+j
        index.push(i-m-1,i-m,i, i-m-1,i,i-1)
      }
    }
  }
  // A headwall closes the cutting around each mouth.
  for(const [d,sign] of [[a,-1],[b,1]]){
    const hd=heading(d), fx=Math.sin(hd)*sign, fz=-Math.cos(hd)*sign
    const first=v
    for(let i=0;i<=ARC;i++){
      const t=Math.PI*(1-i/ARC), l=R*Math.cos(t), h=FOOT+RISE*Math.sin(t)
      const k=Math.min(wide/Math.max(1e-3,Math.abs(l)),(wall-FOOT)/Math.max(1e-3,h-FOOT))
      put(d,l,h,fx,0,fz,0,0,2)
      put(d,l*k,i===0||i===ARC?-3:FOOT+(h-FOOT)*k,fx,0,fz,0,0,2)
      if(i){
        const q=first+i*2
        index.push(q-2,q-1,q+1, q-2,q+1,q)
      }
    }
  }
  const geometry=new T.BufferGeometry()
  geometry.setAttribute('position',new T.BufferAttribute(position,3))
  geometry.setAttribute('outward',new T.BufferAttribute(outward,3))
  geometry.setAttribute('lining',new T.BufferAttribute(lining,3))
  geometry.setIndex(index)
  geometry.computeBoundingSphere()
  const material=new T.ShaderMaterial({
    vertexShader:vertex,
    fragmentShader:fragment.replace('roadY()','roadLevel'),
    uniforms:{...u,span:{value:b-a},roadLevel:{value:0}},
    side:T.DoubleSide
  })
  material.fragmentShader=material.fragmentShader.replace('uniform float clock,night,span;','uniform float clock,night,span,roadLevel;')
  const mesh=new T.Mesh(geometry,material)
  mesh.frustumCulled=false
  const root=new T.Group()
  root.add(mesh)
  const at=new T.Vector3()
  return {root,update(d){
    root.visible=d>a-900&&d<b+900
    if(root.visible)material.uniforms.roadLevel.value=roadPoint(Math.min(b,Math.max(a,d)),0,0,at).y
  }}
}
