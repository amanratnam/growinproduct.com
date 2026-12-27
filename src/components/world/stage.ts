import * as THREE from "three";
import { NOISE, SKY } from "./glsl";
import { palUniform } from "./palettes";

/* Uniforms every world-aware shader shares by reference. */
export function createShared() {
  return {
    uA: { value: palUniform() },
    uB: { value: palUniform() },
    uFlood: { value: 0 },
    uTime: { value: 0 },
    uOrigin: { value: new THREE.Vector3() },
  };
}
export type Shared = ReturnType<typeof createShared>;

export function createSky(shared: Shared, detail = true) {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: shared,
    vertexShader: /* glsl */ `
      varying vec3 vD;
      void main(){ vD=position; vec4 p=projectionMatrix*viewMatrix*vec4(position*400.+cameraPosition,1.); gl_Position=p.xyww; }`,
    fragmentShader: /* glsl */ `
      varying vec3 vD; ${NOISE} ${SKY}
      void main(){ gl_FragColor=vec4(skyColor(normalize(vD),${detail}),1.); }`,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), mat);
  sky.frustumCulled = false;
  sky.renderOrder = -10;
  return sky;
}

/* ------------------------------------------------------ mirrored floor -- */

/* A physically lit plane with a real planar reflection on top. Fractal noise
   decides where it is wet and where it is dry; wet patches read a sharp mip
   of the mirror, dry ones a blurred mip, and slow ripples bend both. */
export class Floor {
  mesh: THREE.Mesh;
  target: THREE.WebGLRenderTarget;
  uniforms: Record<string, THREE.IUniform>;
  private cam = new THREE.PerspectiveCamera();
  private plane = new THREE.Plane();
  private v = new THREE.Vector3();
  private t = new THREE.Vector3();
  private clip = new THREE.Vector4();
  private q = new THREE.Vector4();

  constructor(shared: Shared, noise: THREE.Texture) {
    this.target = new THREE.WebGLRenderTarget(512, 512, {
      type: THREE.HalfFloatType,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      samples: 0,
    });
    this.uniforms = {
      ...shared,
      tNoise: { value: noise },
      tMirror: { value: this.target.texture },
      uMirror: { value: new THREE.Matrix4() },
      uFloorA: { value: new THREE.Color() },
      uFloorB: { value: new THREE.Color() },
      uRefl: { value: new THREE.Vector4(0.5, 0.5, 0.5, 0.5) }, // strength A,B · roughness A,B
      uCloudFloor: { value: new THREE.Vector2() },
      uRoom: { value: new THREE.Vector4(0, 0, 0, 0) }, // same, for a floor that stops at the walls and is made of oak
      uHole: { value: new THREE.Vector4(0, 0, 0, 0) }, // centre xz, half size: open water where the crate surfaces
    };
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.92, metalness: 0, envMapIntensity: 0.55, fog: false });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace("#include <common>", "#include <common>\nuniform mat4 uMirror; varying vec4 vMir; varying vec3 vWp;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvec4 wpF=modelMatrix*vec4(position,1.); vWp=wpF.xyz; vMir=uMirror*wpF;");
      s.fragmentShader = s.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D tMirror; uniform sampler2D tNoise; uniform vec3 uFloorA; uniform vec3 uFloorB; uniform vec4 uRefl; uniform vec2 uCloudFloor; uniform vec4 uHole; uniform vec4 uRoom;
          varying vec4 vMir; varying vec3 vWp; ${NOISE} ${SKY}
          float gFlood; vec2 gPlank;
          /* the same fractal noise, computed once into a tile; two turned
             copies hide the repeat */
          float tn(vec2 p){ return mix(texture2D(tNoise,p*.125).r,texture2D(tNoise,mat2(.8,.6,-.6,.8)*p*.0931+.37).r,.45); }`
        )
        .replace(
          "#include <color_fragment>",
          `if(all(lessThan(abs(vWp.xz-uHole.xy),uHole.zw))) discard;
          bool room=uRoom.z>0.; if(room&&any(greaterThan(abs(vWp.xz-uRoom.xy),uRoom.zw))) discard;
          vec2 fp=vWp.xz-uOrigin.xz; float fr=length(fp);
          float fn=vnoise(normalize(fp+1e-4)*2.4+fr*.12+uTime*.1)*.6+tn(vWp.xz*.55)*.4;
          gFlood=floodMask(.42*fr/(fr+7.),fn);
          vec3 fcol=mix(uFloorA,uFloorB,gFlood);
          float gd=length(vWp-cameraPosition); float grit=mix(.5,tn(vWp.xz*.9),exp(-gd*.03))*.5+mix(.5,tn(vWp.xz*7.),exp(-gd*.12))*.5;
          diffuseColor.rgb=fcol*(.88+.24*grit);
          gPlank=vec2(0.);
          if(room){ /* wide oak boards: every one its own tone and grain */
            vec2 b=vWp.xz/vec2(4.6,.42); float row=floor(b.y); b.x+=h21(vec2(row,3.))*7.; vec2 id=vec2(floor(b.x),row), f=fract(b); float tone=h21(id+.5);
            float g=tn(vec2(vWp.x*.9+tone*40.,vWp.z*13.+tone*9.)); float ring=.5+.5*sin((vWp.z*5.+tn(vec2(vWp.x*.5+tone*20.,vWp.z*2.4))*5.+tone*30.)*6.);
            float fine=vnoise(vec2(vWp.x*7.,vWp.z*150.)); vec2 aa=fwidth(vWp.xz)/vec2(4.6,.42);
            float gap=max(smoothstep(.012+aa.y,.004,min(f.y,1.-f.y)),smoothstep(.0014+aa.x,.0004,min(f.x,1.-f.x)));
            diffuseColor.rgb=fcol*(.72+.42*tone)*(.74+.34*g+.16*ring+.12*fine); diffuseColor.rgb*=1.-gap*.72; gPlank=vec2(gap,g*.6+fine*.4); }`
        )
        .replace(
          "#include <opaque_fragment>",
          `{
            float dist=length(vWp-cameraPosition);
            vec3 V=normalize(cameraPosition-vWp);
            float wet=smoothstep(.36,.66,tn(vWp.xz*.33+4.));
            float str=mix(uRefl.x,uRefl.y,gFlood), rgh=mix(uRefl.z,uRefl.w,gFlood);
            float cf=mix(uCloudFloor.x,uCloudFloor.y,gFlood);
            vec2 rp=vWp.xz*1.7+uTime*vec2(.09,.05);
            float r0=vnoise(rp); vec2 rip=vec2(r0-vnoise(rp+vec2(.35,0.)),r0-vnoise(rp+vec2(0.,.35)));
            rip+=.35*vec2(tn(vWp.xz*9.)-.5,tn(vWp.xz*9.+31.)-.5)*(1.-wet);
            vec2 muv=vMir.xy/vMir.w+rip*(.035+.05*(1.-wet))/(1.+dist*.05);
            float lod=mix(rgh*5.2,rgh*1.6,wet)+dist*.012;
            vec3 mir=textureLod(tMirror,muv,lod).rgb*.5
                    +textureLod(tMirror,muv+vec2(.0,.006)*lod,lod+.8).rgb*.3
                    +textureLod(tMirror,muv-vec2(.004,.0)*lod,lod+1.2).rgb*.2;
            float fres=.12+.88*pow(1.-max(V.y,0.),3.4);
            float amt=str*fres*mix(.62,1.,wet);
            if(uRoom.z>0.){ /* lacquered boards: an even sheen, broken only by grain and joints */
              vec2 ruv=vMir.xy/vMir.w+vec2((gPlank.y-.5)*.006,(gPlank.y-.5)*.012); float rl=1.1+gPlank.y*1.6+dist*.03; mir=textureLod(tMirror,ruv,rl).rgb*.6+textureLod(tMirror,ruv+vec2(0.,.012),rl+1.3).rgb*.4; amt=str*(.1+.9*pow(1.-max(V.y,0.),4.))*(1.-gPlank.x*.8); }
            outgoingLight=mix(outgoingLight,mir,clamp(amt,0.,.94)*(1.-cf));
            if(cf>.01){ float c=fbm(vWp.xz*.05+uTime*.01); outgoingLight=mix(outgoingLight,mix(fcol*.82,vec3(1.03,1.,.97),smoothstep(.3,.75,c)),cf); }
            if(uRoom.z<=0.&&dist>14.) outgoingLight=mix(outgoingLight,skyColor(-V,false),smoothstep(14.,95.,dist));
          }
          #include <opaque_fragment>`
        );
    };
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(320, 320), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
  }

  setSize(w: number, h: number) {
    this.target.setSize(Math.max(64, Math.round(w)), Math.max(64, Math.round(h)));
  }

  /* Render the world from below the floor, clipped at the water line. */
  render(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.mesh.position.x = camera.position.x;
    this.mesh.position.z = camera.position.z;
    this.mesh.updateMatrixWorld();

    const c = this.cam;
    const p = this.v.setFromMatrixPosition(camera.matrixWorld);
    c.position.set(p.x, -p.y, p.z);
    this.t.set(0, 0, -1).applyQuaternion(camera.quaternion);
    c.up.set(0, 1, 0).applyQuaternion(camera.quaternion);
    c.up.y *= -1;
    c.up.negate();
    c.lookAt(p.x + this.t.x, -p.y - this.t.y, p.z + this.t.z);
    c.near = camera.near;
    c.far = camera.far;
    c.updateMatrixWorld();
    c.projectionMatrix.copy(camera.projectionMatrix);
    /* the mirrored image is flipped top to bottom, so a vertical lens shift is too */
    c.projectionMatrix.elements[9] *= -1;

    const m = this.uniforms.uMirror.value as THREE.Matrix4;
    m.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1);
    m.multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);

    /* oblique near plane (Lengyel) so nothing under the floor leaks in */
    this.plane.set(new THREE.Vector3(0, 1, 0), 0.0).applyMatrix4(c.matrixWorldInverse);
    this.clip.set(this.plane.normal.x, this.plane.normal.y, this.plane.normal.z, this.plane.constant);
    const e = c.projectionMatrix.elements;
    this.q.set(
      (Math.sign(this.clip.x) + e[8]) / e[0],
      (Math.sign(this.clip.y) + e[9]) / e[5],
      -1,
      (1 + e[10]) / e[14]
    );
    this.clip.multiplyScalar(2 / this.clip.dot(this.q));
    e[2] = this.clip.x; e[6] = this.clip.y; e[10] = this.clip.z + 1; e[14] = this.clip.w;

    this.mesh.visible = false;
    const auto = renderer.shadowMap.autoUpdate;
    renderer.shadowMap.autoUpdate = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(scene, c);
    renderer.setRenderTarget(null);
    renderer.shadowMap.autoUpdate = auto;
    this.mesh.visible = true;
  }
}
