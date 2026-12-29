// Colour looks: parameter sets for the grading shader, mixed in by strength.
export interface Look { id: string; n: string; cat: string; g: Record<string, number>; sh?: number; hl?: number; mono?: number }
const L = (id: string, n: string, cat: string, g: Record<string, number>, sh?: number, hl?: number, mono = 0): Look => ({ id, n, cat, g, sh, hl, mono })
export const LOOK_CATS = ['Kino', 'Social', 'Vintage', 'S/W', 'Stimmung']
export const LOOKS: Look[] = [
  L('teal', 'Teal & Orange', 'Kino', { con: .22, sat: .12, vib: .2 }, 0x00384a, 0xff9a4a),
  L('block', 'Blockbuster', 'Kino', { con: .35, sat: -.05, exp: .05, sh: -.1 }, 0x05263f, 0xffb56b),
  L('noirc', 'Kalter Thriller', 'Kino', { con: .28, sat: -.35, temp: -.25, sh: -.12 }, 0x061d2e, 0xcfe4ee),
  L('desert', 'Wüste', 'Kino', { temp: .35, con: .18, sat: .05, hi: -.1 }, 0x3a1a05, 0xffd08a),
  L('matrix', 'Code Grün', 'Kino', { con: .25, sat: -.25, tint: -.4 }, 0x02240f, 0xc8ffc0),
  L('cyber', 'Neon City', 'Kino', { con: .3, sat: .3, temp: -.12, tint: .2 }, 0x1b0050, 0xff6ad5),
  L('fjord', 'Fjord', 'Kino', { sat: -.2, temp: -.18, con: .1, fade: .12 }, 0x10303a, 0xe6efe9),
  L('golden', 'Goldene Stunde', 'Kino', { temp: .3, exp: .08, vib: .25, con: .08 }, 0x4a1f08, 0xffd27a),
  L('pop', 'Pop', 'Social', { sat: .38, con: .2, exp: .05, sharp: .4 }),
  L('clean', 'Clean', 'Social', { exp: .12, con: .06, vib: .2, hi: -.12, sh: .15 }),
  L('crisp', 'Knackscharf', 'Social', { con: .3, sharp: 1, vib: .25, sh: .1 }),
  L('peach', 'Pfirsich', 'Social', { temp: .16, tint: .12, fade: .1, sat: -.05, exp: .1 }, 0x5a2a3a, 0xffd9c0),
  L('mocha', 'Mokka', 'Social', { temp: .22, sat: -.28, fade: .12, con: .1 }, 0x33200f, 0xf5e0c4),
  L('ice', 'Eisig', 'Social', { temp: -.3, exp: .12, sat: -.12, con: .1 }, 0x1a3a66, 0xeaf6ff),
  L('candy', 'Candy', 'Social', { sat: .3, tint: .22, exp: .1, fade: .06 }, 0x5a1e8a, 0xffc0e0),
  L('hdr', 'HDR', 'Social', { sh: .45, hi: -.4, con: .18, vib: .35, sharp: .8 }),
  L('phonk', 'Phonk', 'Social', { con: .55, sat: -.2, sh: -.25, exp: -.05, sharp: .8, vig: .35 }, 0x120018, 0xffdcdc),
  L('kodak', 'Analog Gold', 'Vintage', { temp: .14, con: .12, fade: .1, sat: .08, grain: .18 }, 0x2a1a10, 0xffe0a8),
  L('fuji', 'Analog Grün', 'Vintage', { tint: -.12, fade: .1, sat: -.05, grain: .16, con: .08 }, 0x0f3028, 0xf4f0d4),
  L('polar', 'Sofortbild', 'Vintage', { fade: .28, con: -.05, temp: .1, exp: .1, sat: -.12, vig: .2 }, 0x2a3a50, 0xffe8c4),
  L('seven', 'Siebziger', 'Vintage', { temp: .4, sat: -.12, fade: .22, con: -.02, grain: .22 }, 0x4a2a10, 0xffd488),
  L('eight', 'Achtziger', 'Vintage', { sat: .2, tint: .25, fade: .14, con: .12 }, 0x30106a, 0xffb0c8),
  L('faded', 'Ausgeblichen', 'Vintage', { fade: .38, sat: -.25, con: -.1 }, 0x2a3444, 0xf2ead8),
  L('dv', 'Camcorder 2003', 'Vintage', { con: .2, sat: .18, temp: -.08, tint: -.06, sharp: 1.2, hi: .2 }),
  L('sepia', 'Sepia', 'Vintage', { con: .1, fade: .08 }, 0x2e1a08, 0xffe6bc, 1),
  L('bw', 'Schwarzweiß', 'S/W', { con: .15 }, undefined, undefined, 1),
  L('noir', 'Noir', 'S/W', { con: .6, sh: -.2, vig: .4, grain: .2 }, undefined, undefined, 1),
  L('silver', 'Silber', 'S/W', { con: .05, fade: .16, exp: .1 }, 0x1c2430, 0xf4f6fa, 1),
  L('blueb', 'Blaupause', 'S/W', { con: .25 }, 0x06206a, 0xe8f2ff, 1),
  L('redb', 'Rotlicht', 'S/W', { con: .35 }, 0x1a0000, 0xff5a4a, 1),
  L('night', 'Mondnacht', 'Stimmung', { exp: -.35, temp: -.4, sat: -.25, con: .15 }, 0x04102e, 0x9fc0ff),
  L('dreamy', 'Verträumt', 'Stimmung', { fade: .2, exp: .12, tint: .12, con: -.12, sat: .05 }, 0x4a3a7a, 0xffe0ee),
  L('horror', 'Horror', 'Stimmung', { exp: -.2, con: .4, sat: -.5, tint: -.15, vig: .5, grain: .2 }, 0x061208, 0xdce0c4),
  L('toxic', 'Toxisch', 'Stimmung', { con: .3, sat: .2, tint: -.5 }, 0x103000, 0xe6ff5a),
  L('sunset', 'Sonnenuntergang', 'Stimmung', { temp: .3, tint: .2, sat: .2, con: .1 }, 0x3a0a5a, 0xffa050),
  L('autumn', 'Herbst', 'Stimmung', { temp: .25, sat: .1, con: .12, fade: .06 }, 0x24200a, 0xffc070),
]
export const LOOKMAP: Record<string, Look> = Object.fromEntries(LOOKS.map(l => [l.id, l]))

export const GRADE_SRC = `uniform float g_exp,g_con,g_sat,g_vib,g_temp,g_tint,g_hi,g_sh,g_fade,g_hue,g_sharp,g_vig,g_grain;
uniform vec3 sc,hc; uniform float sa,ha,mono;
void main(){
  vec4 c=textureLod(T,uv,0.);
  if(c.a<=0.){ o=vec4(0.); return; }
  if(g_sharp>0.){ vec2 e=vec2(R.y/1080.)/R; vec3 b=(textureLod(T,uv+vec2(e.x,0.),0.).rgb+textureLod(T,uv-vec2(e.x,0.),0.).rgb+textureLod(T,uv+vec2(0.,e.y),0.).rgb+textureLod(T,uv-vec2(0.,e.y),0.).rgb)*.25; c.rgb=clamp(c.rgb+(c.rgb-b)*g_sharp,0.,c.a); }
  vec3 u=un(c);
  u*=exp2(g_exp*2.);
  u*=vec3(1.+g_temp*.28,1.-abs(g_temp)*.02-g_tint*.18,1.-g_temp*.28)+vec3(g_tint*.1,0.,g_tint*.1);
  float l=lum(u);
  u+=u*g_sh*1.2*(1.-smoothstep(0.,.55,l)); u+=g_sh*.06*(1.-smoothstep(0.,.4,l));
  u+=g_hi*.5*smoothstep(.45,1.,l)*(g_hi>0.?(1.-u*.3):u);
  u=clamp(u,0.,1.4);
  vec3 s=(u-.5)*(1.+g_con*1.1)+.5; u=mix(s,smoothstep(0.,1.,clamp(u,0.,1.)),max(g_con,0.)*.55);
  if(abs(g_hue)>.001){ vec3 h=rgb2hsv(clamp(u,0.,1.)); u=hsv(h.x+g_hue,h.y,h.z); }
  l=lum(u); float mx=max(u.r,max(u.g,u.b)),mn=min(u.r,min(u.g,u.b));
  u=mix(vec3(l),u,1.+g_sat+g_vib*(1.-clamp(mx-mn,0.,1.)));
  u=mix(u,vec3(l),mono);
  l=clamp(lum(u),0.,1.);
  u=mix(u,u+sc*(1.-l)*(1.-u)*.6-(1.-sc)*(1.-l)*u*.22,sa);
  u=mix(u,u*mix(vec3(1.),hc*1.08,smoothstep(.15,1.,l)),ha);
  u=mix(u,u*(1.-g_fade*.55)+g_fade*.3,step(.0001,g_fade));
  float d=length(uv-.5)*1.35; u*=1.-smoothstep(.45,1.15,d)*g_vig;
  u+=(h2(uv*R+fract(time*7.3)*97.)-.5)*g_grain*.4*(1.-abs(l-.45));
  o=pm(u,c.a);
}`
