import { clamp, mix, type Rgb } from "./look.ts";
import type { EyeName } from "../sprites.ts";

/** One eye: half width, half height, how far the lid is down, how it tilts, and how it bends (+ is a smile's arch). */
export type Eye = readonly [w: number, h: number, lid: number, tilt: number, bend: number];
/** The same expressions the pixel character has, as shapes of light. */
export const EYES: Record<EyeName, Eye> = {
  open: [0.064, 0.09, 0, 0, 0],
  tall: [0.068, 0.112, 0, 0, 0],
  small: [0.05, 0.056, 0, 0, 0],
  arch: [0.08, 0.074, 0, 0, 1],
  cup: [0.08, 0.074, 0, 0, -1],
  half: [0.066, 0.076, 0.48, 0, 0],
  flat: [0.07, 0.066, 0.42, 0, 0],
  bar: [0.068, 0.052, 0, 0, 0],
  ring: [0.082, 0.112, 0, 0, 0],
  cross: [0.07, 0.076, 0.34, 0.55, 0],
  fret: [0.068, 0.08, 0.3, -0.5, 0],
  shut: [0.074, 0.009, 0, 0, 0],
};

export interface Look { eyes: [Eye, Eye]; light: Rgb }
export const easeEye = (a: Eye, b: Eye, k: number): Eye => [mix(a[0], b[0], k), mix(a[1], b[1], k), mix(a[2], b[2], k), mix(a[3], b[3], k), mix(a[4], b[4], k)];

const QUAD = "attribute vec2 a;void main(){gl_Position=vec4(a,0.,1.);}";
/** A small ray-marched model, lit by soft boxes: glass, copper rings, and eyes of light. */
const MODEL = `precision highp float;
uniform vec2 R;uniform float T;uniform vec2 G;uniform vec4 E,F,H;uniform vec2 A;uniform vec3 L;
float rb(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 q=p-a,d=b-a;return length(q-d*clamp(dot(q,d)/dot(d,d),0.,1.))-r;}
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
vec2 un(vec2 a,vec2 b){return a.x<b.x?a:b;}
const float S=.86;
vec2 map(vec3 p){
  vec3 e=vec3(.60,.60,.40)*S;float k0=length(p/e),k1=length(p/(e*e));
  vec2 r=vec2(k0*(k0-1.)/k1,2.);
  r=un(r,vec2(length(vec2(length(p.xy)-.638*S,p.z*.5))-.015,3.));
  vec3 q=p;q.xy=rot(-.36)*q.xy;
  r=un(r,vec2(max(length(q.xz)-.014,abs(abs(q.y)-.655)-.115),5.));
  r=un(r,vec2(length(vec3(q.x,abs(q.y)-.790,q.z))-.030,3.));
  q.xz=rot(.32+.10*sin(T*.45)-G.x*.10)*q.xz;
  vec2 d=abs(vec2(length(q.xy)-.765,q.z))-vec2(.010,.040);
  r=un(r,vec2(length(max(d,0.))+min(max(d.x,d.y),0.)-.006,3.));
  float s=sign(p.x);vec3 m=vec3(abs(p.x),p.yz);float lift=.025*sin(T*1.5+s*1.2);
  vec3 ha=vec3(.80,-.50+lift,.20);
  ha.xy+=s<0.?H.xy:H.zw;
  r=un(r,vec2(length(m-ha)-.050,1.));
  return r;}
vec3 nor(vec3 p){vec2 e=vec2(.0012,-.0012);return normalize(e.xyy*map(p+e.xyy).x+e.yyx*map(p+e.yyx).x+e.yxy*map(p+e.yxy).x+e.xxx*map(p+e.xxx).x);}
vec3 env(vec3 d){
  vec3 c=mix(vec3(.018,.026,.030),vec3(.16,.21,.23),smoothstep(-.5,1.,d.y));
  vec2 k=vec2(dot(d,normalize(vec3(.85,.1,.5))),d.y);
  float key=smoothstep(.34,.26,abs(k.x+.42))*smoothstep(.42,.52,d.y)*smoothstep(.97,.90,d.y);
  c+=vec3(1.,.96,.90)*1.9*key;
  c+=vec3(.62,.80,.92)*1.1*smoothstep(.09,.02,abs(d.x-.90))*smoothstep(-.6,.1,d.y);
  c+=L*.16*smoothstep(.2,-.9,d.y);
  return c;}
float h(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
float arc(vec2 u,float r,float w,float from,float len,float px){float a=mod(atan(u.y,u.x)-from,6.2832);float d=abs(length(u)-r)-w;return smoothstep(px,-px,d)*smoothstep(0.,.03,a)*smoothstep(len,len-.03,a);}
vec3 inside(vec2 u,float px){vec2 q=u-G*.018;float r=length(q),a=atan(q.y,q.x);float c=0.;
  c+=.30*smoothstep(px*1.2,0.,abs(r-.515));
  c+=.42*smoothstep(px,-px,abs(r-.490)-.010)*smoothstep(.80,.92,cos(a*60.+T*.6));
  c+=.62*arc(q,.440,.0055,T*.10,2.1,px)+.40*arc(q,.440,.0055,T*.10+2.6,1.2,px)+.28*arc(q,.440,.0055,T*.10+4.3,1.5,px);
  vec2 e=u-G*.035;c+=.50*arc(e,.385,.0035,-T*.16+.6,1.5,px)+.50*arc(e,.385,.0035,-T*.16+3.74,1.5,px);
  return L*c*.62;}
vec3 eyes(vec2 u,float px){
  vec2 g=G*vec2(.075,.045);vec3 c=vec3(0.);
  for(int i=0;i<2;i++){float s=float(i)*2.-1.;vec2 q=u-g-vec2(s*.168,0.);
    vec4 e=i==0?E:F;float bend=i==0?A.x:A.y;vec2 b=e.xy;float r=min(b.x,b.y)*.92;vec2 z=abs(q)-b+r;
    float d=length(max(z,0.))+min(max(z.x,z.y),0.)-r;
    float lid=q.y-(e.y-2.*e.y*e.z)-e.w*s*q.x;float dd=max(d,lid);
    if(abs(bend)>.02){float k=sign(bend);dd=max(dd,b.x*1.12-length(vec2(q.x,q.y*k+b.y*1.02+(1.-abs(bend))*.12)));}
    float f=smoothstep(px,-px,dd);
    c+=L*(f*(1.12+.25*smoothstep(-.05,.0,dd))+(1.-.75*abs(bend))*(.20*exp(-max(dd,0.)*24.)+.012*exp(-max(dd,0.)*6.)));}
  return c;}
void main(){
  vec2 u=(gl_FragCoord.xy*2.-R)/min(R.x,R.y)*1.03;u.y-=.03;
  float px=1.96/min(R.x,R.y);
  vec3 ro=vec3(0.,.0,4.6),rd=normalize(vec3(u,-4.6));
  mat2 A=rot(-G.x*.20-.16),B=rot(-G.y*.10+.02);
  ro.yz=B*ro.yz;rd.yz=B*rd.yz;ro.xz=A*ro.xz;rd.xz=A*rd.xz;
  ro.y-=.012*sin(T*1.1);
  float t=3.3,near=9.;vec2 r=vec2(1.,0.);bool hit=false;
  for(int i=0;i<84;i++){r=map(ro+rd*t);near=min(near,r.x);if(r.x<.0008){hit=true;break;}t+=r.x*.9;if(t>6.)break;}
  float a=1.;
  if(!hit){a=smoothstep(px*1.1,0.,near);float gd=length((u-vec2(0.,-.80))*vec2(1.,7.));float sh=.45*smoothstep(.62,.0,gd);
    if(a<=0.){gl_FragColor=vec4(0.,0.,0.,sh);return;}t=clamp(t,3.4,5.2);
    t=3.3;float bd=9.,bt=t;for(int i=0;i<50;i++){vec2 q=map(ro+rd*t);if(q.x<bd){bd=q.x;bt=t;r=q;}t+=max(q.x*.9,.004);if(t>6.)break;}t=bt;}
  vec3 p=ro+rd*t,n=nor(p),v=-rd,rf=reflect(rd,n);
  float fr=pow(1.-max(dot(n,v),0.),5.),ao=1.;
  float o1=map(p+n*.05).x/.05,o2=map(p+n*.14).x/.14;ao=clamp(.35*o1+.65*o2,0.,1.);
  vec3 l=normalize(vec3(-.5,.8,.62));float df=max(dot(n,l),0.);
  float sh=1.;float st=.03;for(int i=0;i<18;i++){float d=map(p+l*st).x;sh=min(sh,9.*d/st);st+=clamp(d,.02,.12);if(st>1.3)break;}sh=clamp(sh,0.,1.);
  vec3 c;
  if(r.y<1.5){vec3 b=vec3(.155,.205,.215);c=b*(df*sh*2.3+.42*(.5+.5*n.y)+.12)*ao+env(normalize(rf+n*.35))*(.13+.8*fr)*ao;}
  else if(r.y<2.5){vec2 w=p.xy+rd.xy/abs(rd.z)*.05;c=vec3(.004,.008,.010);
    c+=inside(w/S,px/S);
    if(n.z>.2){float Z=min(1.,S*1.08);c+=eyes((w-vec2(0.,.02))/Z,px/Z);}
    c+=env(rf)*(.045+.75*fr)*1.2;}
  else if(r.y<3.5){vec3 b=vec3(.93,.56,.36);c=b*(env(normalize(rf+n*.10))*1.25+df*sh*.30+.035)*mix(.5,1.,ao);}
  else{c=vec3(.050,.060,.064)*(df*sh*2.4+.5)*ao+env(normalize(rf+n*.3))*(.10+.6*fr)*ao;}
  c=c*1.05;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);c=pow(clamp(c,0.,1.),vec3(1./2.0));
  gl_FragColor=vec4(c*a,a);}`;

/** Draws the character. Everything is worked out on the graphics card, so it costs little at this size. */
export class Glass {
  private gl: WebGLRenderingContext | null;
  private at: Record<string, WebGLUniformLocation | null> = {};
  constructor(private canvas: HTMLCanvasElement) {
    this.gl = canvas.getContext("webgl", { alpha: true, premultipliedAlpha: true, antialias: false, powerPreference: "low-power" });
    this.build();
    // Sleep and driver updates can take the graphics card away for a moment.
    canvas.addEventListener("webglcontextlost", (e) => e.preventDefault());
    canvas.addEventListener("webglcontextrestored", () => this.build());
  }

  private build(): void {
    const gl = this.gl;
    if (!gl) return;
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, QUAD], [gl.FRAGMENT_SHADER, MODEL]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(shader) ?? "The character can't be drawn.");
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const a = gl.getAttribLocation(program, "a");
    gl.enableVertexAttribArray(a);
    gl.vertexAttribPointer(a, 2, gl.FLOAT, false, 0, 0);
    for (const n of ["R", "T", "G", "E", "F", "H", "A", "L"]) this.at[n] = gl.getUniformLocation(program, n);
  }

  /** `gaze` and `hands` are -1 to 1 or so; `blink` is 0 open, 1 shut; `clock` stands still for anyone who prefers less motion. */
  draw(look: Look, gaze: readonly [number, number], hands: readonly [number, number, number, number], blink: number, clock: number): void {
    const { gl, at, canvas } = this;
    const px = Math.round(canvas.clientWidth * Math.min(2, devicePixelRatio || 1));
    if (!gl || !px || gl.isContextLost()) return;
    if (canvas.width !== px) canvas.width = canvas.height = px;
    gl.viewport(0, 0, px, px);
    const [l, r] = look.eyes;
    const open = (e: Eye) => mix(e[1], Math.min(e[1], 0.009), blink);
    gl.uniform2f(at.R!, px, px);
    gl.uniform1f(at.T!, clock);
    gl.uniform2f(at.G!, clamp(gaze[0], -1, 1), -clamp(gaze[1], -1, 1));
    gl.uniform4f(at.E!, l[0], open(l), l[2], l[3]);
    gl.uniform4f(at.F!, r[0], open(r), r[2], r[3]);
    gl.uniform2f(at.A!, l[4] * (1 - blink), r[4] * (1 - blink));
    gl.uniform4f(at.H!, ...hands);
    gl.uniform3f(at.L!, (look.light[0] / 255) ** 3.7, (look.light[1] / 255) ** 3.7, (look.light[2] / 255) ** 3.7);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
}
