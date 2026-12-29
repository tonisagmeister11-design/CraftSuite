// Shared shader code. All colours are premultiplied sRGB, uv (0,0) is the top left corner.
export const VS = `#version 300 es
out vec2 uv;
void main(){ vec2 p = vec2((gl_VertexID<<1)&2, gl_VertexID&2); uv = p; gl_Position = vec4(p*2.-1.,0.,1.); }`

export const HEAD = `#version 300 es
precision highp float;
precision highp int;
in vec2 uv; out vec4 o;
uniform sampler2D T; uniform vec2 R; uniform float time; uniform float beat;
#define PI 3.14159265359
#define TAU 6.28318530718
float h1(float n){ return fract(sin(n*127.1+311.7)*43758.5453); }
float h2(vec2 p){ p = fract(p*vec2(123.34,456.21)); p += dot(p,p+45.32); return fract(p.x*p.y); }
vec2 h22(vec2 p){ float n = h2(p); return vec2(n, h2(p+n+7.1)); }
float ns(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(h2(i),h2(i+vec2(1,0)),f.x), mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x), f.y); }
float fbm(vec2 p){ float s=0., a=.5; for(int i=0;i<5;i++){ s+=a*ns(p); p=p*2.03+17.7; a*=.5; } return s; }
mat2 rot(float a){ float s=sin(a), c=cos(a); return mat2(c,-s,s,c); }
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 un(vec4 c){ return c.a>0. ? c.rgb/c.a : vec3(0.); }
vec4 pm(vec3 c, float a){ return vec4(clamp(c,0.,1.)*a, a); }
vec2 mir(vec2 p){ return 1.-abs(1.-mod(p,2.)); }
vec4 S(vec2 p){ vec2 e = step(vec2(0.),p)*step(p,vec2(1.)); return textureLod(T,clamp(p,0.,1.),0.)*e.x*e.y; }
vec4 M(vec2 p){ return textureLod(T, mir(p), 0.); }
vec3 hsv(float h, float s, float v){ vec3 k = abs(fract(h+vec3(0.,2./3.,1./3.))*6.-3.)-1.; return v*mix(vec3(1.),clamp(k,0.,1.),s); }
vec3 rgb2hsv(vec3 c){ vec4 K=vec4(0.,-1./3.,2./3.,-1.); vec4 p=mix(vec4(c.bg,K.wz),vec4(c.gb,K.xy),step(c.b,c.g)); vec4 q=mix(vec4(p.xyw,c.r),vec4(c.r,p.yzx),step(p.x,c.r)); float d=q.x-min(q.w,q.y); return vec3(abs(q.z+(q.w-q.y)/(6.*d+1e-10)),d/(q.x+1e-10),q.x); }
float star5(vec2 p,float r,float rf){ const vec2 k1=vec2(0.809016994375,-0.587785252292),k2=vec2(-0.809016994375,-0.587785252292); p.x=abs(p.x); p-=2.*max(dot(k1,p),0.)*k1; p-=2.*max(dot(k2,p),0.)*k2; p.x=abs(p.x); p.y-=r; vec2 ba=rf*vec2(-k1.y,k1.x)-vec2(0.,1.); float h=clamp(dot(p,ba)/dot(ba,ba),0.,r); return length(p-ba*h)*sign(p.y*ba.x-p.x*ba.y); }
vec2 asp(){ return vec2(R.x/R.y,1.); }
`

export const rgb = (n: number): [number, number, number] => [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255]
export const hexNum = (s: string) => {
  s = s.replace('#', '')
  if (s.length === 3) s = [...s].map(c => c + c).join('')
  return parseInt(s.padEnd(6, '0').slice(0, 6), 16) || 0
}
export const numHex = (n: number) => '#' + Math.round(n).toString(16).padStart(6, '0')
