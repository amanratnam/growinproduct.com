/* Shared shader source. The sky function is used three times — by the visible
   dome, by the image-based lighting bake, and by the floor where it meets the
   horizon — so the world always agrees with itself about what colour it is. */

export const NOISE = /* glsl */ `
float h21(vec2 p){ p=fract(p*vec2(123.34,456.21)); p+=dot(p,p+45.32); return fract(p.x*p.y); }
float h31(vec3 p){ p=fract(p*.3183099+.1); p*=17.; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
float vnoise(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);
}
float vnoise3(vec3 p){
  vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float fbm(vec2 p){ float a=.5,s=0.; mat2 r=mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ s+=a*vnoise(p); p=r*p*2.03+17.1; a*=.5; } return s; }
float fbm3(vec3 p){ float a=.5,s=0.; for(int i=0;i<4;i++){ s+=a*vnoise3(p); p=p*2.02+11.7; a*=.5; } return s; }
`;

/* Each world is a palette. uA is where we are, uB where we are going, and
   uFlood is how far B has poured in: out across the floor from uOrigin first,
   then up the sky, with a noise-torn edge. */
export const SKY = /* glsl */ `
struct Pal { vec3 zen; vec3 hor; vec3 gnd; vec3 sun; vec3 cloud; vec3 dir; vec4 k; }; // k: cloud, stars, disc, glow
uniform Pal uA; uniform Pal uB;
uniform float uFlood; uniform float uTime; uniform vec3 uOrigin;

float floodMask(float s, float n){
  float front = uFlood*1.34-.17;
  return 1.-smoothstep(front-.045, front+.045, s+(n-.5)*.24);
}
Pal palMix(float m){
  Pal p;
  p.zen=mix(uA.zen,uB.zen,m); p.hor=mix(uA.hor,uB.hor,m); p.gnd=mix(uA.gnd,uB.gnd,m);
  p.sun=mix(uA.sun,uB.sun,m); p.cloud=mix(uA.cloud,uB.cloud,m);
  p.dir=normalize(mix(uA.dir,uB.dir,m)); p.k=mix(uA.k,uB.k,m);
  return p;
}
float skyS(vec3 d){ return d.y>0. ? .42+.58*clamp(asin(min(d.y,1.))/.62,0.,1.) : .42*(1.+clamp(d.y*1.7,-1.,0.)); }
float skyN(vec3 d){ return vnoise3(d*vec3(3.2,7.,3.2)+vec3(0.,uTime*.12,3.))*.66+vnoise3(d*vec3(9.,16.,9.)+uTime*.1)*.34; }

vec3 skyColor(vec3 d, bool detail){
  Pal p=palMix(floodMask(skyS(d),skyN(d)));
  float h=d.y;
  vec3 c=mix(p.hor,p.zen,pow(clamp(h*1.15,0.,1.),.52));
  c=mix(c,p.gnd,smoothstep(.0,-.16,h));
  float s=max(dot(d,p.dir),0.);
  c+=p.sun*p.k.w*(pow(s,6.)*.22+pow(s,48.)*.55);
  if(detail && h>0.){
    if(p.k.x>.01){
    vec2 q=d.xz/(max(h,0.)+.16);
    float n=fbm(q*1.15+vec2(uTime*.012,0.)+fbm(q*.6)*.8);
    float cl=smoothstep(.47,.86,n)*p.k.x*smoothstep(.015,.16,h);
    float lit=smoothstep(.2,1.,s)*.6+smoothstep(.45,.9,n)*.4;
    c=mix(c,p.cloud*(1.+lit*.35),cl);
    }
    if(p.k.y>.01){
    vec2 g=vec2(atan(d.x,d.z)*70.,asin(clamp(d.y,-1.,1.))*70.); vec2 gi=floor(g); float r=h21(gi);
    vec2 o=fract(g)-.5-(vec2(h21(gi+3.),h21(gi+7.))-.5)*.7;
    c+=vec3(.9,.95,1.)*p.k.y*step(.93,r)*smoothstep(.11,.0,length(o))*(.6+.4*sin(uTime*2.+r*90.))*smoothstep(.02,.25,h)*1.6;
    }
  }
  c+=p.sun*(detail?p.k.z:min(p.k.z,7.))*smoothstep(.9986,.9994,s);
  return c;
}
`;
