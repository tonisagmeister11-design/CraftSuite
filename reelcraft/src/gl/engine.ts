import { clamp, lerp } from '../core/ease'
import { DEF_P, GRADE_KEYS, end, projectBeats, srcTime, trackClips, val, isTimed, type Clip, type Project } from '../core/model'
import { FXMAP, type FxDef } from './fx'
import { GENMAP } from './gens'
import { HEAD, VS, rgb, hexNum } from './glsl'
import { GRADE_SRC, LOOKMAP } from './looks'
import { TRANSMAP, TRANS_HEAD } from './transitions'
import { LAYERMAP, LOOPMAP, modZero, type Mod } from './anims'
import { rasterShape, rasterText, type Raster } from './raster'

/** One decoded picture ready for upload. `key` changes whenever the picture does. */
export interface Frame { key: string; w: number; h: number; rot: number; src: () => TexImageSource; alt?: () => TexImageSource; done?: () => void }
export interface Provider {
  frame(c: Clip, srcT: number): Frame | null
  spectrum(p: Project, t: number): Float32Array | null
}
interface Tex { t: WebGLTexture; w: number; h: number }
interface Buf extends Tex { f: WebGLFramebuffer; busy: boolean; used: number }
interface Prog { p: WebGLProgram; u: Map<string, WebGLUniformLocation | null> }

export const BLENDS: [string, string][] = [
  ['normal', 'Normal'], ['screen', 'Aufhellen (Screen)'], ['add', 'Addieren'], ['multiply', 'Multiplizieren'], ['overlay', 'Überlagern'],
  ['soft', 'Weiches Licht'], ['hard', 'Hartes Licht'], ['lighten', 'Hellere Farbe'], ['darken', 'Dunklere Farbe'], ['diff', 'Differenz'],
  ['excl', 'Ausschluss'], ['dodge', 'Abwedeln'], ['burn', 'Nachbelichten'], ['color', 'Farbe'], ['lumi', 'Luminanz'],
]
export const MASKS: [string, string][] = [['rect', 'Rechteck'], ['ellipse', 'Ellipse'], ['linear', 'Linear'], ['band', 'Streifen'], ['heart', 'Herz'], ['star', 'Stern']]

const LAYER_SRC = `uniform mat3 m0,m1; uniform vec2 ls; uniform vec4 crop; uniform float rnd_,op,mb; uniform mat2 ur; uniform vec2 fl;
uniform int mk; uniform vec4 mr; uniform float ms,mi;
float hd(vec2 v){ v.x=abs(v.x); if(v.y+v.x>1.) return length(v-vec2(.25,.75))-.35355; return sqrt(min(dot(v-vec2(0.,1.),v-vec2(0.,1.)),dot(v-.5*max(v.x+v.y,0.),v-.5*max(v.x+v.y,0.))))*sign(v.x-v.y); }
float mask(vec2 q){
  if(mk==0) return 1.;
  vec2 a=vec2(ls.x/ls.y,1.); vec2 d=(q-mr.xy)*a, r=max(mr.zw*.5*a,vec2(1e-3)); float s=max(ms*.5,.002); float k;
  if(mk==1){ vec2 e=abs(d)-r; k=max(e.x,e.y)<0.?max(e.x,e.y):length(max(e,0.)); }
  else if(mk==2) k=(length(d/r)-1.)*min(r.x,r.y);
  else if(mk==3) k=d.y;
  else if(mk==4) k=abs(d.y)-r.y;
  else if(mk==5) k=hd(vec2(d.x,-d.y)/r*.62+vec2(0.,.5))*min(r.x,r.y);
  else { vec2 v=d/r; k=star5(vec2(v.x,-v.y+.05),1.05,.45)*min(r.x,r.y); }
  float v=1.-smoothstep(-s,s,k); return mi>.5?1.-v:v;
}
vec4 one(mat3 m, vec2 px, float w){
  vec3 h=m*vec3(px,1.); if(h.z<=0.) return vec4(0.);
  vec2 l=h.xy/h.z; vec2 q=l/ls+.5;
  vec2 lo=(crop.xy-.5)*ls, hi=(.5-crop.zw)*ls; vec2 c=(lo+hi)*.5, r=max((hi-lo)*.5,vec2(0.));
  float rr=rnd_*min(r.x,r.y); vec2 d=abs(l-c)-r+rr; float sd=length(max(d,0.))+min(max(d.x,d.y),0.)-rr;
  float a=clamp(.5-sd/max(w,1e-4),0.,1.); if(a<=0.) return vec4(0.);
  vec2 t=ur*((q-.5)*fl)+.5;
  return texture(T,clamp(t,0.,1.))*a*mask(q);
}
void main(){
  vec2 px=uv*R; vec3 h=m0*vec3(px,1.), hx=m0*vec3(px+vec2(1.,0.),1.); float w=length(hx.xy/hx.z-h.xy/h.z);
  if(mb<.5){ o=one(m0,px,w)*op; return; }
  vec4 s=vec4(0.); float j=h2(gl_FragCoord.xy); for(int i=0;i<14;i++){ float k=(float(i)+j)/14.; s+=one(m0*(1.-k)+m1*k,px,w); } o=s/14.*op;
}`
const BLEND_SRC = `uniform sampler2D L; uniform int bm;
vec3 st(vec3 c,float l){ float d=l-lum(c); c+=d; float n=min(c.r,min(c.g,c.b)),x=max(c.r,max(c.g,c.b)),q=lum(c); if(n<0.) c=q+(c-q)*q/(q-n); if(x>1.) c=q+(c-q)*(1.-q)/(x-q); return c; }
void main(){ vec4 d=texture(T,uv), s=texture(L,uv); vec3 b=un(d), f=un(s), r=f;
  if(bm==1) r=1.-(1.-b)*(1.-f); else if(bm==2) r=min(b+f,1.); else if(bm==3) r=b*f;
  else if(bm==4) r=mix(2.*b*f,1.-2.*(1.-b)*(1.-f),step(.5,b));
  else if(bm==5) r=mix(b-(1.-2.*f)*b*(1.-b),b+(2.*f-1.)*(sqrt(max(b,0.))-b),step(.5,f));
  else if(bm==6) r=mix(2.*b*f,1.-2.*(1.-b)*(1.-f),step(.5,f));
  else if(bm==7) r=max(b,f); else if(bm==8) r=min(b,f); else if(bm==9) r=abs(b-f); else if(bm==10) r=b+f-2.*b*f;
  else if(bm==11) r=min(b/max(1.-f,1e-3),1.); else if(bm==12) r=1.-min((1.-b)/max(f,1e-3),1.);
  else if(bm==13) r=st(f,lum(b)); else if(bm==14) r=st(b,lum(f));
  vec3 c=mix(f,r,d.a); o=vec4(c*s.a+d.rgb*(1.-s.a), s.a+d.a*(1.-s.a)); }`

type M3 = number[]
/** Homography frame px -> layer px (inverse of scale, 3D rotation, perspective, translate). Column-major. */
function layerMatrix(cx: number, cy: number, sx: number, sy: number, rx: number, ry: number, rz: number, f: number): M3 {
  const D = Math.PI / 180
  const a = Math.cos(rx * D), b = Math.sin(rx * D), c = Math.cos(ry * D), d = Math.sin(ry * D), e = Math.cos(rz * D), g = Math.sin(rz * D)
  // R = Rz * Ry * Rx, only the first two columns matter for a plane.
  const r00 = e * c, r10 = g * c, r20 = -d
  const r01 = e * d * b - g * a, r11 = g * d * b + e * a, r21 = c * b
  const m = [
    (f * r00 + cx * r20) * sx, (f * r01 + cx * r21) * sy, cx * f,
    (f * r10 + cy * r20) * sx, (f * r11 + cy * r21) * sy, cy * f,
    r20 * sx, r21 * sy, f,
  ]
  const [A, B, C, E, F, G, H, I, J] = m
  const det = A * (F * J - G * I) - B * (E * J - G * H) + C * (E * I - F * H)
  const q = Math.abs(det) < 1e-12 ? 0 : 1 / det
  const inv = [
    (F * J - G * I) * q, (C * I - B * J) * q, (B * G - C * F) * q,
    (G * H - E * J) * q, (A * J - C * H) * q, (C * E - A * G) * q,
    (E * I - F * H) * q, (B * H - A * I) * q, (A * F - B * E) * q,
  ]
  // Keep the sign so that points in front of the camera have positive z.
  const zc = inv[6] * cx + inv[7] * cy + inv[8]
  const s = zc < 0 ? -1 : 1
  return [inv[0] * s, inv[3] * s, inv[6] * s, inv[1] * s, inv[4] * s, inv[7] * s, inv[2] * s, inv[5] * s, inv[8] * s]
}

export interface Placed { cx: number; cy: number; w: number; h: number; rot: number }

export class Engine {
  gl: WebGL2RenderingContext
  w = 2
  h = 2
  lost = false
  private progs = new Map<string, Prog>()
  private pool: Buf[] = []
  private slots = new Map<string, { tex: Tex; key: string; seen: number; rot: number; mip?: boolean }>()
  private rasters = new Map<string, Raster>()
  private spec: WebGLTexture
  private tick = 0
  private beats: number[] = []
  private beatsKey: unknown = null
  private vao: WebGLVertexArrayObject
  private maxTex: number

  constructor(public canvas: HTMLCanvasElement | OffscreenCanvas, private provider: Provider) {
    const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' }) as WebGL2RenderingContext | null
    if (!gl) throw new Error('WebGL2 wird von diesem Browser nicht unterstützt.')
    this.gl = gl
    canvas.addEventListener('webglcontextlost', (e: Event) => { e.preventDefault(); this.lost = true })
    canvas.addEventListener('webglcontextrestored', () => {
      this.lost = false
      this.progs.clear()
      this.pool = []
      this.slots.clear()
      this.init()
    })
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE)
    this.vao = null!
    this.spec = null!
    this.init()
  }
  private init() {
    const gl = this.gl
    this.vao = gl.createVertexArray()!
    gl.bindVertexArray(this.vao)
    gl.disable(gl.DEPTH_TEST)
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1)
    this.spec = gl.createTexture()!
    gl.bindTexture(gl.TEXTURE_2D, this.spec)
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, 32, 1, 0, gl.RED, gl.UNSIGNED_BYTE, new Uint8Array(32))
    this.params(gl.LINEAR, gl.LINEAR)
  }
  dispose() {
    this.gl.getExtension('WEBGL_lose_context')?.loseContext()
    this.progs.clear()
    this.pool = []
    this.slots.clear()
    this.rasters.clear()
  }
  private params(min: number, mag: number) {
    const gl = this.gl
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, min)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, mag)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE)
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE)
  }

  // ---------- programs ----------
  private prog(key: string, src: () => string): Prog {
    let p = this.progs.get(key)
    if (p) return p
    const gl = this.gl
    const mk = (type: number, s: string) => {
      const sh = gl.createShader(type)!
      gl.shaderSource(sh, s)
      gl.compileShader(sh)
      return sh
    }
    const vs = mk(gl.VERTEX_SHADER, VS), fs = mk(gl.FRAGMENT_SHADER, HEAD + src())
    const pr = gl.createProgram()!
    gl.attachShader(pr, vs)
    gl.attachShader(pr, fs)
    gl.linkProgram(pr)
    if (!gl.getProgramParameter(pr, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(`Shader ${key}: ${gl.getShaderInfoLog(fs) || gl.getProgramInfoLog(pr)}`)
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    p = { p: pr, u: new Map() }
    this.progs.set(key, p)
    return p
  }
  private loc(p: Prog, n: string) {
    let l = p.u.get(n)
    if (l === undefined) {
      l = this.gl.getUniformLocation(p.p, n)
      p.u.set(n, l)
    }
    return l
  }
  /** Draw a full-frame pass into `dst` (null = screen). */
  private pass(p: Prog, dst: Buf | null, tex: Record<string, WebGLTexture>, uni: Record<string, number | number[]>, t: number, beat: number, w = dst?.w ?? this.w, h = dst?.h ?? this.h) {
    const gl = this.gl
    gl.useProgram(p.p)
    gl.bindFramebuffer(gl.FRAMEBUFFER, dst?.f ?? null)
    gl.viewport(0, 0, w, h)
    let i = 0
    for (const n in tex) {
      const l = this.loc(p, n)
      if (l) {
        gl.activeTexture(gl.TEXTURE0 + i)
        gl.bindTexture(gl.TEXTURE_2D, tex[n])
        gl.uniform1i(l, i)
      }
      i++
    }
    gl.uniform2f(this.loc(p, 'R'), w, h)
    gl.uniform1f(this.loc(p, 'time'), t)
    gl.uniform1f(this.loc(p, 'beat'), beat)
    for (const n in uni) {
      const l = this.loc(p, n)
      if (!l) continue
      const v = uni[n]
      if (typeof v === 'number') gl.uniform1f(l, v)
      else if (v.length === 2) gl.uniform2fv(l, v)
      else if (v.length === 3) gl.uniform3fv(l, v)
      else if (v.length === 4) gl.uniform4fv(l, v)
      else gl.uniformMatrix3fv(l, false, v)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }
  private buf(w = this.w, h = this.h): Buf {
    w = Math.max(1, Math.round(w))
    h = Math.max(1, Math.round(h))
    let b = this.pool.find(q => !q.busy && q.w === w && q.h === h)
    if (!b) {
      const gl = this.gl
      const t = gl.createTexture()!
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, t)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null)
      this.params(gl.LINEAR, gl.LINEAR)
      const f = gl.createFramebuffer()!
      gl.bindFramebuffer(gl.FRAMEBUFFER, f)
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0)
      b = { t, f, w, h, busy: false, used: 0 }
      this.pool.push(b)
    }
    b.busy = true
    b.used = this.tick
    return b
  }
  private rel(b: Buf) { b.busy = false }
  private clear(b: Buf | null, c: number[]) {
    const gl = this.gl
    gl.bindFramebuffer(gl.FRAMEBUFFER, b?.f ?? null)
    gl.viewport(0, 0, b?.w ?? this.w, b?.h ?? this.h)
    gl.clearColor(c[0], c[1], c[2], c[3])
    gl.clear(gl.COLOR_BUFFER_BIT)
  }
  resize(w: number, h: number) {
    w = Math.max(2, Math.round(w / 2) * 2)
    h = Math.max(2, Math.round(h / 2) * 2)
    if (this.w === w && this.h === h && this.canvas.width === w && this.canvas.height === h) return
    this.w = w
    this.h = h
    this.canvas.width = w
    this.canvas.height = h
    for (const b of this.pool) {
      this.gl.deleteTexture(b.t)
      this.gl.deleteFramebuffer(b.f)
    }
    this.pool = []
  }

  // ---------- blur ----------
  private blur(src: WebGLTexture, rad: number, thr: number, t: number): Buf {
    const copy = this.prog('down', () => `uniform float thr; void main(){ vec4 c=texture(T,uv); if(thr>=0.){ float l=max(c.r,max(c.g,c.b)); c*=smoothstep(thr,thr+.35,l); } o=c; }`)
    const gauss = this.prog('gauss', () => `uniform vec2 d; void main(){ vec4 s=texture(T,uv)*.1964825501511404; s+=(texture(T,uv+d*1.411764705882353)+texture(T,uv-d*1.411764705882353))*.2969069646728344; s+=(texture(T,uv+d*3.2941176470588234)+texture(T,uv-d*3.2941176470588234))*.09447039785044732; s+=(texture(T,uv+d*5.176470588235294)+texture(T,uv-d*5.176470588235294))*.010381362401148057; o=s; }`)
    const px = Math.max(0, rad) * this.h * 0.1
    let w = this.w, h = this.h, cur = src, last: Buf | null = null, scale = 1, first = true
    while (first || (px / scale > 5 && Math.min(w, h) > 16)) {
      if (!first || px > 5) {
        w = Math.max(2, Math.round(w / 2))
        h = Math.max(2, Math.round(h / 2))
        scale *= 2
      }
      const b = this.buf(w, h)
      this.pass(copy, b, { T: cur }, { thr: first ? thr : -1 }, t, 0)
      if (last) this.rel(last)
      last = b
      cur = b.t
      first = false
    }
    const r = px / scale / 2.6
    for (let i = 0; i < 2; i++) {
      const s = r * (i ? 1 : 0.6)
      const a = this.buf(w, h)
      this.pass(gauss, a, { T: last!.t }, { d: [s / w, 0] }, t, 0)
      const b = this.buf(w, h)
      this.pass(gauss, b, { T: a.t }, { d: [0, s / h] }, t, 0)
      this.rel(a)
      this.rel(last!)
      last = b
    }
    return last!
  }

  // ---------- effects ----------
  private decl = (ps: { k: string; color?: boolean }[]) => ps.map(p => `uniform ${p.color ? 'vec3' : 'float'} ${p.k};`).join('')
  private fxPass(d: FxDef, src: Buf, get: (k: string) => number, t: number, beat: number): Buf {
    const p = this.prog('fx:' + d.id, () => `${d.pre ? 'uniform sampler2D B;' : ''}${this.decl(d.ps)}\n${d.src}\nvoid main(){ o=fx(uv); }`)
    const u: Record<string, number | number[]> = {}
    for (const q of d.ps) u[q.k] = q.color ? rgb(get(q.k)) : get(q.k)
    const tex: Record<string, WebGLTexture> = { T: src.t }
    let b: Buf | null = null
    if (d.pre) {
      b = this.blur(src.t, get('rad'), d.pre === 'glow' ? get('thr') : -1, t)
      tex.B = b.t
    }
    const out = this.buf()
    this.pass(p, out, tex, u, t, beat)
    if (b) this.rel(b)
    this.rel(src)
    return out
  }
  private gradeOf(c: Clip, t: number) {
    const g: Record<string, number> = {}
    let any = false
    const look = c.look && LOOKMAP[c.look.id]
    const amt = look ? c.look!.amt : 0
    for (const k of GRADE_KEYS) {
      const v = val(c, 'g.' + k, t) + (look?.g[k] ?? 0) * amt
      g['g_' + k] = v
      if (Math.abs(v) > 1e-4) any = true
    }
    if (look && amt > 0) any = true
    return any ? { ...g, sc: rgb(look?.sh ?? 0), hc: rgb(look?.hl ?? 0xffffff), sa: look?.sh !== undefined ? amt : 0, ha: look?.hl !== undefined ? amt : 0, mono: (look?.mono ?? 0) * amt } : null
  }
  private process(c: Clip, b: Buf, t: number, beat: number, blurAmt: number): Buf {
    const g = this.gradeOf(c, t)
    if (g) {
      const out = this.buf()
      this.pass(this.prog('grade', () => GRADE_SRC), out, { T: b.t }, g, t, beat)
      this.rel(b)
      b = out
    }
    for (const fx of c.fx) {
      const d = fx.on ? FXMAP[fx.type] : undefined
      if (d) b = this.fxPass(d, b, k => val(c, `fx:${fx.id}:${k}`, t), t, beat)
    }
    if (blurAmt > 0.01) b = this.fxPass(FXMAP.blur, b, () => blurAmt * 0.6, t, beat)
    return b
  }

  // ---------- layers ----------
  private mod(c: Clip, t: number, beat: number): Mod {
    const m = modZero()
    const add = (o: Partial<Mod>, sg = 1) => {
      m.x += (o.x ?? 0) * sg; m.y += (o.y ?? 0) * sg; m.r += o.r ?? 0; m.rx += o.rx ?? 0; m.ry += o.ry ?? 0
      m.s *= o.s ?? 1; m.sx *= o.sx ?? 1; m.sy *= o.sy ?? 1; m.a *= o.a ?? 1; m.blur += o.blur ?? 0
    }
    if (c.ain && LAYERMAP[c.ain.id]) {
      const d = Math.min(c.ain.dur, c.dur)
      if (t < d) add(LAYERMAP[c.ain.id].f(clamp(t / d)))
    }
    if (c.aout && LAYERMAP[c.aout.id]) {
      const d = Math.min(c.aout.dur, c.dur)
      if (t > c.dur - d) add(LAYERMAP[c.aout.id].f(clamp((c.dur - t) / d)), -1)
    }
    if (c.aloop && LOOPMAP[c.aloop.id]) add(LOOPMAP[c.aloop.id].f(t * (c.aloop.dur || 1), beat))
    return m
  }
  private slot(id: string) {
    const gl = this.gl
    let s = this.slots.get(id)
    if (!s) {
      s = { tex: { t: gl.createTexture()!, w: 0, h: 0 }, key: '', seen: 0, rot: 0 }
      this.slots.set(id, s)
    }
    s.seen = this.tick
    return s
  }
  private upload(id: string, key: string, w: number, h: number, rot: number, src: () => TexImageSource, mip: boolean, alt?: () => TexImageSource): { tex: Tex; rot: number } {
    const gl = this.gl
    const s = this.slot(id)
    if (s.key !== key) {
      gl.activeTexture(gl.TEXTURE0)
      gl.bindTexture(gl.TEXTURE_2D, s.tex.t)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
      const put = (f: () => TexImageSource) => gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, f())
      if (alt) try { put(src) } catch { put(alt) } // some browsers cannot upload VideoFrames directly
      else put(src)
      gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false)
      if (mip) gl.generateMipmap(gl.TEXTURE_2D)
      this.params(mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR, gl.LINEAR)
      s.key = key
      s.tex.w = w
      s.tex.h = h
      s.rot = rot
    }
    return s
  }
  private layerSize(c: Clip, w: number, h: number): [number, number] {
    const r = w / h, R = this.w / this.h
    if ((c.fit === 'cover') === r > R) return [this.h * r, this.h]
    return [this.w, this.w / r]
  }
  /** Draw a clip's picture, transformed, into a new frame-size buffer. Null when nothing is available. */
  private layer(p: Project, c: Clip, t: number, beat: number, into?: Buf): Buf | null {
    const m = this.mod(c, t, beat)
    const op = clamp(val(c, 'op', t)) * clamp(m.a)
    let tex: Tex, lw: number, lh: number, rot = 0, tmp: Buf | null = null
    const sc = val(c, 'scale', t) * m.s
    if (c.kind === 'gen') {
      const d = GENMAP[c.gen?.type ?? ''] ?? GENMAP.solid
      const P = this.prog('gen:' + d.id, () => `uniform sampler2D Q; float SP(float x){ return texture(Q,vec2(clamp(x,0.,1.),.5)).r; }\n${this.decl(d.ps)}\n${d.src}\nvoid main(){ o=gen(uv); }`)
      const u: Record<string, number | number[]> = {}
      for (const q of d.ps) { const v = val(c, 'gen:' + q.k, t); u[q.k] = q.color ? rgb(v) : v }
      if (d.cat === 'Musik') this.loadSpec(p, c.start + t)
      const b = this.buf()
      this.pass(P, b, { T: this.spec, Q: this.spec }, u, t, beat)
      // Full-frame generators need no second pass when they are not moved.
      const still = sc === 1 && !into && op >= 0.999 && !c.mask && ['x', 'y', 'rot', 'rx', 'ry', 'cl', 'cr', 'ct', 'cb', 'round'].every(k => !val(c, k, t)) &&
        val(c, 'sx', t) === 1 && val(c, 'sy', t) === 1 && !m.x && !m.y && !m.r && !m.rx && !m.ry && m.sx === 1 && m.sy === 1
      if (still) return b
      tmp = b // stays reserved until the layer is drawn
      tex = b
      lw = this.w
      lh = this.h
    } else if (c.kind === 'text' || c.kind === 'shape') {
      const dens = clamp(sc, 0.5, 3)
      const res = Math.ceil(dens * 2) / 2
      const old = this.rasters.get(c.id)
      const r = c.kind === 'text'
        ? rasterText(c, old, this.w, this.h, res, t, beat)
        : rasterShape(c.shape!, old, Math.min(this.w, this.h), res, clamp(val(c, 'draw', t)))
      this.rasters.set(c.id, r)
      tex = this.upload(c.id, 'r' + r.ver, r.canvas.width, r.canvas.height, 0, () => r.canvas, r.key.endsWith('still')).tex
      lw = r.w
      lh = r.h
    } else {
      const f = this.provider.frame(c, isTimed(c) ? srcTime(c, t) : 0)
      const s = this.slots.get(c.id)
      if (!f && !s?.key) return null
      if (f) {
        const q = this.upload(c.id, f.key, f.w, f.h, f.rot, f.src, c.kind === 'image', f.alt)
        f.done?.()
        tex = q.tex
        rot = q.rot
      } else {
        s!.seen = this.tick
        tex = s!.tex
        rot = s!.rot
      }
      const sw = rot % 180 ? tex.h : tex.w, sh = rot % 180 ? tex.w : tex.h
      ;[lw, lh] = this.layerSize(c, sw, sh)
    }
    const at = (tt: number): M3 => {
      const q = tt === t ? m : this.mod(c, tt, beat)
      const S = val(c, 'scale', tt) * q.s
      const sx = S * val(c, 'sx', tt) * q.sx, sy = S * val(c, 'sy', tt) * q.sy
      const nz = (v: number) => (Math.abs(v) < 1e-3 ? 1e-3 : v)
      return layerMatrix(
        this.w * (0.5 + val(c, 'x', tt) + q.x), this.h * (0.5 + val(c, 'y', tt) + q.y),
        nz(sx), nz(sy), val(c, 'rx', tt) + q.rx, val(c, 'ry', tt) + q.ry, val(c, 'rot', tt) + q.r, this.h * 1.6)
    }
    const P = this.prog('layer', () => LAYER_SRC)
    const gl = this.gl
    gl.useProgram(P.p)
    const a = (rot * Math.PI) / 180, co = Math.round(Math.cos(a)), si = Math.round(Math.sin(a))
    gl.uniformMatrix2fv(this.loc(P, 'ur'), false, [co, -si, si, co])
    const mk = c.mask ? MASKS.findIndex(x => x[0] === c.mask!.type) + 1 : 0
    gl.uniform1i(this.loc(P, 'mk'), mk)
    const out = into ?? this.buf()
    if (!into) this.clear(out, [0, 0, 0, 0])
    else {
      gl.enable(gl.BLEND)
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA)
    }
    const mb = c.blur ?? 0
    const sh = (mb * 0.5) / p.fps
    this.pass(P, out, { T: tex.t }, {
      m0: at(mb ? t - sh : t), m1: mb ? at(t + sh) : [1, 0, 0, 0, 1, 0, 0, 0, 1],
      ls: [lw, lh], crop: [val(c, 'cl', t), val(c, 'ct', t), val(c, 'cr', t), val(c, 'cb', t)], rnd_: clamp(val(c, 'round', t)),
      op, mb: mb ? 1 : 0, fl: [c.flipX ? -1 : 1, c.flipY ? -1 : 1],
      mr: c.mask ? [0.5 + c.mask.x, 0.5 + c.mask.y, c.mask.w, c.mask.h] : [0, 0, 1, 1], ms: c.mask?.soft ?? 0, mi: c.mask?.inv ? 1 : 0,
    }, t, beat)
    if (into) gl.disable(gl.BLEND)
    if (tmp) this.rel(tmp)
    return out
  }
  private loadSpec(p: Project, t: number) {
    const gl = this.gl
    const s = this.provider.spectrum(p, t)
    const d = new Uint8Array(32)
    if (s) for (let i = 0; i < 32; i++) d[i] = Math.round(clamp(s[i]) * 255)
    gl.activeTexture(gl.TEXTURE0)
    gl.bindTexture(gl.TEXTURE_2D, this.spec)
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 32, 1, gl.RED, gl.UNSIGNED_BYTE, d)
  }
  beatAt(p: Project, t: number): number {
    if (this.beatsKey !== p.updated) {
      this.beatsKey = p.updated
      this.beats = projectBeats(p)
    }
    const b = this.beats
    if (!b.length) return Math.exp(-((t * 2) % 1) * 3)
    let lo = 0, hi = b.length - 1, k = -1
    while (lo <= hi) {
      const mid = (lo + hi) >> 1
      if (b[mid] <= t + 1e-3) { k = mid; lo = mid + 1 } else hi = mid - 1
    }
    return k < 0 ? 0 : Math.exp(-Math.max(0, t - b[k]) * 6)
  }
  private simple(c: Clip, m: number) {
    return !c.fx.some(f => f.on) && !m && (c.blend === 'normal' || !c.blend)
  }
  private full(p: Project, c: Clip, t: number, beat: number): Buf | null {
    const b = this.layer(p, c, t, beat)
    return b && this.process(c, b, t, beat, this.mod(c, t, beat).blur)
  }
  private over(acc: Buf, l: Buf, mode: string): Buf {
    const P = this.prog('blend', () => BLEND_SRC)
    this.gl.useProgram(P.p)
    this.gl.uniform1i(this.loc(P, 'bm'), Math.max(0, BLENDS.findIndex(b => b[0] === mode)))
    const out = this.buf()
    this.pass(P, out, { T: acc.t, L: l.t }, {}, 0, 0)
    this.rel(acc)
    this.rel(l)
    return out
  }

  /** Compose the project at time t and show it. */
  render(p: Project, t: number, only?: string) {
    if (this.lost || this.gl.isContextLost()) return
    this.tick++
    for (const b of this.pool) b.busy = false
    const beat = this.beatAt(p, t)
    let acc = this.buf()
    this.clear(acc, [...rgb(hexNum(p.bg)), 1])
    for (const tr of p.tracks) {
      if (tr.kind !== 'video' || tr.hide) continue
      const list = trackClips(p, tr.id).filter(c => c.kind !== 'audio' && (!only || c.id === only))
      let done = false
      for (let i = 0; i < list.length && !done; i++) {
        const b = list[i]
        if (!b.trans || !TRANSMAP[b.trans.id]) continue
        const prev = i > 0 && Math.abs(end(list[i - 1]) - b.start) < 0.05 ? list[i - 1] : null
        const [t0, d] = transWindow(b, prev)
        if (t < t0 || t >= t0 + d) continue
        const k = clamp((t - t0) / d)
        const A = prev && prev.kind !== 'adjust' ? this.full(p, prev, t - prev.start, beat) : null
        const B = b.kind !== 'adjust' ? this.full(p, b, t - b.start, beat) : null
        const e1 = A ?? this.buf(), e2 = B ?? this.buf()
        if (!A) this.clear(e1, [0, 0, 0, 0])
        if (!B) this.clear(e2, [0, 0, 0, 0])
        const def = TRANSMAP[b.trans.id]
        const P = this.prog('tr:' + def.id, () => TRANS_HEAD + def.src + '\nvoid main(){ o=tr(uv); }')
        const out = this.buf()
        this.pass(P, out, { A: e1.t, B: e2.t }, { p: k }, t, beat)
        this.rel(e1)
        this.rel(e2)
        acc = this.over(acc, out, b.blend)
        done = true
      }
      if (done) continue
      const c = list.find(q => t >= q.start - 1e-6 && t < end(q) - 1e-6)
      if (!c) continue
      const u = t - c.start
      if (c.kind === 'adjust') {
        acc = this.adjust(c, acc, u, beat)
        continue
      }
      const m = this.mod(c, u, beat)
      if (this.simple(c, m.blur) && !this.gradeOf(c, u)) this.layer(p, c, u, beat, acc)
      else {
        const l = this.full(p, c, u, beat)
        if (l) acc = this.over(acc, l, c.blend)
      }
    }
    // Final pass: flip for the screen and dither away banding.
    this.pass(this.prog('out', () => `void main(){ vec4 c=texture(T,vec2(uv.x,1.-uv.y)); o=vec4(c.rgb+(h2(gl_FragCoord.xy)-.5)/255.,1.); }`), null, { T: acc.t }, {}, t, beat)
    this.rel(acc)
    if (this.tick % 60 === 0) this.gc()
  }
  /** Adjustment layer: camera move, look and effects on everything below. */
  private adjust(c: Clip, acc: Buf, t: number, beat: number): Buf {
    const m = this.mod(c, t, beat)
    const op = clamp(val(c, 'op', t)) * clamp(m.a)
    const s = val(c, 'scale', t) * m.s, r = val(c, 'rot', t) + m.r, x = val(c, 'x', t) + m.x, y = val(c, 'y', t) + m.y
    let b = this.buf()
    this.pass(this.prog('cam', () => `uniform vec2 d; uniform float s,a; void main(){ vec2 c=(uv-.5-d)*asp(); o=M(rot(a)*c/asp()/s+.5); }`), b, { T: acc.t }, { d: [x, y], s: Math.max(0.01, s), a: (r * Math.PI) / 180 }, t, beat)
    b = this.process(c, b, t, beat, m.blur)
    if (op >= 0.999) {
      this.rel(acc)
      return b
    }
    const out = this.buf()
    this.pass(this.prog('mix', () => `uniform sampler2D L; uniform float k; void main(){ o=mix(texture(T,uv),texture(L,uv),k); }`), out, { T: acc.t, L: b.t }, { k: op }, t, beat)
    this.rel(acc)
    this.rel(b)
    return out
  }
  private gc() {
    for (const [id, s] of this.slots) if (this.tick - s.seen > 180) {
      this.gl.deleteTexture(s.tex.t)
      this.slots.delete(id)
      this.rasters.delete(id)
    }
    this.pool = this.pool.filter(b => {
      if (b.busy || this.tick - b.used < 180) return true
      this.gl.deleteTexture(b.t)
      this.gl.deleteFramebuffer(b.f)
      return false
    })
  }
  dropRasters() { this.rasters.clear() }
  forget(id?: string) {
    if (id) { const s = this.slots.get(id); if (s) s.key = '' } else for (const s of this.slots.values()) s.key = ''
  }

  /** Where a clip sits on the frame (fractions of the frame), for the on-canvas handles. */
  place(c: Clip, t: number): Placed | null {
    let w: number, h: number
    if (c.kind === 'text' || c.kind === 'shape') {
      const r = this.rasters.get(c.id)
      if (!r) return null
      w = r.w / this.w
      h = r.h / this.h
    } else if (c.kind === 'video' || c.kind === 'image') {
      const s = this.slots.get(c.id)
      if (!s || !s.tex.w) return null
      const [lw, lh] = this.layerSize(c, s.rot % 180 ? s.tex.h : s.tex.w, s.rot % 180 ? s.tex.w : s.tex.h)
      w = lw / this.w
      h = lh / this.h
    } else w = h = 1
    const s = val(c, 'scale', t)
    return { cx: 0.5 + val(c, 'x', t), cy: 0.5 + val(c, 'y', t), w: w * s * val(c, 'sx', t), h: h * s * val(c, 'sy', t), rot: val(c, 'rot', t) }
  }
  /** Compile every effect once; returns the ones that fail (used by the self test). */
  selfTest(): string[] {
    const bad: string[] = []
    const src = () => { const b = this.buf(); this.clear(b, [0.5, 0.2, 0.1, 1]); return b }
    for (const d of Object.values(FXMAP)) try { const q = this.fxPass(d, src(), k => d.ps.find(z => z.k === k)?.def ?? 0, 1, 0.5); this.rel(q) } catch (e) { bad.push(String(e)) }
    for (const d of Object.values(TRANSMAP)) try { this.prog('tr:' + d.id, () => TRANS_HEAD + d.src + '\nvoid main(){ o=tr(uv); }') } catch (e) { bad.push(String(e)) }
    for (const d of Object.values(GENMAP)) try { this.prog('gen:' + d.id, () => `uniform sampler2D Q; float SP(float x){ return texture(Q,vec2(clamp(x,0.,1.),.5)).r; }\n${this.decl(d.ps)}\n${d.src}\nvoid main(){ o=gen(uv); }`) } catch (e) { bad.push(String(e)) }
    try { this.prog('grade', () => GRADE_SRC); this.prog('layer', () => LAYER_SRC); this.prog('blend', () => BLEND_SRC) } catch (e) { bad.push(String(e)) }
    const err = this.gl.getError()
    if (err) bad.push('GL ' + err)
    return bad
  }
  get limit() { return this.maxTex }
}

/** Time window of a transition: centred on the cut, or at the clip start when nothing is before it. */
export function transWindow(b: Clip, prev: Clip | null): [number, number] {
  const d = b.trans!.dur
  if (!prev) return [b.start, Math.min(d, b.dur)]
  const h = Math.min(d / 2, prev.dur / 2, b.dur / 2)
  return [b.start - h, h * 2]
}
export { DEF_P, lerp }
