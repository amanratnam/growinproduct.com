import * as THREE from "three";
import { NOISE } from "./glsl";

/* The fuzzy problem, literally. Shell-textured fur: one dense sphere drawn as
   a stack of shells, each keeping only the hairs long enough to reach it, with
   darkening towards the roots standing in for self-occlusion. Two bead eyes
   sit in the coat and follow the pointer. */
export class Fuzzy {
  group = new THREE.Group();
  coat: THREE.InstancedMesh;
  uniforms: Record<string, THREE.IUniform>;
  private eyes: THREE.Group[] = [];
  private look = new THREE.Vector2();
  private shells: number;

  constructor(shells: number, segments: number, beads: THREE.Material) {
    this.shells = shells;
    const geo = new THREE.SphereGeometry(1, segments, Math.round(segments * 0.66));
    this.uniforms = {
      uTime: { value: 0 },
      uShells: { value: shells },
      uLen: { value: 0.42 },
      uLight: { value: new THREE.Vector3(0.4, 0.8, 0.5) },
      uKey: { value: new THREE.Color(1, 1, 1) },
      uSkyUp: { value: new THREE.Color() },
      uSkyDn: { value: new THREE.Color() },
      uRoot: { value: new THREE.Color("#67721f") },
      uTip: { value: new THREE.Color("#e2e88c") },
      uWind: { value: new THREE.Vector3() },
      uMelt: { value: 0 },
    };
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        uniform float uTime,uShells,uLen,uMelt; uniform vec3 uWind;
        varying float vH; varying vec3 vN,vP,vW; ${NOISE}
        void main(){
          vH=(float(gl_InstanceID)+.5)/uShells;
          vec3 n=normalize(position);
          float lump=fbm3(n*1.7+uTime*.16)-.5;
          float r=1.+lump*.42;
          float len=uLen*(.72+.7*vnoise3(n*3.1+7.));
          vec3 comb=vec3(vnoise3(n*2.2+uTime*.22),vnoise3(n*2.2+9.),vnoise3(n*2.2+19.+uTime*.18))-.5;
          vec3 p=n*(r+len*vH)+(comb*.55+vec3(0.,-.34,0.)+uWind)*len*vH*vH;
          vP=n; vN=normalize(mat3(modelMatrix)*(n-comb*.35)); 
          vec4 w=modelMatrix*vec4(p,1.); vW=w.xyz;
          gl_Position=projectionMatrix*viewMatrix*w;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uLight,uKey,uSkyUp,uSkyDn,uRoot,uTip; uniform float uMelt;
        varying float vH; varying vec3 vN,vP,vW; ${NOISE}
        void main(){
          vec3 a=abs(vP); vec2 uv; float f;
          if(a.x>a.y&&a.x>a.z){uv=vP.yz/a.x;f=sign(vP.x);} else if(a.y>a.z){uv=vP.xz/a.y;f=sign(vP.y)*2.;} else {uv=vP.xy/a.z;f=sign(vP.z)*3.;}
          uv=atan(uv)*1.2732;
          vec2 g=(uv+f*3.)*62.; vec2 id=floor(g); vec2 q=fract(g)-.5;
          float r=h21(id+f*17.); vec2 j=(vec2(h21(id+1.7),h21(id+5.3))-.5)*.5;
          float len=.35+.65*r;
          float thick=.52*(1.-vH/len);
          if(vH>.03&&(vH>len||length(q-j)>thick)) discard;
          vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
          float ao=mix(.26,1.,pow(vH,.7))*(.55+.45*smoothstep(-1.,.35,N.y));
          float w=clamp((dot(N,uLight)+.45)/1.45,0.,1.);
          float rim=pow(1.-max(dot(N,V),0.),2.6);
          vec3 T=normalize(N+vec3(0.,-.3,0.)); float th=dot(T,normalize(uLight+V)); float sp=pow(max(1.-th*th,0.),22.);
          vec3 base=mix(uRoot,uTip,smoothstep(0.,.75,vH+(r-.5)*.3));
          vec3 c=base*(uKey*w*1.15+mix(uSkyDn,uSkyUp,N.y*.5+.5)*.55)*ao;
          c+=base*uKey*rim*vH*.9+uKey*sp*vH*.10;
          gl_FragColor=vec4(c,1.);
        }`,
    });
    this.coat = new THREE.InstancedMesh(geo, mat, shells);
    const I = new THREE.Matrix4();
    for (let i = 0; i < shells; i++) this.coat.setMatrixAt(i, I);
    this.coat.frustumCulled = false;
    this.group.add(this.coat);

    /* a plain proxy casts the shadow; the coat itself is too fine to */
    const proxy = new THREE.Mesh(new THREE.SphereGeometry(1.22, 40, 28), new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }));
    proxy.castShadow = true;
    this.group.add(proxy);

    const white = new THREE.MeshPhysicalMaterial({ color: "#fbfdff", roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.05 });
    for (const side of [-1, 1]) {
      const eye = new THREE.Group();
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.21, 48, 36), white);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.128, 40, 30), beads);
      pupil.position.z = 0.118;
      eye.add(ball, pupil);
      eye.position.set(side * 0.3, 0.2, 1.24);
      this.eyes.push(eye);
      this.group.add(eye);
    }
  }

  /* fewer shells in the mirror, where nobody can count them */
  setDetail(f: number) {
    this.coat.count = Math.max(8, Math.round(this.shells * f));
    this.uniforms.uShells.value = this.coat.count;
  }

  update(time: number, px: number, py: number, dt: number) {
    this.uniforms.uTime.value = time;
    this.look.x += (px - this.look.x) * (1 - Math.exp(-dt * 6));
    this.look.y += (py - this.look.y) * (1 - Math.exp(-dt * 6));
    /* a blink every few seconds, never on a fixed beat */
    const b = time * 0.37 + Math.sin(time * 0.31) * 0.6;
    const blink = 1 - Math.pow(Math.max(0, Math.sin((b % 1) * Math.PI * 2 - 1.2)), 120);
    for (const e of this.eyes) {
      e.rotation.set(-this.look.y * 0.5, this.look.x * 0.75, 0);
      e.scale.set(1, Math.max(0.08, blink), 1);
    }
  }
}
