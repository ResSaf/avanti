// Small, per-car paint orders. All measurements in the graphics below are
// in metres in the car's undeformed Blender coordinates. No decal textures.
export const liveries=['Plain','Twin stripe','Targa','Tricolore','Gin & Tonic']
export const finishes=['Gloss','Satin','Pearl']
export const rims=['Factory','Silver','Bronze','Graphite']
export const designOptions=[liveries,finishes,rims]
export const raceNumbers=['24','68','82']
raceNumbers[6]='30'
raceNumbers[7]='44'
raceNumbers[8]='82'
raceNumbers[9]='9'
raceNumbers[10]='10'
raceNumbers[11]='11'
// Indexed by the starting slot, never by the live running order. The
// two Falcos and the two Corsas each have different stripe layouts.
const gridDesigns=[
  [0,0,0], // Ordinary road traffic
  [2,0,2], // Serra, vermilion and gold
  [1,2,1], // Riva, pearl with twin graphite stripes
  [3,0,2], // Bellini, green and tricolore
  [1,0,3], // Gallo, yellow and graphite
  [3,2,3], // Costa, blue pearl and tricolore
]
export function gridDesign(grid){
  return Number.isInteger(grid)&&gridDesigns[grid]||gridDesigns[0]
}
export function designFor(saved,fallback){
  saved??=fallback
  return designOptions.map((choices,i)=>{
    const choice=saved?.[i]
    return Number.isInteger(choice)&&choice>=0&&choice<choices.length?choice:0
  })
}
export function normalizedPaint(colours,i,value){
  return Number.isInteger(value)&&value>=0&&value<colours.length?value:i
}
export const liveryShader=/*glsl*/`
uniform vec4 coachFinish;
vec3 forgedRim(float tone){
  return tone<1.5?vec3(.438,.447,.457):tone<2.5?vec3(.517,.309,.137):vec3(.069,.073,.079);
}
float inkBand(float d,float mid,float halfWidth,float aa){
  return 1.-smoothstep(halfWidth-aa,halfWidth+aa,abs(d-mid));
}
#ifndef LITE
float numeralStroke(vec2 p,vec2 a,vec2 b){
  vec2 line=b-a;
  vec2 nearPt=a+clamp(dot(p-a,line)/dot(line,line),0.,1.)*line;
  return length(p-nearPt);
}
// Enamel racing plates, painted numerals with a slight slant.
float raceNumeral(vec2 p,float digit){
  p.x-=p.y*.152;
  if(digit==2.){
    vec2 k=p-vec2(0.,.041);
    float d=length(k);
    float c=abs(d-.038);
    if(k.y<0.&&k.x<0.)c=length(k+vec2(.038,0.));
    if(k.y<-.024)c=length(k-vec2(.029,-.024));
    float ramp=numeralStroke(p,vec2(.029,.017),vec2(-.039,-.069));
    float line=numeralStroke(p,vec2(-.039,-.069),vec2(.043,-.069));
    return min(c,min(ramp,line))-.0145;
  }
  if(digit==4.){
    float stem=numeralStroke(p,vec2(.023,-.076),vec2(.023,.073));
    float rise=numeralStroke(p,vec2(-.049,-.027),vec2(.016,.075));
    float line=numeralStroke(p,vec2(-.049,-.027),vec2(.044,-.027));
    return min(stem,min(rise,line))-.0145;
  }
  float ring=abs(length(p+vec2(0.,.035))-.041);
  if(digit==6.){
    float ramp=numeralStroke(p,vec2(-.034,-.012),vec2(.024,.073));
    return min(ring,ramp)-.014;
  }
  return min(ring,abs(length(p-vec2(0.,.041))-.036))-.014;
}
vec3 roundel(vec3 c,vec2 p,float aa){
  float r=length(p);
  if(r>.213+aa)return c;
  const vec3 ivory=vec3(.967,.933,.815);
  const vec3 ink=vec3(.036,.054,.071);
  float outer=1.-smoothstep(.203-aa,.203+aa,r);
  float rim=inkBand(r,.188,.005,aa);
  float id=coachFinish.w;
  float number=p.x<0.?(id<.5?2.:id<1.5?6.:8.):(id<.5?4.:id<1.5?8.:2.);
  p.x+=p.x<0.?.065:-.065;
  float printMask=1.-smoothstep(-aa,aa,raceNumeral(p,number));
  return mix(c,mix(ivory,ink,max(rim,printMask)),outer);
}
#endif
#ifndef LITE
// Block capitals for a sponsor's name, drawn as strokes in a cell 0.6 wide and 1 tall.
float capital(vec2 p,float ch){
  float d=9.;
  #define STROKE(ax,ay,bx,by) d=min(d,numeralStroke(p,vec2(ax,ay),vec2(bx,by)));
  if(ch<.5){ // G
    STROKE(.6,.8,.45,1.) STROKE(.45,1.,.15,1.) STROKE(.15,1.,0.,.82) STROKE(0.,.82,0.,.18) STROKE(0.,.18,.15,0.)
    STROKE(.15,0.,.45,0.) STROKE(.45,0.,.6,.18) STROKE(.6,.18,.6,.48) STROKE(.6,.48,.33,.48)
  }else if(ch<1.5){ // I
    STROKE(.3,0.,.3,1.)
  }else if(ch<2.5){ // N
    STROKE(0.,0.,0.,1.) STROKE(0.,1.,.6,0.) STROKE(.6,0.,.6,1.)
  }else if(ch<3.5){ // &
    STROKE(.6,0.,.13,.7) STROKE(.13,.7,.13,.87) STROKE(.13,.87,.26,1.) STROKE(.26,1.,.4,.87) STROKE(.4,.87,.4,.73)
    STROKE(.4,.73,0.,.3) STROKE(0.,.3,0.,.14) STROKE(0.,.14,.16,0.) STROKE(.16,0.,.34,0.) STROKE(.34,0.,.6,.38)
  }else if(ch<4.5){ // T
    STROKE(0.,1.,.6,1.) STROKE(.3,1.,.3,0.)
  }else if(ch<5.5){ // O
    STROKE(.15,0.,.45,0.) STROKE(.45,0.,.6,.18) STROKE(.6,.18,.6,.82) STROKE(.6,.82,.45,1.) STROKE(.45,1.,.15,1.)
    STROKE(.15,1.,0.,.82) STROKE(0.,.82,0.,.18) STROKE(0.,.18,.15,0.)
  }else if(ch<6.5){ // C
    STROKE(.6,.8,.45,1.) STROKE(.45,1.,.15,1.) STROKE(.15,1.,0.,.82) STROKE(0.,.82,0.,.18) STROKE(0.,.18,.15,0.)
    STROKE(.15,0.,.45,0.) STROKE(.45,0.,.6,.2)
  }
  #undef STROKE
  return d;
}
// GIN & TONIC, eleven cells from u = 0, on a baseline at v = 0.
float sponsor(vec2 q,float height){
  float pitch=height*.86;
  float cell=floor(q.x/pitch);
  if(cell<0.||cell>10.||q.y<-.4*height||q.y>1.4*height)return 9.;
  float ch=cell<.5?0.:cell<1.5?1.:cell<2.5?2.:cell<3.5?7.:cell<4.5?3.:cell<5.5?7.:cell<6.5?4.:cell<7.5?5.:cell<8.5?2.:cell<9.5?1.:6.;
  if(ch>6.5)return 9.;
  vec2 local=vec2(q.x-cell*pitch,q.y)/height;
  return capital(local-vec2(.1,0.),ch)*height;
}
#endif
vec3 racingPaint(vec3 c,vec3 p){
  float aa=clamp(max(length(dFdx(p)),length(dFdy(p)))*.57,.00044,.073);
  const vec3 red=vec3(.876,.059,.014);
  const vec3 white=vec3(.944,.923,.848);
  const vec3 black=vec3(.023,.032,.048);
  const vec3 brass=vec3(.925,.653,.238);
  const vec3 green=vec3(.013,.427,.207);
  vec3 stripe=dot(c,vec3(.263,.656,.081))>.55?black:white;
  float x=abs(p.x),y=p.y,z=p.z;
  float livery=coachFinish.x;
  float rocker=y-.267-.036*smoothstep(-.7,.98,z);
  if(livery<1.5){
    float mask=max(inkBand(x,.099,.083,aa),inkBand(x,.209,.007,aa));
    mask=max(mask,inkBand(rocker,0.,.022,aa)*smoothstep(.703,.773,x));
    c=mix(c,stripe,mask);
  }else if(livery<2.5){
    float lane=abs(p.x-.234);
    c=mix(c,black,inkBand(lane,0.,.14,aa));
    c=mix(c,brass,max(inkBand(lane,.151,.006,aa),inkBand(p.x,.322,.018,aa)));
    if(x>.63){
      float slope=z-.372-.88*(y-.407);
      float side=smoothstep(.706,.808,x)*(1.-smoothstep(.91,1.08,y));
      float ribbon=max(inkBand(rocker,.021,.065,aa),inkBand(slope,.23,.15,aa)*smoothstep(-.055,.03,rocker));
      c=mix(c,black,ribbon*side);
      float pin=max(inkBand(slope,.021,.022,aa)*smoothstep(.061,.101,rocker),inkBand(rocker,.109,.007,aa));
      c=mix(c,brass,pin*side);
    }
    #ifndef LITE
      if(x>.742&&abs(z+.148)<.263)c=roundel(c,vec2(-sign(p.x)*(z+.148),y-.563),aa);
      if(z<-.98&&p.x<-.13&&y>.491)c=roundel(c,vec2(-p.x-.378,z+1.529)*1.107,aa);
    #endif
  }else if(livery>3.5){
    // Gin & Tonic: white coachwork under three bands, juniper, lime and tonic blue.
    const vec3 juniper=vec3(.018,.262,.165);
    const vec3 lime=vec3(.598,.772,.094);
    const vec3 tonic=vec3(.392,.722,.796);
    c=mix(c,white,.86);
    float w=.05;
    // Over the bonnet, roof and tail the bands run nose to tail, a hand's width off the centre line.
    float s=p.x-.2;
    float mask=inkBand(s,0.,w*1.5,aa)*(1.-smoothstep(.72,.8,x));
    if(x>.74){
      // Along the flank they climb from the front wheel to the rear quarter.
      s=y-.655-.05*smoothstep(-1.2,1.5,z);
      w=.034;
      mask=inkBand(s,0.,w*1.5,aa)*smoothstep(.74,.82,x);
    }
    vec3 bands=mix(juniper,lime,smoothstep(-w*.5-aa,-w*.5+aa,s));
    bands=mix(bands,tonic,smoothstep(w*.5-aa,w*.5+aa,s));
    c=mix(c,bands,mask);
    #ifndef LITE
      if(x>.742&&abs(z+.148)<.263)c=roundel(c,vec2(-sign(p.x)*(z+.148),y-.572),aa);
      // The sponsor's name runs along the foot of the door, under the number.
      if(x>.74&&y>.23&&y<.36&&abs(z+.238)<.4){
        float ink=sponsor(vec2(-sign(p.x)*(z+.148)+.43,y-.262),.072);
        c=mix(c,juniper,(1.-smoothstep(.0082-aa,.0082+aa,ink))*smoothstep(.74,.8,x));
      }
    #endif
  }else{
    // One uninterrupted forty-five millimetre stripe per colour.
    float s=p.x;
    float w=.045;
    float mask=inkBand(s,0.,w*1.5,aa);
    if(x>.77){
      s=rocker-.013;
      w=.023;
      mask=inkBand(s,0.,w*1.5,aa)*smoothstep(.77,.85,x);
    }
    vec3 tricolor=mix(green,white,smoothstep(-w*.5-aa,-w*.5+aa,s));
    tricolor=mix(tricolor,red,smoothstep(w*.5-aa,w*.5+aa,s));
    c=mix(c,tricolor,mask);
  }
  return c;
}
`
