export interface TransDef { id: string; n: string; cat: string; src: string; dur?: number }
const t = (id: string, n: string, cat: string, src: string, dur = 0.5): TransDef => ({ id, n, cat, src, dur })
// F(uv) = outgoing picture, G(uv) = incoming picture (transparent outside), Fm/Gm mirror at the edges. `p` runs 0..1.
export const TRANS_HEAD = `uniform sampler2D A; uniform sampler2D B; uniform float p;
vec4 F(vec2 q){ vec2 e=step(vec2(0.),q)*step(q,vec2(1.)); return textureLod(A,clamp(q,0.,1.),0.)*e.x*e.y; }
vec4 G(vec2 q){ vec2 e=step(vec2(0.),q)*step(q,vec2(1.)); return textureLod(B,clamp(q,0.,1.),0.)*e.x*e.y; }
vec4 Fm(vec2 q){ return textureLod(A,mir(q),0.); } vec4 Gm(vec2 q){ return textureLod(B,mir(q),0.); }
float io(float x){ return x<.5?8.*x*x*x*x:1.-pow(-2.*x+2.,4.)/2.; }
float eo(float x){ return 1.-pow(1.-x,4.); }
vec4 ov(vec4 a, vec4 b){ return b+a*(1.-b.a); }
vec4 push(vec2 q, vec2 d, float k){ vec2 s=q+d*k; vec2 f=floor(s); bool g=abs(f.x)+abs(f.y)>.5; return g? Gm(s-d) : Fm(s); }
vec4 whip(vec2 q, vec2 d){ float k=io(p); float v=sin(p*PI); vec4 s=vec4(0); float j=h2(gl_FragCoord.xy); for(int i=0;i<16;i++){ float o2=((float(i)+j)/16.-.5)*v*.45; s+=push(q,d,clamp(k+o2,0.,1.)); } return s/16.; }
vec4 zoomT(vec2 q, float dir){ float k=io(p); vec4 s=vec4(0); float v=sin(p*PI)*.32; float j=h2(gl_FragCoord.xy); for(int i=0;i<18;i++){ float b=1.+((float(i)+j)/18.-.5)*v; float za=dir>0.?1.+k*2.2:1./(1.+k*1.4); float zb=dir>0.?1./(1.+(1.-k)*1.4):1.+(1.-k)*2.2; vec4 a=Fm((q-.5)/(za*b)+.5),c=Gm((q-.5)/(zb*b)+.5); s+=mix(a,c,smoothstep(.42,.58,p)); } return s/18.; }
`
export const TRANS_CATS = ['Beliebt', 'Bewegung', 'Weich', 'Formen', 'Glitch', 'Wild']
export const TRANS: TransDef[] = [
  t('fade', 'Überblenden', 'Weich', `vec4 tr(vec2 q){ return mix(F(q),G(q),smoothstep(0.,1.,p)); }`),
  t('black', 'Über Schwarz', 'Weich', `vec4 tr(vec2 q){ vec4 k=vec4(0.,0.,0.,1.); return p<.5?mix(F(q),k,p*2.):mix(k,G(q),p*2.-1.); }`),
  t('flash', 'Blitz', 'Beliebt', `vec4 tr(vec2 q){ float k=pow(1.-abs(p*2.-1.),2.5); vec4 c=p<.5?F(q):G((q-.5)/(1.+.12*(1.-p)*2.)+.5); return mix(c,vec4(1.),k); }`, .35),
  t('burn', 'Überbelichtung', 'Weich', `vec4 tr(vec2 q){ vec4 a=F(q),b=G(q); float k=smoothstep(0.,1.,p); vec4 c=mix(a,b,k); float e=sin(p*PI); c.rgb=c.rgb+c.rgb*c.rgb*e*3.5+vec3(1.,.55,.2)*e*.35*c.a; return min(c,vec4(1.)); }`),
  t('blurf', 'Blur-Blende', 'Weich', `vec4 tr(vec2 q){ float r=sin(p*PI)*.05; vec4 s=vec4(0); for(int i=0;i<28;i++){ float a=float(i)*2.39996,d=sqrt(float(i)/28.)*r; vec2 o2=vec2(cos(a),sin(a))*d/asp(); s+=mix(Fm(q+o2),Gm(q+o2),smoothstep(.2,.8,p)); } return s/28.; }`),
  t('luma', 'Helligkeits-Schmelze', 'Weich', `vec4 tr(vec2 q){ vec4 a=F(q),b=G(q); float l=lum(a.rgb)*.7+.15; return mix(b,a,smoothstep(p-.15,p+.15,mix(-.15,1.15,1.-l)*.999)); }`, .8),
  t('leakt', 'Light Leak', 'Weich', `vec4 tr(vec2 q){ float e=sin(p*PI); float n=fbm(q*asp()*1.6+p*2.); vec4 c=mix(F(q),G(q),smoothstep(.3,.7,p+(n-.5)*.4)); vec3 l=mix(vec3(1.,.28,.05),vec3(1.,.8,.3),n)*smoothstep(.75-.75*e,1.,n+.35*e+q.x*.1)*e*1.6; return vec4(1.-(1.-c.rgb)*(1.-clamp(l,0.,1.)),max(c.a,clamp(l.r,0.,1.))); }`, .8),

  t('whipL', 'Reißschwenk links', 'Beliebt', `vec4 tr(vec2 q){ return whip(q,vec2(1.,0.)); }`, .4),
  t('whipR', 'Reißschwenk rechts', 'Bewegung', `vec4 tr(vec2 q){ return whip(q,vec2(-1.,0.)); }`, .4),
  t('whipU', 'Reißschwenk hoch', 'Beliebt', `vec4 tr(vec2 q){ return whip(q,vec2(0.,1.)); }`, .4),
  t('whipD', 'Reißschwenk runter', 'Bewegung', `vec4 tr(vec2 q){ return whip(q,vec2(0.,-1.)); }`, .4),
  t('zin', 'Zoom hinein', 'Beliebt', `vec4 tr(vec2 q){ return zoomT(q,1.); }`, .45),
  t('zout', 'Zoom heraus', 'Beliebt', `vec4 tr(vec2 q){ return zoomT(q,-1.); }`, .45),
  t('punch', 'Punch', 'Beliebt', `vec4 tr(vec2 q){ float k=p<.35?0.:1.; float z=p<.35?1.+pow(p/.35,3.)*.9:1.+.55*exp(-(p-.35)*11.); vec2 s=(q-.5)/z+.5; return k<.5?Fm(s):Gm(s); }`, .4),
  t('spin', 'Dreh-Wirbel', 'Beliebt', `vec4 tr(vec2 q){ float k=io(p); vec4 s=vec4(0); float v=sin(p*PI)*.7,j=h2(gl_FragCoord.xy); vec2 c=(q-.5)*asp(); for(int i=0;i<16;i++){ float a=((float(i)+j)/16.-.5)*v; vec2 x=rot(k*PI+a)*c/(1.+sin(p*PI)*.5),y=rot((k-1.)*PI+a)*c/(1.+sin(p*PI)*.5); s+=p<.5?Fm(x/asp()+.5):Gm(y/asp()+.5);} return s/16.; }`, .5),
  t('pushL', 'Schieben links', 'Bewegung', `vec4 tr(vec2 q){ return push(q,vec2(1.,0.),io(p)); }`),
  t('pushU', 'Schieben hoch', 'Bewegung', `vec4 tr(vec2 q){ return push(q,vec2(0.,1.),io(p)); }`),
  t('cover', 'Aufdecken', 'Bewegung', `vec4 tr(vec2 q){ float k=eo(p); vec4 a=F((q-.5)*(1.+k*.0)+.5+vec2(k*.25,0.)); a.rgb*=1.-k*.6; vec2 s=q-vec2(1.-k,0.); return ov(a,G(s)); }`),
  t('stack', 'Karten-Stapel', 'Bewegung', `vec4 tr(vec2 q){ float k=io(p); vec4 a=F((q-.5)/(1.-k*.22)+.5); a.rgb*=1.-k*.55; return ov(a,G(q-vec2(0.,1.-k))); }`),
  t('cube', 'Würfel', 'Bewegung', `vec4 tr(vec2 q){ float k=io(p); float s=1.-k; float side=step(s,q.x); float w=side>.5?k:s; float lx=side>.5?(q.x-s)/max(w,1e-3):q.x/max(w,1e-3); float d=side>.5?(1.-lx)*(1.-k):lx*k; float z=1.+d*.55; float y=(q.y-.5)*z+.5; vec4 c=side>.5?G(vec2(lx,y)):F(vec2(lx,y)); c.rgb*=1.-d*.6; return c; }`, .7),
  t('flip', 'Umdrehen', 'Bewegung', `vec4 tr(vec2 q){ float a=io(p)*PI; float c=cos(a); float x=(q.x-.5); float z=1./max(abs(c),.001); float per=1.-x*sin(a)*sign(c)*.9; vec2 s=vec2(x*z*per+.5,(q.y-.5)*per*(1.+.15*sin(a))+.5); return c>0.?F(s):G(s); }`, .6),
  t('door', 'Türen', 'Bewegung', `vec4 tr(vec2 q){ float k=io(p); vec4 b=G((q-.5)/(.75+.25*k)+.5); b.rgb*=.4+.6*k; float s=k*.5; vec4 a=vec4(0); if(q.x<.5-s) a=F(vec2(q.x+s,q.y)); else if(q.x>.5+s) a=F(vec2(q.x-s,q.y)); return ov(b,a); }`, .7),
  t('roll', 'Filmrolle', 'Beliebt', `vec4 tr(vec2 q){ float k=io(p)*3.; float v=sin(p*PI)*.35; vec4 s=vec4(0); float j=h2(gl_FragCoord.xy); for(int i=0;i<12;i++){ float y=q.y+k+((float(i)+j)/12.-.5)*v; float f=floor(y); vec2 u=vec2(q.x,fract(y)); s+=mod(f,2.)<.5&&f<3.?F(u):G(u);} s/=12.; return s; }`, .6),
  t('slide3', 'Streifen-Versatz', 'Bewegung', `vec4 tr(vec2 q){ float r=floor(q.x*5.); float k=io(clamp(p*1.5-r*.1,0.,1.)); float d=mod(r,2.)<.5?1.:-1.; return push(q,vec2(0.,d),k); }`, .7),

  t('circle', 'Kreis öffnen', 'Formen', `vec4 tr(vec2 q){ float d=length((q-.5)*asp()); float r=eo(p)*length(asp())*.52; return mix(F(q),G(q),smoothstep(r,r-.008,d)); }`),
  t('iris', 'Iris schließen', 'Formen', `vec4 tr(vec2 q){ float d=length((q-.5)*asp()); float m=length(asp())*.52; float r=p<.5?(1.-io(p*2.))*m:io(p*2.-1.)*m; vec4 c=p<.5?F(q):G(q); return mix(vec4(0.,0.,0.,1.),c,smoothstep(r,r-.006,d)); }`, .8),
  t('heart', 'Herz', 'Formen', `float hd(vec2 v){ v.x=abs(v.x); v.y=-v.y+.35; if(v.y+v.x>1.) return length(v-vec2(.25,.75))-.35355; return sqrt(min(dot(v-vec2(0.,1.),v-vec2(0.,1.)),dot(v-.5*max(v.x+v.y,0.),v-.5*max(v.x+v.y,0.))))*sign(v.x-v.y); }
vec4 tr(vec2 q){ float z=pow(p,2.2)*4.+.0001; vec2 c=(q-.5)*asp()/z; float d=hd(c+vec2(0.,-.15)); return mix(F(q),G(q),smoothstep(.01/z,0.,d)); }`, .7),
  t('star', 'Stern', 'Formen', `vec4 tr(vec2 q){ vec2 c=rot(p*1.2)*(q-.5)*asp(); c.y=-c.y; float z=pow(p,1.8)*3.4+.0001; float d=star5(c,z,.45); return mix(F(q),G(q),smoothstep(.006,-.006,d)); }`, .7),
  t('diamond', 'Rauten', 'Formen', `vec4 tr(vec2 q){ vec2 g=fract(q*asp()*7.)-.5; float d=abs(g.x)+abs(g.y); float k=p*2.-(q.x+q.y)*.5; return mix(F(q),G(q),step(d,k)); }`, .7),
  t('blinds', 'Jalousie', 'Formen', `vec4 tr(vec2 q){ float k=fract(q.y*9.); return mix(F(q),G(q),step(k,p*1.6-q.y*.6)); }`),
  t('clock', 'Uhrzeiger', 'Formen', `vec4 tr(vec2 q){ vec2 c=(q-.5)*asp(); float a=fract(atan(c.x,-c.y)/TAU+1.); return mix(G(q),F(q),smoothstep(p-.004,p+.004,a+.0001)*step(p,.999)); }`, .7),
  t('wipeD', 'Diagonal-Wisch', 'Formen', `vec4 tr(vec2 q){ float d=(q.x+q.y*.6)/1.6; float k=io(p)*1.2-.1; float e=smoothstep(k+.004,k-.004,d); vec4 c=mix(F(q),G(q),e); float l=smoothstep(.02,.0,abs(d-k)); return mix(c,vec4(1.),l*sin(p*PI)); }`),
  t('bars', 'Farbbalken', 'Formen', `vec4 tr(vec2 q){ float d=q.x+(floor(q.y*6.)*.07); float k=io(p)*2.6-.45; vec4 c=F(q); vec3 cs[3]=vec3[3](vec3(1.,.29,.11),vec3(1.,.82,.25),vec3(.24,.42,1.)); for(int i=0;i<3;i++) c=mix(c,vec4(cs[i],1.),step(d,k-float(i)*.2)); return mix(c,G(q),step(d,k-.6)); }`, .8),
  t('hexa', 'Waben', 'Formen', `vec4 tr(vec2 q){ vec2 u=q*asp()*9.; vec2 r=vec2(1.,1.732),h=r*.5; vec2 a=mod(u,r)-h,b=mod(u-h,r)-h; vec2 g=dot(a,a)<dot(b,b)?a:b; vec2 id=u-g; float k=p*2.2-h2(id)*.6-length(id/9./asp()-.5)*.8; g=abs(g); float e=max(dot(g,normalize(r)),g.x); return mix(F(q),G(q),step(e,k*.6)); }`, .8),

  t('glitcht', 'Glitch', 'Beliebt', `vec4 tr(vec2 q){ float s=floor(p*14.); float v=sin(p*PI); float d=0.; for(int i=0;i<5;i++){ float fi=float(i),y=h1(s+fi*7.),h=.03+.18*h1(s+fi*3.); d+=step(y,q.y)*step(q.y,y+h)*(h1(s+fi*11.)-.5);} d*=v*.6; float c=v*.03; float k=step(h1(s+floor(q.y*7.)),p*1.3-.15); vec2 a=vec2(q.x+d,q.y); vec4 r=mix(Fm(a+vec2(c,0.)),Gm(a+vec2(c,0.)),k),g=mix(Fm(a),Gm(a),k),b=mix(Fm(a-vec2(c,0.)),Gm(a-vec2(c,0.)),k); return vec4(r.r,g.g,b.b,max(r.a,max(g.a,b.a))); }`, .45),
  t('rgbt', 'RGB-Riss', 'Glitch', `vec4 tr(vec2 q){ float v=sin(p*PI)*.12; float k=io(p); vec4 a=mix(Fm(q+vec2(v,0.)),Gm(q+vec2(v,0.)),k),b=mix(Fm(q),Gm(q),k),c=mix(Fm(q-vec2(v,0.)),Gm(q-vec2(v,0.)),k); return vec4(a.r,b.g,c.b,b.a); }`, .45),
  t('pixt', 'Pixel', 'Glitch', `vec4 tr(vec2 q){ float n=mix(400.,9.,sin(p*PI)); vec2 g=vec2(n*asp().x,n); vec2 u=(floor(q*g)+.5)/g; return p<.5?F(u):G(u); }`, .6),
  t('vhst', 'Band-Riss', 'Glitch', `vec4 tr(vec2 q){ float v=sin(p*PI); float y=q.y+floor(p*20.)*.0; float n=(ns(vec2(q.y*22.,p*30.))-.5)*v*.5; float sh=fract(q.y+p*2.*v); vec2 u=vec2(q.x+n,mix(q.y,sh,step(.25,p)*step(p,.75))); vec4 c=mix(Fm(u),Gm(u),step(.5,p)); float s=h2(vec2(floor(q.x*180.),floor(y*240.))+floor(p*30.)); c.rgb=mix(c.rgb,vec3(s),v*.3*step(.6,ns(vec2(q.y*12.,p*20.)))); return c; }`, .5),
  t('block', 'Datenzerfall', 'Glitch', `vec4 tr(vec2 q){ vec2 g=floor(q*vec2(16.*asp().x,16.)); float r=h2(g); float k=step(r,p*1.3-.15); float e=step(abs(r-(p*1.3-.15)),.08); vec4 c=mix(F(q),G(q),k); return mix(c,vec4(hsv(r*3.,.9,1.),1.),e*.8); }`, .6),
  t('tv', 'TV aus/an', 'Glitch', `vec4 tr(vec2 q){ float k=p<.5?1.-io(p*2.):io(p*2.-1.); float h=max(k,.004); float w=p<.5?smoothstep(.0,.12,k)+.02:smoothstep(.0,.12,k)+.02; vec2 u=(q-.5)/vec2(w,h)+.5; vec4 c=p<.5?F(u):G(u); c.rgb+=c.a*(1.-k)*.9; return vec4(min(c.rgb,vec3(1.)),max(c.a,1.)); }`, .6),

  t('fire', 'Verbrennen', 'Wild', `vec4 tr(vec2 q){ float n=fbm(q*asp()*4.5)*.75+.25*q.y; float k=p*1.35-.15; vec4 c=mix(F(q),G(q),smoothstep(k+.01,k-.01,n)); float e=smoothstep(.13,.0,n-k)*step(k,n); vec4 a=F(q); a.rgb=mix(a.rgb,vec3(.06,.02,0.),e*.9); vec3 g=mix(vec3(1.,.25,.02),vec3(1.,.95,.5),smoothstep(.04,.0,n-k)); c=n>k?a:c; c.rgb+=g*smoothstep(.05,.0,abs(n-k))*step(.01,p)*step(p,.99); return min(vec4(c.rgb,max(c.a,smoothstep(.05,0.,abs(n-k)))),vec4(1.)); }`, .9),
  t('inkt', 'Tintenklecks', 'Wild', `vec4 tr(vec2 q){ vec2 c=(q-.5)*asp(); float n=fbm(c*3.+3.)*.6+fbm(c*11.)*.15; float d=length(c)*.75+n-.35; float k=pow(p,1.4)*1.7-.08; return mix(F(q),G(q),smoothstep(k+.02,k-.02,d)); }`, .8),
  t('shatter', 'Zersplittern', 'Wild', `vec4 tr(vec2 q){ vec4 b=G((q-.5)/(1.15-.15*p)+.5); float k=p*p; vec2 u=q; vec4 r=vec4(0); for(int it=0;it<2;it++){ vec2 g=u*asp()*5.,i=floor(g),fr=fract(g); float m=9.; vec2 id; for(int y=-1;y<2;y++)for(int x=-1;x<2;x++){ vec2 o2=vec2(x,y),c=o2+h22(i+o2)-fr; float d=dot(c,c); if(d<m){m=d;id=i+o2;} } vec2 hh=h22(id+3.)-.5; vec2 off=(hh*1.3+vec2(0.,.9*k+.2))*k*1.6; u=q-off; if(it==1){ r=F(u); r.rgb*=1.+hh.x*k*1.5; } } r*=1.-smoothstep(.75,1.,p); return ov(b,r); }`, .8),
  t('swirl', 'Strudel', 'Wild', `vec4 tr(vec2 q){ vec2 c=(q-.5)*asp(); float v=sin(p*PI); float a=v*7.*max(0.,1.-length(c)/.95); vec2 u=rot(a)*c/asp()+.5; return mix(Fm(u),Gm(u),smoothstep(.35,.65,p)); }`, .7),
  t('kalt', 'Kaleidoskop', 'Wild', `vec4 tr(vec2 q){ float v=sin(p*PI); vec2 c=(q-.5)*asp(); float r=length(c),a=atan(c.y,c.x)+p*3.; float s=TAU/6.; a=abs(mod(a,s)-s*.5); vec2 u=mix(q,vec2(cos(a),sin(a))*r/asp()+.5,smoothstep(0.,.35,v)); return mix(Fm(u),Gm(u),smoothstep(.45,.55,p)); }`, .7),
  t('ripplet', 'Schockwelle', 'Wild', `vec4 tr(vec2 q){ vec2 c=(q-.5)*asp(); float r=length(c),w=p*1.5; float d=r-w; float k=exp(-d*d*90.)*(1.-p); vec2 u=q-(r>0.?c/r:vec2(0))*k*.14/asp(); vec4 s=mix(G(u),F(u),smoothstep(-.02,.02,d)); s.rgb+=k*.25*s.a; return min(s,vec4(1.)); }`, .7),
  t('smear', 'Farbverlauf-Schmiere', 'Wild', `vec4 tr(vec2 q){ float v=sin(p*PI); float n=ns(vec2(q.y*7.,1.))*v; vec2 u=vec2(mix(q.x,floor(q.x*3.)/3.,v*.0)+(fbm(vec2(q.x*2.,q.y*9.+p*3.))-.5)*v*.7,q.y+n*.1*v); return mix(Fm(u),Gm(u),smoothstep(.3,.7,p+(n-.25)*.5)); }`, .7),
  t('tear', 'Papier zerreißen', 'Wild', `vec4 tr(vec2 q){ float k=io(p); float e=.5+(fbm(vec2(q.x*9.,2.))-.5)*.16; vec4 b=G(q); float up=k*.62; vec4 r=b; float ya=q.y+up,yb=q.y-up; if(ya<e+.018&&ya>=0.) r=ya<e?F(vec2(q.x,ya)):vec4(vec3(.96,.94,.9),1.); if(yb>e-.018&&yb<=1.) r=yb>e?F(vec2(q.x,yb)):vec4(vec3(.96,.94,.9),1.); if(k<.001) r=F(q); return r; }`, .8),
]
export const TRANSMAP: Record<string, TransDef> = Object.fromEntries(TRANS.map(x => [x.id, x]))
