/* Programmi grafici della vista dalla strada: facciate con finestre profonde, selciato bagnato, neve, cielo, persone, mezzi.
   Tutto è calcolato sul telefono, senza immagini da scaricare. */
/* nel motore di Safari la lettura di un'immagine ogni tanto fallisce senza motivo: si riprova prima di rinunciare */
window.Immagine = async (blob, opz) => { for (let n = 0; ; n++) try { return await createImageBitmap(blob, opz); } catch (e) { if (n > 2) throw e; await new Promise((r) => setTimeout(r, 120 * (n + 1))); } };
(function () {
  "use strict";
  const HEAD = "#version 300 es\nprecision highp float;precision highp int;precision highp sampler2DShadow;\n";
  const NOI = `float h1(float p){p=fract(p*.1031);p*=p+33.33;p*=p+p;return fract(p);}
float h2(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec2 h22(vec2 p){vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);return fract((q.xx+q.yz)*q.zy);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h2(i),h2(i+vec2(1,0)),f.x),mix(h2(i+vec2(0,1)),h2(i+vec2(1,1)),f.x),f.y);}
float fb(vec2 p){return vn(p)*.5+vn(p*2.03+7.1)*.25+vn(p*4.1+3.7)*.125+vn(p*8.3+1.3)*.0625;}
`;
  /* --- rumore, luce, cielo: comuni a tutti --- */
  const COM = `
uniform vec3 uSun,uSunC,uZen,uHor,uAnt,uAmb,uCam;uniform float uT,uNight,uLamp,uLit,uShop,uFlood,uSnow,uWet,uFogD,uCloud,uCheap,uPlane,uMir,uGl;
uniform vec4 uLp[14];uniform int uLn;uniform sampler2DShadow uSh;uniform mat4 uSM,uSM2;uniform float uShOn;uniform vec2 uShB;
${NOI}const vec3 WARM=vec3(1.,.63,.31),GLW=vec3(.86,.67,.5);
float aas(float x,float w){return clamp(x/w+.5,0.,1.);}
vec3 sky(vec3 d){float z=max(d.z,0.);vec2 s=normalize(uSun.xy+1e-5),h=normalize(d.xy+1e-5);float k=dot(s,h)*.5+.5;vec3 hz=mix(uAnt,uHor,k*k*k);vec3 c=mix(hz,uZen,1.-exp(-z*3.4));c+=uHor*.55*pow(k,8.)*exp(-z*7.);c+=GLW*uGl*(.03*exp(-z*6.)+.05*uCloud*exp(-z*2.2));return c;}
vec3 fog(vec3 c,vec3 P){float d=length(P);vec3 r=P/max(d,.01);float f=1.-exp(-pow(d*uFogD,1.25));vec3 a=sky(vec3(r.xy,abs(r.z)*.35+.02));return mix(c,a+GLW*uGl*.02,f);}
float sh5(vec3 s,vec2 e){float a=texture(uSh,s);a+=texture(uSh,s+vec3(e.x,e.y*.4,0.));a+=texture(uSh,s+vec3(-e.x*.4,e.y,0.));a+=texture(uSh,s+vec3(-e.x,-e.y*.4,0.));a+=texture(uSh,s+vec3(e.x*.4,-e.y,0.));return a*.2;}
float shade(vec3 P,vec3 N){if(uShOn<.5)return 1.;vec2 e=vec2(1./4096.,1./2048.);vec3 q=(uSM*vec4(P+N*.07,1.)).xyz*.5+.5;if(q.x>.004&&q.x<.996&&q.y>.004&&q.y<.996)return sh5(vec3(q.x*.5,q.y,q.z-uShB.x),e*1.7);q=(uSM2*vec4(P+N*.45,1.)).xyz*.5+.5;if(q.x<.004||q.x>.996||q.y<.004||q.y>.996)return 1.;return sh5(vec3(q.x*.5+.5,q.y,q.z-uShB.y),e);}
/* la luce dentro un tram: neon caldi la sera, di giorno quella che entra dai finestrini */
vec3 bordo(float k){return vec3(.98,.93,.85)*(.13+.56*uNight)*k+uAmb*.3;}
vec3 lamps(vec3 P,vec3 N,float wrap){vec3 c=vec3(0.);for(int i=0;i<14;i++){if(i>=uLn)break;vec3 d=uLp[i].xyz-P;float r=dot(d,d)+.6;float l=inversesqrt(r);c+=WARM*uLp[i].w*max((dot(N,d)*l+wrap)/(1.+wrap),0.)/r;}return c;}
vec3 bump(vec3 N,vec3 P,float h){vec3 a=dFdx(P),b=dFdy(P);float x=dFdx(h),y=dFdy(h);vec3 r=cross(b,N),t=cross(N,a);float d=dot(a,r);vec3 g=sign(d)*(x*r+y*t);return normalize(abs(d)*N-g+1e-7*N);}
`;
  /* superfici fotografate (materiali.webp): colore rispetto alla media, 1 = medio, e rilievo; «due» mescola a macchie due campioni girati, così la ripetizione si perde */
  const FOTO = `uniform mediump sampler2DArray uMt;uniform float uMo;
vec4 foto(vec2 p,float k){vec4 t=texture(uMt,vec3(p,k));return vec4(t.rgb*t.rgb*4.,t.a);}
vec4 fotg(vec2 p,float k,vec2 a,vec2 b){vec4 t=textureGrad(uMt,vec3(p,k),a,b);return vec4(t.rgb*t.rgb*4.,t.a);}
vec4 due(vec2 p,float k,float b){vec2 q=vec2(p.x*.8+p.y*.6,p.y*.8-p.x*.6)*.77+.37;return mix(foto(p,k),foto(q,k),smoothstep(.36,.64,b));}
`;
  /* nuvole: basse, medie, alte; ognuna con la sua copertura vera e spinta dal vento vero */
  const CLO = `uniform vec4 uCl,uCo;uniform vec2 uCw;
float lowc(vec2 p){float w=vn(p*.9+5.),n=fb(p*1.15+w*.7),t=mix(.68,.14,uCl.x);return smoothstep(t,t+.2,n)*smoothstep(.02,.12,uCl.x);}
vec2 loP(vec3 d){return d.xy/(max(d.z,0.)+.13)*1.25+uCo.xy;}
float midc(vec3 d){if(uCl.y<.03)return 0.;vec2 p=d.xy/(max(d.z,0.)+.16)*3.1+uCo.xy*.6;float n=fb(p)+.16*(vn(p*vec2(4.2,5.8))-.5),t=mix(.66,.12,uCl.y);return smoothstep(t,t+.24,n)*.86;}
float higc(vec3 d){if(uCl.z<.03)return 0.;vec2 p=d.xy/(max(d.z,0.)+.2)*1.7+uCo.zw,a=normalize(uCw+1e-4);p=vec2(dot(p,a)*.32,dot(p,vec2(-a.y,a.x))*2.1+.7*vn(p*.8));float n=fb(p*1.3+2.),t=mix(.62,.1,uCl.z);return smoothstep(t,t+.42,n)*.6;}
float veil(vec3 d){float h=smoothstep(.0,.09,d.z);return 1.-(1.-lowc(loP(d))*h)*(1.-midc(d)*h)*(1.-higc(d)*h);}
`;
  /* specchio: nel giro del riflesso il mondo è capovolto sotto il piano della strada */
  const MIR = `float mir(inout vec3 p){float o=p.z;if(uMir>.5)p.z=2.*uPlane-p.z;return uMir>.5?o-uPlane-.03:1.;}`;

  /* ================= facciate ================= */
  const CITY_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uQ,uMir,uPlane;layout(location=0)in vec4 a;layout(location=1)in vec4 n;layout(location=2)in vec4 c;layout(location=3)in vec4 h;
invariant gl_Position;out vec3 vP,vN,vC;out vec4 vU;out float vClip;flat out float vK,vS,vW;out float vV;` + MIR + `
void main(){vec3 p=a.xyz*uQ+uOff;vP=p;vClip=mir(p);vN=n.xyz;vC=c.rgb*c.rgb;vS=c.a*255.;vK=n.w*127.;vU=vec4(a.w,h.xyz)*uQ;vW=h.w;vV=h.w*.01;gl_Position=VP*vec4(p,1.);}`;
  const STANZA = `/* stanza dietro il vetro: si calcola dove cade lo sguardo su pareti, soffitto e pavimento */
vec3 room(vec2 p,vec3 d,vec3 s,float r,float on,vec3 tint){vec3 oo=vec3(p,0.),iv=1./(d+vec3(1e-4)),t=max(-oo*iv,(s-oo)*iv);float k=min(t.x,min(t.y,t.z));vec3 h=oo+d*k;
 vec3 wall=mix(vec3(.62,.52,.38),mix(vec3(.45,.52,.5),vec3(.66,.42,.34),h1(r*91.)),h1(r*17.)),c;
 if(k==t.z){c=wall;vec2 q=h.xy/s.xy;vec2 f=vec2(.18+.4*h1(r*7.),.45);float e=step(abs(q.x-f.x-.12),.12)*step(abs(q.y-f.y-.12),.13);c=mix(c,vec3(.12,.1,.08)+.3*vec3(h1(r*3.),h1(r*5.),h1(r*9.)),e);float sh=step(.62,q.x)*step(q.y,.66);if(h1(r*29.)>.5)c=mix(c,vec3(.17,.1,.06)*(0.5+h2(floor(vec2(h.x*9.,h.y*3.)))*1.3),sh);}
 else if(k==t.x)c=wall*.86;else c=d.y<0.?vec3(.2,.12,.07):vec3(.75,.7,.62);
 vec3 L=vec3(s.x*.5,s.y-.5,s.z*.42);float dl=dot(h-L,h-L);vec3 e=c*tint*(.16+1.5/(.7+dl))*on;vec3 w=L-oo;float b=dot(w,d)/dot(d,d);float m=length(w-d*b);e+=tint*on*.055/(m*m+.012)*step(0.,b);return e+c*uAmb*.05;}
vec3 env(vec3 R){vec3 s=sky(R);float b=smoothstep(.6,.25,R.z);vec2 q=vec2(atan(R.y,R.x)*11.,R.z*7.),f=abs(fract(q)-.5);float w=step(1.-uLit*.42,h2(floor(q)))*smoothstep(.27,.22,f.x)*smoothstep(.36,.31,f.y)*(.35+.65*smoothstep(.012,.03,f.x))*(.35+.65*smoothstep(.01,.025,abs(fract(q.y)-.66)))*(.55+.45*h2(floor(q)+9.));return mix(s,uAmb*vec3(.42,.38,.33)+WARM*(w*.13+.03*uLamp*exp(-max(R.z,0.)*4.))*uNight,b);}
/* che cosa c'è in vetrina: manichini, scaffali, un caffè, regali */
vec4 shopd(vec2 p,float r,float bw,float px){float t=floor(h1(r*17.3)*3.4),a=0.;vec3 c=vec3(0.);float w=max(px*1.5,.006);
 if(t<1.){for(int i=0;i<2;i++){float f=float(i);vec2 q=p-vec2((f-.5)*1.12+(h1(r*9.+f)-.5)*.24,.52);q/=.98+.08*h1(r*3.+f);float hd=(length((q-vec2(0.,1.61))/vec2(.082,.118))-1.)*.09,nk=max(abs(q.x)-.04,abs(q.y-1.47)-.07),w1=q.y>1.26?mix(.205,.07,smoothstep(1.3,1.47,q.y)):q.y>.96?mix(.125,.205,smoothstep(.96,1.26,q.y)):mix(.23,.125,smoothstep(.52,.96,q.y));float bd=max(abs(q.x+.02*sin(q.y*9.))-w1,max(q.y-1.45,.5-q.y)),ar=max(abs(abs(q.x)-.235+.05*smoothstep(1.,1.4,q.y))-.04,abs(q.y-1.05)-.33),lg=max(abs(abs(q.x)-.07)-.042,max(q.y-.52,-q.y));float b1=aas(-min(bd,ar),w),s1=aas(-min(min(hd,nk),lg),w);vec3 k=mix(mix(vec3(.05,.05,.06),vec3(.3,.05,.05),step(.6,h1(r*5.+f))),mix(vec3(.38,.3,.2),vec3(.07,.12,.2),h1(r*8.+f)),step(.4,h1(r*13.+f)));k*=(.35+.85*sqrt(max(0.,1.-pow(q.x/(w1+.02),2.)*.8)))*(1.+.12*sin(q.x*70.+q.y*6.)*smoothstep(1.2,.7,q.y));c=mix(c,vec3(.55,.48,.42),s1*(1.-a));c=mix(c,k,b1);a=max(a,max(b1,s1));}}
 else if(t<2.){float y=p.y-.62,row=floor(y/.44),yy=y-row*.44;if(row>=0.&&row<4.){float n=.09+.07*h1(row*3.+r*7.),ix=floor(p.x/n),k=h2(vec2(ix,row+r*31.)),hh=.12+.22*h2(vec2(ix+5.,row+r*17.));float bt=aas(min(hh-yy,n*(.36+.1*k)-abs(fract(p.x/n)-.5)*n),w)*step(.12,k);vec3 k2=mix(vec3(.05,.09,.05),mix(vec3(.34,.13,.05),vec3(.5,.42,.28),h1(k*37.)),step(.35,h1(k*11.)));c=k2*(.6+.7*smoothstep(-.4,.3,fract(p.x/n)-.5));a=bt;float sh=aas(.018-abs(yy-.0),w);c=mix(c,vec3(.24,.15,.08),sh);a=max(a,sh);}}
 else if(t<3.){float tb=max(abs(p.x-.3)-.36,abs(p.y-.98)-.022),lg=max(abs(p.x-.3)-.022,max(p.y-.98,.45-p.y)),cb=max(abs(abs(p.x-.3)-.62)-.19,abs(p.y-1.12)-.2),cl=max(abs(abs(p.x-.3)-.62)-.2,abs(p.y-.7)-.03);float q=aas(-min(min(tb,lg),min(cb,cl)),w);c=vec3(.13,.07,.04);a=q;vec2 e=p-vec2(.3,1.03);float cd=aas(.035-length(e),w);c=mix(c,vec3(2.6,1.5,.6),cd);a=max(a,cd);vec2 l=vec2(abs(p.x)-.7,p.y-2.35);float lp=aas(.11-length(l*vec2(1.,1.2)),w);c=mix(c,vec3(2.4,1.7,.9),lp);a=max(a,lp);a=max(a,aas(.007-abs(l.x),w)*step(0.,l.y)*.8);}
 else{for(int i=0;i<4;i++){float f=float(i);vec2 s=vec2(.15+.13*h1(r*3.+f),.13+.16*h1(r*7.+f)),q=p-vec2((f-1.5)*.52+.1*h1(f+r),.55+s.y);float b=max(abs(q.x)-s.x,abs(q.y)-s.y),k=aas(-b,w);vec3 g=mix(vec3(.35,.05,.05),mix(vec3(.05,.2,.12),vec3(.55,.42,.2),h1(r*19.+f*3.)),step(.45,h1(r*23.+f)));g=mix(g,vec3(.7,.55,.25),aas(.02-min(abs(q.x),abs(q.y)),w));c=mix(c,g,k);a=max(a,k);}vec2 q=p-vec2(0.,1.35);float tr=max(abs(q.x)-.5*(1.-(q.y+.45)/1.35),max(-.45-q.y,q.y-.9)),k=aas(-tr-.05*abs(sin(q.y*16.)),w);c=mix(c,vec3(.02,.075,.035)*(.6+.9*h2(floor(q*28.))),k);a=max(a,k);float g=step(.86,h2(floor(q*13.)+r))*k*smoothstep(.45,.1,length(fract(q*13.)-.5));c+=vec3(2.6,1.6,.7)*g;}
 return vec4(c,a);}
`;
  const CITY_F = HEAD + COM + FOTO + `uniform float uFar,uCut,uPlain,uDi;in vec3 vP,vN,vC;in vec4 vU;in float vClip;flat in float vK,vS,vW;in float vV;out vec4 o;
`+STANZA+`void main(){if(vClip<0.)discard;vec3 P=vP,V=normalize(-P),N=normalize(vN),al=vC,em=vec3(0.),W=P+uCam;if(dot(N,V)<0.)N=-N;if(uFar>.5&&dot(P.xy,P.xy)<uCut*uCut)discard;float D=length(P),seed=floor(vS+.5),rough=1.,ao=1.;float hh=0.;bool front=true;
 int K=int(vK+.5);float snowE=0.,alpha=1.;
 if(K==2&&uPlain>.5){ /* ferro chiodato e pietra dei ponti */
  bool st0=al.r>al.g*1.02;vec3 T=vec3(N.y,-N.x,0.);float u=dot(W,length(T)>.1?normalize(T):vec3(1.,0.,0.)),v=W.z;float px=max(fwidth(u),fwidth(v))+1e-4,det=1.-smoothstep(.02,.12,px);al*=.82+.3*fb(vec2(u*.8,v*.5));
  if(st0){vec2 q=vec2(u/1.4+.5*mod(floor(v/.6),2.),v/.6),f=fract(q);float g=min(smoothstep(0.,.03,f.x)*smoothstep(1.,.97,f.x),smoothstep(0.,.06,f.y)*smoothstep(1.,.94,f.y));al*=mix(.95,.8+.3*h2(floor(q)),1.-smoothstep(.14,.45,px))*mix(1.,.6+.4*g,det);hh=g*.02;}else{al*=.62;vec2 q=abs(fract(vec2(u,v)/.24)-.5);hh=smoothstep(.17,.1,length(q))*.012;}
  N=bump(N,P,hh*det);snowE=smoothstep(.5,.8,N.z);em+=al*vec3(1.1,.78,.45)*uFlood*(st0?.8:.34)*(.4+.6*smoothstep(30.,0.,vU.y))*(.45+.55*max(dot(N,normalize(-V+vec3(0.,0.,.4))),0.));
 }else if(K==0||K==2){
  bool fa=uFar>.5;float u=vU.x,hb=vU.y,H=vU.z,L=K==0&&!fa?vU.w:9999.;int vw=K==0&&!fa?int(vW+.5):0,fl=K==0&&!fa?vw&15:H>11.?7:3,cs=vw>>12;float wid=K==0&&!fa?float((vw>>4)&255):seed;
  /* stile: 0 ottocento, 1 moderno, 2 casa bassa, 3 palazzo, 6 mattoni anni Trenta */
  bool st=(fl&1)==1,op=(fl&2)==2,neg=(fl&8)==8,mo=cs==1||cs==6,pal=cs==3,lm=K==2||pal,big=(fl&4)==4||lm,ric=st&&!mo&&(big||cs==2);
  vec3 T=vec3(N.y,-N.x,0.);float px=max(fwidth(u),fwidth(hb))+1e-4;float det=1.-smoothstep(.025,.11,px),mid=1.-smoothstep(.12,.5,px);
  int sty=K==2?1:int(mod(seed,5.));float bw=lm?3.4:mo?3.2:2.9,g0=lm?5.4:mo?3.6:big?4.6:(H>6.?3.5:max(2.4,H-.5)),rh=H-g0-(mo?.7:.9),nf=pal?max(1.,floor(rh/4.9+.3)):lm?max(1.,floor(rh/5.2)):mo?max(1.,floor(rh/3.05+.5)):big?max(1.,floor((H-5.5)/4.05+.5)):max(0.,floor(rh/3.+.352)),fh=nf>0.?rh/nf:3.;
  float q=u/bw,i=floor(q),x=(fract(q)-.5)*bw,rb=h2(vec2(i,wid)+seed*3.1);bool gf=hb<g0;float k=gf?-1.:floor((hb-g0)/fh),y=gf?hb:hb-g0-k*fh;bool upz=!gf&&k<nf&&k>=0.;
  /* intonaco: macchie, colature, qualche rattoppo che scopre i mattoni */
  float st1=fb(vec2(u*.33+seed*7.,hb*.16)),gr=fb(vec2(u*2.1,hb*2.3)+seed);al*=.8+.34*st1;al*=.93+.14*gr;al=mix(al,al*vec3(.58,.52,.46),smoothstep(1.6,0.,hb)*.55*(.5+st1));al*=1.-uWet*(.1+(lm?.14:.26)*smoothstep(1.3+st1,.1,hb)+(lm?.03:.06)*smoothstep(.48,.66,fb(vec2(u*.9,hb*.12)+seed)));
  float old=step(.93,h1(seed*1.3))*(cs==0?1.:0.);bool mat=(sty==4&&big&&!gf&&!lm&&!mo)||(cs==6&&!(gf&&hb<.9));float bare=smoothstep(.69,.715,fb(vec2(u*.55,hb*.5)+seed*11.))*old*det;vec2 bq=vec2(u/.27+.5*mod(floor(hb/.085),2.),hb/.085),bf=fract(bq);float br=step(.06,bf.x)*step(.14,bf.y);vec3 brick=mix(vec3(.32,.27,.22),vec3(.3,.11,.06)*(.7+.6*h2(floor(bq))),br);bool fo=uMo>.5&&px<.4;vec2 uq=vec2(u,hb);if(fo){vec4 fb1=foto(uq/1.4,8.);brick=vec3(.25,.112,.072)*fb1.rgb;br=fb1.a*2.;vec4 fi=h1(seed*2.9)>.45&&!lm?due(uq/2.,5.,vn(uq*.23+seed)):due(uq/3.,6.,vn(uq*.31+seed));al*=mix(vec3(1.),fi.rgb,mo?.6:.9);hh+=(fi.a-.5)*(mo?.003:.007);}if(mat)al=mix(al,mix(brick,vec3(.25,.11,.07),1.-det)*(cs==6?vec3(.86,.8,.8):vec3(1.)),.92);else al=mix(al,brick,bare);hh+=(mat?br*.006:0.)*det+bare*(-.02+br*.006);
  vec3 trim=mix(vC*1.25,vec3(.74,.68,.56),.55);float tm=0.;bool narrow=L<1.95;
  float a=.58,y0=.92,y1=2.95;if(lm){a=.72;y0=.9;y1=pal?min(4.,fh-.85):4.1;}else if(mo){a=cs==6?.74:sty<2?1.42:sty==2?1.02:.82;y0=.88;y1=fh-.42;}else if(!big||!st){a=.55;y0=.9;y1=min(2.3,fh-.55);}else{a=sty==2?.68:sty==1?.6:.56;y1=min(k<.5?3.0:2.85,fh-.52);if(k==nf-1.)y1-=.22;}
  bool arch=(sty==1&&ric&&big&&!pal)||(K==2&&seed>8.)||(pal&&(sty==1||sty==3)&&k<.5);int what=0; /* 1 finestra 2 vetrina 3 portone */
  if(gf&&!narrow){what=0;float mb=floor(L/bw*.5+.02);bool gate=op&&(K==0&&!fa?i==mb&&L>5.:mod(i,5.)==2.);
   if(mo&&big&&(gate||(st&&!neg&&h1(seed*2.7+3.)<.42))){what=2;a=1.42;y0=gate?.06:.36;y1=2.98;arch=false;}
   else if(gate){what=3;a=pal?1.2:.95;y0=0.;y1=pal?4.3:3.25;arch=true;}
   else if(st&&!neg&&!lm&&big&&h1(seed*2.7+3.)<.26){what=2;a=1.22;y0=.45;y1=3.05;arch=false;}
   else if(H>5.||!big){what=1;a=pal?.72:min(a,.56);y0=1.25;y1=pal?4.2:min(3.2,g0-.7);}
   else what=1;}
  else if(upz&&!narrow)what=1;
  if(what==1&&fh<2.2&&!gf)what=0;if(what==1&&!op&&!st&&h1(rb*7.)<.3)what=0;
  float top=arch?y1-a:y1;vec2 bd=vec2(abs(x)-a,max(y0-y,y-top));float dw=max(bd.x,bd.y);if(arch&&y>top)dw=length(vec2(x,(y-top)))-a;float ins=what>0?1.-smoothstep(-px,px,dw):0.;
  if(what>0&&K==0&&!mo){ /* cornici, davanzali, timpani */
   float bandw=what==3?.24:.17,fr=aas(bandw-dw,max(px*2.4,.014))*(1.-ins);if(ric&&(sty!=3||pal)||what==3){tm=max(tm,fr);hh+=fr*.05;}
   if(what==1){float w2=max(px*2.4,.012);float si=aas(a+.2-abs(x),w2)*aas(.11-abs(y-y0+.12),w2);tm=max(tm,si);hh+=si*.09;snowE=max(snowE,si*step(y0-.1,y));float li=aas(a+.26-abs(x),w2)*aas(.085-abs(y-y1-.24),w2)*(ric&&!arch?1.:0.);tm=max(tm,li);hh+=li*.1;snowE=max(snowE,li*step(y1+.25,y));al*=1.-.28*smoothstep(.8,0.,y0-y)*step(y,y0-.1)*step(abs(x),a+.1)*fb(vec2(u*9.,hb*.7));
    if(ric&&big&&k==0.&&!arch&&(sty==0||sty==3||pal)){float yy=y-y1-.33,pk=mod(i,2.)<.5?.46*(1.-abs(x)/(a+.32)):sqrt(max(0.,1.-pow(x/(a+.32),2.)))*.36;float pe=aas(yy,w2)*aas(pk-yy,w2)*aas(a+.32-abs(x),w2);tm=max(tm,pe);hh+=pe*(.06+.05*smoothstep(pk-.13,pk-.05,yy));}}}
  float fld=0.;if(lm){float w2=max(px*2.4,.03),pl=aas(.34-(bw*.5-abs(x)),w2),sc=gf?0.:aas(.2-abs(y-.05),w2),tc=aas(H-hb,w2)*aas(hb-H+1.1,w2),de=aas((abs(fract(u/.9)-.5)-.2)*.9,w2)*aas(.2-abs(H-hb-.75),w2),bs=aas(1.1-hb,w2);hh+=pl*.16+sc*.14+tc*.22+de*.14+bs*.2;tm=max(tm,max(sc,tc)*.6);if(pal)al*=1.24;al*=mix(1.,(pal?.9:.8)+(pal?.1:.2)*pl,mid);vec2 bl=vec2(u/1.3+.5*mod(floor(hb/.62),2.),hb/.62),bk=fract(bl);al*=mix(1.,(pal?.94+.09*h2(floor(bl)):.86+.22*h2(floor(bl)))*(.8+.2*min(smoothstep(0.,.05,bk.x),smoothstep(0.,.08,bk.y))),det);
   fld=uFlood*(.1+.62*exp(-hb/17.)+.34*exp(-max(y,0.)/1.5)*(gf?.4:1.))*mix(.8,.62+.38*cos(u*.924),mid)*(pal?.4:1.);}
  if(!lm&&!fa){float w2=max(px*2.4,.014),zo=aas(.62+.1*h1(seed*4.7)-hb,w2)*(what==3||what==2?1.-step(abs(x),a+.02):1.);al=mix(al,mix(vec3(.2,.195,.185),vec3(.29,.265,.23),h1(seed*3.9))*(.72+.4*gr),zo*(mo?.55:.85));if(hb<.02&&fo){vec4 cj=foto(uq/2.6,7.);al=mix(al,vec3(.33,.305,.265)*mix(vec3(1.),min(cj.rgb,vec3(1.15)),.75),smoothstep(.02,-.06,hb));hh+=(cj.a-.5)*.011;}hh+=zo*.045;
   if(cs==2&&st){float sc=(nf>0.?aas(.1-abs(hb-g0),w2):0.);tm=max(tm,sc);hh+=sc*.05;float qe=min(u,L-u),qo=aas(.3+.12*mod(floor(hb/.4),2.)-qe,w2)*step(.62,hb)*(L<900.?1.:0.);tm=max(tm,qo*.55);hh+=qo*.02;}}
  if(mo){float w2=max(px*2.4,.012);
   if(cs==1&&sty<2&&!gf&&upz){float bn=aas(y-y0,w2)*aas(y1-y,w2);al=mix(al,al*vec3(.5,.51,.54),bn*.85);hh-=bn*.05;}
   if(cs==1&&sty==3&&nf>4.){float jx=bw*.5-abs(x),jy=gf?9.:min(y,fh-y);al*=1.-.5*aas(.012-min(jx,jy),w2)*det;}
   if(what==1){float si=aas(a+.05-abs(x),w2)*aas(.028-abs(y-y0+.03),w2);al=mix(al,vec3(.34,.35,.36),si);hh+=si*.04;snowE=max(snowE,si);if(cs==6){float fr=aas(.09-dw,w2)*(1.-ins);al=mix(al,vec3(.6,.57,.5),fr);hh+=fr*.03;}}}
  if(!lm&&big&&st&&!mo){float gq=hb/.44,jr=floor(gq);if(gf&&what!=2&&(sty<2||sty==3)){float gx=(u+.5*mod(jr,2.)*.98)/.98;float gv=min(smoothstep(0.,.07,fract(gq))*smoothstep(1.,.93,fract(gq)),smoothstep(0.,.03,fract(gx))*smoothstep(1.,.97,fract(gx)));hh+=.03*gv*(1.-ins);al*=mix(1.,.62+.38*gv,det);}
   float qd=min(u,L-u),qw=.42+.2*mod(floor(hb/.5),2.);if(L<900.&&!gf&&sty!=2&&sty!=4){float qo=aas(qw-qd,max(px*2.4,.02))*smoothstep(0.,.05+px,fract(hb/.5));tm=max(tm,qo*.7);hh+=qo*.035;}
   if((sty==3)&&!gf){float pl=smoothstep(.24+px,.24-px,bw*.5-abs(x));tm=max(tm,pl*.8);hh+=pl*.07;}
   if((sty==0||sty==2)&&!gf&&k>0.){float sc=smoothstep(.13,.11,y);tm=max(tm,sc);hh+=sc*.06;}
   float fz=H-hb;if(fz<1.05&&fz>.2){tm=max(tm,.6);float de=aas((abs(fract(u/.36)-.5)-.2)*.36,max(px*2.4,.02))*aas(.15-abs(fz-.57),max(px*2.4,.02));hh+=de*.09;}
   float pd=abs(qd-.2);if(L<900.&&!gf&&h1(wid+seed)<.6&&u<L*.5){float pp=smoothstep(.06,.04,pd);al=mix(al,vec3(.12,.13,.13),pp*.9);hh+=pp*.05;}}
  al=mix(al,trim*(.82+.3*st1),clamp(tm,0.,1.)*mix(.35,.9,mid));ao=mix(op||st?.5:.32,1.,smoothstep(0.,15.,hb));
  vec3 Nb=bump(N,P,hh*det);
  /* apertura: profondità vera, infissi, vetro, stanza o vetrina */
  if(ins>.001){float dp=what==3?.4:what==2?.16:.22;vec3 v=vec3(dot(V,T),V.z,max(dot(V,N),.04));vec2 p2=vec2(x,y)-v.xy/v.z*dp;float topp=top;vec2 e2=vec2(abs(p2.x)-a,max(y0-p2.y,p2.y-topp));float d2=max(e2.x,e2.y);if(arch&&p2.y>topp)d2=length(vec2(p2.x,p2.y-topp))-a;
   vec3 c,e=vec3(0.);float gl=0.;if(det<=0.)d2=min(d2,-.2);
   if(d2>0.){c=trim*.62*(p2.y>topp?.45:1.)*(p2.y<y0?1.5:1.);if(p2.y<y0)c=mix(c,vec3(.85,.9,.96),uSnow*.8);}
   else if(what==3){float pn=.45;vec2 g=vec2(abs(abs(p2.x)-pn),0.);vec3 wood=mix(vec3(.05,.085,.06),vec3(.11,.055,.03),step(.45,h1(seed*5.)));if(h1(seed*9.)>.8)wood=vec3(.045,.06,.1);float tz=step(2.45,p2.y);if(tz>.5){float ra=abs(fract(atan(p2.x,p2.y-2.4)*2.8)-.5);gl=step(.09,ra)*step(d2,-.09);c=wood;e+=WARM*gl*.55*uNight;}
     else{vec2 pf=vec2(abs(p2.x)-.45,mod(p2.y-.12,1.12)-.56);float pnl=max(abs(pf.x)-.3,abs(pf.y)-.42);float rz=smoothstep(.0,.03,abs(pnl));c=wood*(.55+.5*rz)*(pnl<0.?1.15:1.);c*=.5+.5*smoothstep(.0,.02,abs(p2.x));c*=.8+.4*fb(p2*vec2(16.,2.));float kn=length(vec2(abs(p2.x)-.1,p2.y-1.15));c=mix(c,vec3(.7,.5,.2),step(kn,.045));}}
   else{float ty=what==2?2.55:mix(y0,y1,.68),fw=what==2?.05:.06;float f1=smoothstep(-fw-px,-fw+px,d2);float mu=what==2?min(abs(p2.x-.42),abs(p2.x+.42)):abs(p2.x);if(what==2&&h1(rb*3.)>.5)mu=9.;f1=max(f1,smoothstep(.035+px,.035-px,mu)*(what==2?.8:1.));f1=max(f1,smoothstep(.035+px,.035-px,abs(p2.y-ty)));
     vec3 fc=what==2?mix(vec3(.05,.05,.055),vec3(.13,.055,.03),step(.6,h1(seed*4.))):mix(vec3(.62,.6,.55),vec3(.17,.09,.05),step(.55,h1(seed*6.)));c=fc;gl=1.-f1;
     if(gl>.01){float r1=h2(vec2(i*1.7+k*13.,seed+wid*5.)),sw=floor(uT/70.+r1*40.),r2=h2(vec2(r1*99.,sw*.0+1.)),lv=what==2?step(h1(seed*3.3+i),uShop*.4):step(h2(vec2(r1*77.,floor(uT/240.+r1*9.))),lm?uLit*.45:uLit);float r3=h1(r1*313.);
       vec3 tint=what==2?mix(vec3(1.,.78,.5),vec3(.95,.97,1.),step(.72,r3)):mix(vec3(1.,.62,.28),vec3(1.,.82,.58),r3);if(what==1&&r3>.93)tint=vec3(.45,.6,1.)*(.6+.4*vn(vec2(uT*3.,r1*50.)));
       vec3 di=vec3(-v.xy,v.z);vec3 sz=what==2?vec3(bw,3.4,5.):vec3(bw*1.25,fh-.4,4.);vec2 pr=vec2(p2.x+sz.x*.5,p2.y-(what==2?0.:0.));vec3 rm;
       float far=1.-mid;if(uCheap>.5)far=1.;rm=far>.99?tint*lv*.36:mix(room(clamp(pr,vec2(.02),sz.xy-.02),di,sz,r1,lv*(what==2?1.05:.8),tint)*(what==2?mix(vec3(1.),vec3(.5,.46,.42),step(.4,h1(r1*61.))):vec3(1.)),tint*lv*.36,far);
       if(what==2&&mid>.02){vec2 pd=p2+di.xy/di.z*.5;vec4 g=shopd(pd,r1,bw,px);float top2=smoothstep(3.6,1.2,pd.y)*.55+.45;rm=mix(rm*.8,g.rgb*tint*(lv*(.95*top2)+.03)+g.rgb*uAmb*.25,g.a*mid);float pb=aas(.5-pd.y,px*2.);rm=mix(rm,mix(vec3(.16,.09,.05),vec3(.3,.28,.25),h1(seed*7.))*tint*(lv*.5+.02),pb*mid);}
       else{float cu=h1(r1*51.),fo=.72+.28*sin((p2.x+r1)*46.)*mid;float side=smoothstep(a*.42,a*.62,abs(p2.x));vec3 cl=mix(vec3(.9,.82,.68),mix(vec3(.6,.25,.18),vec3(.5,.55,.42),h1(r1*5.)),step(.62,h1(r1*8.)))*fo;vec3 cg=cl*(tint*lv*.62+uAmb*.16);if(cu<.42)rm=mix(rm,cg,.62+.3*side);else if(cu<.76)rm=mix(rm,cg,side*.94);if(h1(r1*23.)<.2){float bl=y1-(y1-y0)*(.25+.6*h1(r1*41.));rm=mix(rm,vec3(.42,.4,.35)*(.7+.3*smoothstep(.1,.3,fract(p2.y*16.)))*(uAmb*.6+tint*lv*.1),step(bl,p2.y));}}
       /* lucine di Natale alla finestra */
       if(what==1&&h1(r1*67.)<.13*uNight){float bx=min(min(a-abs(p2.x),p2.y-y0),1.);vec2 lc=vec2(floor(p2.x*7.)+floor(p2.y*7.)*3.,r1*9.);float dd=length(fract(p2*7.)-.5);float b=step(bx,.16)*smoothstep(.36,.1,dd)*(.45+.55*sin(uT*2.+h2(lc)*30.));rm+=mix(vec3(1.,.7,.3),h2(lc)>.6?vec3(1.,.2,.15):vec3(.3,.8,.45),step(.45,h1(r1*71.)))*b*2.2*mid;}
       e+=rm*gl;vec3 R=reflect(-V,N);float F=.05+.95*pow(1.-clamp(dot(V,N),0.,1.),5.);e+=env(R)*(F*.9+.05)*gl;c*=1.-gl;}}
   vec3 li=uAmb*(.55*ao)+uSunC*shade(P,N)*max(dot(N,uSun),0.)*.8+lamps(P,N,.25);c=c*li+e;
   vec3 L0=al*(uAmb*ao+uSunC*shade(P,N)*max(dot(Nb,uSun),0.)+lamps(P,Nb,.12));if(lm)L0+=al*vec3(1.15,.74,.36)*fld*.5;o=vec4(fog(mix(L0,c,ins),P),1.);return;}
  N=Nb;
  /* festoni di lampadine lungo il marcapiano */
  if(st&&big&&!lm&&h1(seed*8.8)<.22){float gy=hb-g0-.02+.12*abs(sin(u*1.08));float b=smoothstep(.07,.02,length(vec2((fract(u/.3)-.5)*.3,gy)));em+=vec3(1.,.72,.36)*(b*3.*det+(1.-det)*smoothstep(.2,.0,abs(gy))*.5)*uNight*(.7+.3*sin(uT*1.7+floor(u/.3)*2.4));}
  if(lm)em+=al*vec3(1.15,.74,.36)*fld*(.35+1.1*max(dot(N,normalize(normalize(vN)*.75-vec3(0.,0.,.66))),0.));
 }else if(K==9){ /* muro di sponda: conci di pietra, alghe vicino all'acqua */
  float u=vU.x,hb=vU.y;vec2 q=vec2(u/1.15+.5*mod(floor(hb/.48),2.),hb/.48),f=fract(q);float px=fwidth(hb)+1e-4,det=1.-smoothstep(.03,.2,px);float g=min(smoothstep(0.,.03,f.x)*smoothstep(1.,.97,f.x),smoothstep(0.,.07,f.y)*smoothstep(1.,.93,f.y));al=vC*(.7+.5*h2(floor(q)))*(.75+.4*fb(vec2(u*.8,hb*2.)))*mix(1.,.5+.5*g,det);if(uMo>.5){vec4 fs=foto(vec2(u,hb)/2.6,12.);al*=fs.rgb;g+=fs.a*.9*g;}al=mix(al,vec3(.05,.065,.035),smoothstep(1.4,.1,hb+.7*vn(vec2(u*.7,1.))));N=bump(N,P,g*.03*det);ao=mix(.55,1.,smoothstep(0.,3.,hb));snowE=smoothstep(vU.z-.14,vU.z-.02,hb);
 }else if(K==1||K==3){ /* tetti di tegole */
  float u=vU.x+W.x*step(vU.x,.001),v=vV+W.y*step(vV,.001);float px=fwidth(v)+fwidth(u);float det=1.-smoothstep(.03,.16,px);if(uMo>.5){vec4 ft=foto(vec2(u,v)/2.6,9.);al*=mix(vec3(1.),ft.rgb,.92);hh=ft.a*.04*det;}else{float row=floor(v/.28),cx=u/.2+.5*mod(row,2.);float t=smoothstep(0.,.16,fract(v/.28)),c2=abs(fract(cx)-.5);hh=(t*.03+cos(c2*3.14159)*.018)*det;al*=mix(1.,(.72+.4*h2(vec2(floor(cx),row)))*(.65+.35*t),det);}al*=.8+.35*fb(W.xy*.4);float sn=uSnow*smoothstep(.2,.62,N.z)*smoothstep(.25,.5,uSnow*.8+fb(W.xy*.55)*.7);N=bump(N,P,hh*(1.-sn));al=mix(al,vec3(.8,.86,.95),sn);
  if(K==3){al=mix(vec3(dot(al,vec3(.3,.5,.2))),al,.62)*.8;em+=al*vec3(1.1,.72,.38)*uFlood*(.05+.16*exp(-max(vU.y-14.,0.)/30.));}
 }else if(K==7){ /* ringhiere in ferro battuto */
  float u=vU.x,v=vV,px=fwidth(u)+1e-4,b=smoothstep(.014+px*.7,.014-px*.3,abs(fract(u/.115)-.5)*.115);float r=max(smoothstep(.93,.95,v),smoothstep(.08,.06,v));vec2 g=vec2(fract(u/.345)-.5,(v-.5)/.345);float ri=smoothstep(.05+px*2.,.03,abs(length(g)-.36));alpha=clamp(max(max(b,r),ri),0.,1.);alpha=mix(alpha,.42,smoothstep(.05,.12,px));if(alpha<.06)discard;al=vec3(.02,.022,.024);snowE=smoothstep(.94,.97,v);
 }else if(K==17){ /* vetrata di serra: lastre strette fra profili di ferro, piante dietro, luce calda dentro quando è buio */
  float u=vU.x,v=vU.y,px=max(fwidth(u),.002);vec2 g=vec2(abs(fract(u/.46)-.5)*.46,abs(fract(v/1.7)-.5)*1.7);float bar=max(smoothstep(.205-px,.205+px*.3,g.x),smoothstep(.825-px,.825+px*.3,g.y));bar=mix(bar,.17,smoothstep(.12,.34,px));vec2 id=floor(vec2(u/.46+.5,v/1.7+.5));
  float fo=smoothstep(.36,.74,fb(vec2(u*1.1+seed*3.,v*.8)));vec3 pl=mix(vec3(.012,.018,.012),vec3(.045,.095,.03),fo);vec3 M=normalize(N+.03*vec3(h2(id)-.5,h2(id+7.)-.5,h2(id+13.)-.5));float F=.05+.72*pow(1.-max(0.,dot(M,V)),4.);al=mix(pl*.9,vC*.62,bar);rough=.35;
  em+=(1.-bar)*(env(reflect(-V,M))*F+vec3(1.,.62,.2)*uFlood*(.16+.5*(1.-fo))*(.6+.4*h2(id+3.)));snowE=smoothstep(.75,.95,N.z)*.6;
 }else if(K==16){ /* ringhiera: bacchette ogni 12 cm e corrimano */
  float px=max(fwidth(vU.x),.001),b=abs(fract(vU.x/.12)-.5)*.12,y=vU.y-2.,p=abs(fract(vU.x/1.9)-.5)*1.9;float a=max(max(smoothstep(.012+px*.5,.012-px*.5,b),step(1.02,y)),max(step(y,.13)*step(.07,y),step(p,.03)));float lo=smoothstep(.03,.075,px);if(lo>0.){vec2 g=mod(gl_FragCoord.xy,2.);float hv=max(step(1.02,y),step(y,.13)*step(.07,y)*step(px,.3));a=mix(a,max(hv,.3+.1*(g.x+2.*g.y-1.5)*.4),lo);}if(a<.12)discard;alpha=a<.5&&lo<=0.?0.:a;if(alpha<.12)discard;al=vC*(.8+.3*vn(W.xy*9.));rough=.45;
 }else if(K==15){ /* carreggiata sopraelevata */
  float n3=vn(W.xy*61.),n1=fb(W.xy*1.3),x=abs(vU.x),px=max(fwidth(vU.x),.01),h=vU.z*.5;al=vec3(.074,.076,.082)*(.75+.5*n1)*(.8+.4*n3);float r=clamp((.07-abs(x-h+.55))/px+.5,0.,1.);if(h>2.6)r=max(r,clamp((.07-abs(vU.x))/px+.5,0.,1.)*step(fract(vU.y/9.),.42)*step(h,7.));al=mix(al,vec3(.62),r*.8);if(h<2.4)al=vec3(.2,.19,.18)*(.8+.3*n1);al*=1.-uWet*.45;rough=mix(.85,.25,uWet);snowE=1.;
 }else if(K>=10&&K<=14){ /* pietra lavorata, bronzo, colonne scanalate, capitelli, bugnato */
  float ho=1.-smoothstep(9.,40.,D);vec3 q3=W*vec3(1.,1.,1.);float mc=fb(q3.xy*.9+q3.z*.7),fi=vn(q3.xy*23.+q3.z*31.);
  if(K==11){al=mix(vec3(.05,.045,.035),vec3(.13,.2,.165),smoothstep(.35,.75,mc+.25*N.z))*(.7+.5*fi);rough=.4;em+=env(reflect(-V,N))*.06*(uAmb+.02);}
  else{al=vC*(.84+.22*mc)*(.95+.1*fi);if(uMo>.5){vec4 fs=K==14?foto(vU.xy/2.6,12.):foto((abs(N.z)>.6?W.xy:vec2(dot(W.xy,vec2(-N.y,N.x)),W.z))/3.,6.);al*=mix(vec3(1.),fs.rgb,K==14?.85:.7);hh+=(fs.a-.5)*(K==14?.03:.006);}al*=1.-.3*smoothstep(1.2,0.,vU.y)*mc;al*=1.-uWet*.14;
   if(K==12){float f=fract(vU.x*24.);hh+=-.03*pow(sin(f*3.14159),1.5);al*=mix(1.,.62+.38*smoothstep(0.,.3,min(f,1.-f)*1.8),ho);}
   if(K==13){vec2 l=vec2(vU.x*8.,vU.y*2.6);hh+=.05*abs(sin(l.x*3.14159))*(.6+.4*sin(l.y*9.));al*=mix(1.,.7+.4*abs(sin(l.x*3.14159)),ho);}
   if(K==14){vec2 b=vec2(vU.x/1.15+.5*mod(floor(vU.y/.58),2.),vU.y/.58),f=fract(b);float g=min(smoothstep(0.,.045,f.x)*smoothstep(1.,.955,f.x),smoothstep(0.,.09,f.y)*smoothstep(1.,.91,f.y));hh+=.05*g;al*=(.88+.18*h2(floor(b)))*mix(1.,.55+.45*g,ho);}
   snowE=smoothstep(.55,.85,N.z);/* 9 e 40: cavalcavia e muraglioni, che non hanno i fari dei monumenti */em+=al*vec3(1.15,.76,.4)*uFlood*(abs(vU.z-9.)<.2||abs(vU.z-40.)<.2?0.:1.)*(.16+.3*exp(-max(vU.y,0.)/14.))*(.5+.5*max(0.,-N.z*.4+.6));}
  N=bump(N,P,hh*ho);
 }else if(K==8){vec2 bq=vec2(vU.x/.27+.5*mod(floor(vV/.085),2.),vV/.085),bf=fract(bq);float br=step(.06,bf.x)*step(.14,bf.y);al=mix(vec3(.3,.25,.2),vec3(.33,.13,.07)*(.7+.6*h2(floor(bq))),br);if(N.z>.5)al=mix(al,vec3(.8,.86,.95),uSnow);}
 else if(K==5){float a2=fb(W.xy*6.);al=vec3(.1)*(.8+.4*a2);al=mix(al,vec3(.75,.8,.9),uSnow*.35*fb(W.xy*.7));}
 else{al*=.85+.3*fb(vec2(vU.x*.6+seed,vU.y*3.));al*=mix(1.,.72+.28*fb(vec2(vU.x*7.,1.)),.6);if(N.z<-.3)al*=.55;snowE=smoothstep(.35,.7,N.z);ao=mix(.55,1.,smoothstep(0.,15.,vU.y));}
 al=mix(al,vec3(.82,.88,.97),snowE*uSnow*.95);if(!gl_FrontFacing&&K!=7){}
 vec3 L=al*(uAmb*ao*(.78+.22*N.z)+uSunC*shade(P,normalize(vN))*max(dot(N,uSun),0.)+lamps(P,N,.12))+em;if(uDi>.5&&alpha<.96&&alpha<fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))))discard;o=vec4(fog(L,P),alpha);}`;

  /* solo profondità, per l'ombra del sole e per nascondere il percorso dietro le case vere */
  const DEP_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uQ;layout(location=0)in vec4 a;invariant gl_Position;void main(){vec3 p=a.xyz*uQ+uOff;gl_Position=VP*vec4(p,1.);}`;
  const DEP_F = HEAD + `out vec4 o;void main(){o=vec4(0.);}`;

  /* ================= mappa del suolo: distanze da carreggiate, binari, muri, prati ================= */
  const SEG_V = HEAD + `uniform vec3 uFO;uniform float uR;layout(location=0)in vec2 a;layout(location=1)in vec4 s;layout(location=2)in vec4 k;layout(location=3)in vec2 h;out vec2 vW;flat out vec4 vA,vKs;flat out vec2 vH;
void main(){vH=h;vec2 d=s.zw-s.xy;float l=max(length(d),.01);d/=l;vec2 n=vec2(-d.y,d.x);float e=uR+max(k.x,max(h.x,h.y));vec2 p=mix(s.xy,s.zw,a.x*.5+.5)+d*a.x*e+n*a.y*e;vW=p;vA=s;vKs=k;gl_Position=vec4((p-uFO.xy)*uFO.z*2.-1.,0.,1.);}`;
  const SEG_F = HEAD + `uniform float uAtt,uR;in vec2 vW;flat in vec4 vA,vKs;flat in vec2 vH;layout(location=0)out vec4 o;layout(location=1)out vec4 o1;
void main(){vec2 d=vA.zw-vA.xy;float l=max(length(d),.01);d/=l;vec2 q=vW-vA.xy;float t=dot(q,d),v=dot(q,vec2(-d.y,d.x));float c=clamp(t,0.,l),r=length(q-d*c),e=r-mix(vH.x,vH.y,c/l);o1=vec4(d*.5+.5,mod(vKs.w,256.)/255.,floor(vKs.w/256.)/255.);
if(uAtt<.5){o=vec4(e);return;}
if(vKs.z<.5){float a=vKs.y;vec2 D=vec2(cos(a),sin(a));o1=vec4(D*.5+.5,0.,1.);gl_FragDepth=clamp((e+30.)/90.,.01,1.);o=vec4(mod(dot(vW,vec2(-D.y,D.x))+84000.,8.4),mod(dot(vW,D)+84000.,8.4),0.,vKs.x);return;}
if(vKs.z>19.5){if(t<-.4||t>l+.4||abs(v)>vKs.x+.4)discard;gl_FragDepth=.001;o=vec4(v,mod(t+840.,8.4),vKs.z,vKs.x);return;}
gl_FragDepth=clamp((e+30.)/90.,.01,1.);o=vec4(v,mod(vKs.y+t+840.,8.4),vKs.z,vKs.x);}`;
  const TRI_V = HEAD + `uniform vec3 uFO;uniform float uZ;layout(location=0)in vec2 a;out vec2 vW;void main(){vW=a;gl_Position=vec4((a-uFO.xy)*uFO.z*2.-1.,uZ,1.);}`;
  const TRI_F = HEAD + `uniform vec4 uC;uniform float uPl;in vec2 vW;layout(location=0)out vec4 o;layout(location=1)out vec4 o1;void main(){o=uPl>.5?vec4(mod(vW.yx*vec2(-1.,1.)+vec2(84000.),8.4),0.,99.):uC;o1=vec4(1.,.5,0.,1.);}`;

  /* ================= suolo ================= */
  const DEMF = `uniform float uRv;uniform sampler2D uDem;uniform vec4 uDm,uDn;uniform vec2 uDo;uniform highp usampler2D uDf;
float fine(vec2 w){vec2 q=vec2(w.x-uDn.x,uDn.y-w.y)/uDn.z;ivec2 i=ivec2(q);vec2 f=q-vec2(i);vec4 t=vec4(texelFetch(uDf,i,0).r,texelFetch(uDf,i+ivec2(1,0),0).r,texelFetch(uDf,i+ivec2(0,1),0).r,texelFetch(uDf,i+ivec2(1,1),0).r);return 90.+.02*mix(mix(t.x,t.y,f.x),mix(t.z,t.w,f.x),f.y);}
float dem(vec2 w){vec2 s=vec2(textureSize(uDem,0)),q=clamp(vec2(w.x-uDm.x,uDm.y-w.y)/uDm.z,vec2(0.),s-1.001);ivec2 i=ivec2(q);vec2 f=q-vec2(i);float a=texelFetch(uDem,i,0).r,b=texelFetch(uDem,i+ivec2(1,0),0).r,c=texelFetch(uDem,i+ivec2(0,1),0).r,d=texelFetch(uDem,i+ivec2(1,1),0).r;float g=mix(mix(a,b,f.x),mix(c,d,f.x),f.y);if(uDn.w>0.){vec2 z=vec2(w.x-uDn.x,uDn.y-w.y)/uDn.z,n=vec2(textureSize(uDf,0))-1.01;float k=(1.-smoothstep(170.,320.,length(w-uDo)))*step(0.,min(z.x,z.y))*step(z.x,n.x)*step(z.y,n.y);if(k>0.)g=mix(g,fine(w),k);}return g;}
/* quota grossa, senza muri: serve per l'aspetto dei versanti lontani */
float grossa(vec2 w){vec2 s=vec2(textureSize(uDem,0)),q=clamp(vec2(w.x-uDm.x,uDm.y-w.y)/uDm.z,vec2(0.),s-1.001);ivec2 i=ivec2(q);vec2 f=q-vec2(i);return mix(mix(texelFetch(uDem,i,0).r,texelFetch(uDem,i+ivec2(1,0),0).r,f.x),mix(texelFetch(uDem,i+ivec2(0,1),0).r,texelFetch(uDem,i+ivec2(1,1),0).r,f.x),f.y);}
/* vicino: mappa a 25 cm con i muri netti (alt + mus); lontano: le due mappe */
uniform sampler2D uAl;uniform vec4 uAo;
float ground(vec2 w){if(uAo.z>0.){vec2 q=(w-uAo.xy)*uAo.z;float b=min(min(q.x,q.y),min(1.-q.x,1.-q.y));if(b>.004){float h=texture(uAl,q).r+uAo.w;return b<.03?mix(dem(w),h,(b-.004)/.026):h;}}return dem(w);}`;
  /* la mappa delle quote qui attorno: prima il terreno, poi una fascia per ogni tratto di muro, dove contano solo i nodi dalla stessa parte */
  const ALT_V = HEAD + `uniform vec3 uFO;layout(location=0)in vec2 a;out vec2 vW;void main(){vW=uFO.xy+(a*.5+.5)/uFO.z;gl_Position=vec4(a,0.,1.);}`, ALT_F = HEAD + DEMF + `uniform vec4 uAo;in vec2 vW;out vec4 o;void main(){o=vec4(dem(vW)-uAo.w,9.,0.,1.);}`.replace("uniform vec4 uAo;", "");
  const MUS_V = HEAD + `uniform vec3 uFO;layout(location=0)in vec2 q;layout(location=1)in vec4 s;layout(location=2)in vec4 t;out vec2 vW;flat out vec4 vS,vT;void main(){vec2 a=s.zw,b=t.xy,d=normalize(b-a+1e-5),n=vec2(-d.y,d.x);vW=mix(a,b,q.x*.5+.5)+d*q.x*8.+n*q.y*8.;vS=s;vT=t;gl_Position=vec4((vW-uFO.xy)*uFO.z*2.-1.,0.,1.);}`;
  const MUS_F = HEAD + DEMF + `in vec2 vW;flat in vec4 vS,vT;out vec4 o;
float cr(vec2 a,vec2 b){return a.x*b.y-a.y*b.x;}
bool tg(vec2 p,vec2 q,vec2 a,vec2 b){vec2 d=q-p,e=b-a;float s=cr(d,a-p),t=cr(d,b-p),m=cr(e,p-a),n=cr(e,q-a);return s*t<0.&&m*n<0.;}
void main(){vec2 w=vW,A=vS.zw,B=vT.xy,e=B-A;float t=clamp(dot(w-A,e)/max(dot(e,e),1e-6),0.,1.),D=length(w-A-e*t);if(D>8.)discard;gl_FragDepth=D/9.;vec2 q=vec2(w.x-uDn.x,uDn.y-w.y)/uDn.z;ivec2 i=ivec2(floor(q));vec2 f=q-vec2(i);float sw=0.,sh=0.,nb=1e9,nh=-1.;
 for(int b=-1;b<3;b++)for(int a=-1;a<3;a++){vec2 g=vec2(uDn.x+float(i.x+a)*uDn.z,uDn.y-float(i.y+b)*uDn.z);if(tg(w,g,vS.xy,A)||tg(w,g,A,B)||tg(w,g,B,vT.zw))continue;float h=float(texelFetch(uDf,i+ivec2(a,b),0).r);if(a>=0&&a<2&&b>=0&&b<2){float k=mix(1.-f.x,f.x,float(a))*mix(1.-f.y,f.y,float(b))+.001;sw+=k;sh+=k*h;}else{float r=length(vec2(a,b)-f);if(r<nb){nb=r;nh=h;}}}
 if(sw<=0.&&nh<0.)discard;o=vec4(90.+.02*(sw>0.?sh/sw:nh)-uAo.w,D,0.,1.);}`;
  const GRO_V = HEAD + DEMF + `uniform mat4 VP;uniform vec3 uCam;layout(location=0)in vec2 a;out vec3 vP,vS;
/* vS: pendenza media attorno al punto, per i versanti lontani che altrimenti si vedono a facce */
void main(){vec2 w=uCam.xy+a;float e=clamp(length(a)*.1,4.,60.);vP=vec3(a,ground(w)-uCam.z);vS=vec3(grossa(w-vec2(e,0.))-grossa(w+vec2(e,0.)),grossa(w-vec2(0.,e))-grossa(w+vec2(0.,e)),2.*e);gl_Position=VP*vec4(vP,1.);}`;
  const GRO_F = HEAD + COM + FOTO + `uniform sampler2D uF1,uF2,uF3,uF4,uRf,uDem,uAl;uniform vec4 uDm;uniform vec3 uFO;uniform vec2 uRes;uniform float uRfOn;uniform vec4 uFt[24];uniform int uFn;uniform float uPud,uRn,uFo;in vec3 vP,vS;out vec4 o;
/* lontano la riva viene dalla mappa del suolo, vicino da quella dettagliata */
float acqua(vec2 w){vec2 s=vec2(textureSize(uDem,0)),q=clamp(vec2(w.x-uDm.x,uDm.y-w.y)/uDm.z,vec2(0.),s-1.001);ivec2 i=ivec2(q);vec2 f=q-vec2(i);return mix(mix(texelFetch(uDem,i,0).g,texelFetch(uDem,i+ivec2(1,0),0).g,f.x),mix(texelFetch(uDem,i+ivec2(0,1),0).g,texelFetch(uDem,i+ivec2(1,1),0).g,f.x),f.y);}
/* anelli delle gocce che cadono nelle pozze */
vec2 rip(vec2 w){vec2 g=vec2(0.);for(int i=0;i<3;i++){float f=float(i);vec2 p=w*(4.6+f*2.3)+f*3.7,c=floor(p);float t=uT*(1.5+f*.35)+h2(c+f*9.)*7.,k=floor(t),l=t-k;if(h2(c*1.31+k*.73+f)>uRn)continue;vec2 e=fract(p)-.5-(h22(c+k*1.7)-.5)*.5;float r=length(e),R=l*.4,b=.03+.035*l;g+=e/max(r,.01)*sin(clamp((r-R)/b,-1.,1.)*3.1416)*(1.-l)*(1.-l)*smoothstep(.5,.42,r);}return g;}
/* quanta parte del punto è coperta da una riga: esatta a ogni distanza */
float riga(float d,float h,float w){d=abs(d);return clamp((min(d+w*.5,h)-max(d-w*.5,-h))/w,0.,1.);}
float tratto(float x,float a,float b,float w){return clamp((min(x+w*.5,b)-max(x-w*.5,a))/w,0.,1.);}
float freccia(vec2 p,int m,float w){float to=(m&2)>0?3.5:2.75,d=max(abs(p.x)-.075,abs(p.y-to*.5)-to*.5);if((m&2)>0)d=min(d,max(abs(p.x)-.34*(4.8-p.y)/1.4,3.4-p.y));
 for(int i=0;i<2;i++){if((m&(i==0?1:4))==0)continue;vec2 q=vec2(i==0?p.x:-p.x,p.y-2.1),e=vec2(.42,.9);float t=clamp(dot(q,e)/dot(e,e),0.,1.);d=min(d,length(q-e*t)-.075);d=min(d,max(abs(q.y-.95)-.42*(.92-q.x)/.52,.4-q.x));}
 return clamp(.5-d/w,0.,1.);}
void main(){vec3 P=vP,V=normalize(-P);vec2 w=P.xy+uCam.xy,q=(w-uFO.xy)*uFO.z;float D=length(P),px=max(length(dFdx(w)),length(dFdy(w)));vec3 Ng=normalize(cross(dFdx(P),dFdy(P)));if(Ng.z<0.)Ng=-Ng;vec3 Nf=Ng,Nl=normalize(vS);Ng=normalize(mix(Ng,Nl,smoothstep(.985,.94,Nl.z)*smoothstep(35.,120.,D)));
 bool in1=all(greaterThan(q,vec2(.004)))&&all(lessThan(q,vec2(.996)));vec4 f=in1?texture(uF1,q):vec4(4.,30.,6.,30.),g=vec4(0.,0.,-1.,0.);vec2 dr=vec2(1.,0.);vec4 k3=vec4(0.);if(!in1&&acqua(w)>.5)discard;if(in1){if(texture(uF4,q).r>.5)discard;/* il salto lo disegna il muro, non il terreno */if(Nf.z<.8&&texture(uAl,q).g<2.6)discard;vec2 n=vec2(textureSize(uF2,0));ivec2 tx=ivec2(q*n);g=texelFetch(uF2,tx,0);k3=texelFetch(uF3,tx,0);dr=normalize(k3.rg*2.-1.);vec2 k=w-((vec2(tx)+.5)/n/uFO.z+uFO.xy);g.r+=dot(k,vec2(-dr.y,dr.x));g.g+=dot(k,dr);}
 float e=f.r,tr=f.g,wd=f.b,gr=f.a,v=g.r,s=g.g,c0=floor(g.b+.01),fc=fract(g.b+.01),cob=step(.2,fc)*(1.-step(.4,fc)*step(fc,.6)),one=step(.4,fc);int seg=c0>19.?int(c0)-19:0;if(seg>0)c0=4.;int cd=int(k3.b*255.+.5),pk=int(k3.a*255.+.5);float pb=in1?texture(uF4,q).g:0.;float pla=step(.5,pb);if(seg==0){if(pla>.5&&g.a<90.)c0=0.;else if(pla<.5&&g.a>90.)c0=-1.;}float pth=step(9.5,c0)*(1.-pla);if(pth>.5&&gr>4.){pth=0.;c0=-1.;}if(pth>.5)c0=1.;
 float det=1.-smoothstep(.006,.03,px),mid=1.-smoothstep(.03,.2,px),big=vn(w*.11),n1=fb(w*1.3),n2=vn(w*23.),n3=vn(w*61.);float road=smoothstep(.02+px,-.02-px,e)*step(.5,c0),ped=(1.-step(.5,c0))*step(-.5,c0)*max(step(e,.6),pla);
 float hgt=0.,ru=.85;vec3 al;vec2 gx=dFdx(w),gy=dFdy(w),nn=vec2(-dr.y,dr.x),gxl=vec2(dot(gx,nn),dot(gx,dr)),gyl=vec2(dot(gy,nn),dot(gy,dr));bool fo=uMo>.5;vec4 fA=vec4(1.,1.,1.,.5);if(fo)fA=due(w/3.,0.,vn(w*.31+2.));
 /* asfalto con rattoppi e crepe */
 vec3 as=vec3(.074,.076,.082)*(.75+.5*n1)*mix(1.+.5*(n3-.5)*det+.35*(n2-.5)*mid,1.,uMo)*fA.rgb;vec2 pt=floor(w*vec2(.21,.13)+.5*big);as*=.86+.24*h2(pt);float cr=abs(vn(w*.9+4.)-.5)+abs(vn(w*3.1)-.5)*.35;as*=mix(1.,.45,smoothstep(.022,.0,cr)*mid*(1.-.55*uMo));float ha=mix(n3*.0022+n2*.0025,fA.a*.007,uMo);
 /* cubetti di basalto */
 vec2 lc=in1&&c0>.5?vec2(v,s):w;float rw=floor(lc.y/.12);vec2 cq=vec2(lc.x/.12+.5*mod(rw,2.)+.12*h1(rw),lc.y/.12),cf=fract(cq)-.5;float ck=max(abs(cf.x),abs(cf.y)),st=smoothstep(.5,.36,ck);vec3 co=mix(vec3(.035,.033,.03),vec3(.13,.128,.125)*(.55+.8*h2(floor(cq))),mix(.72,st,mid));float hc=st*(.012+.006*h2(floor(cq)+3.));if(fo){bool lo=in1&&c0>.5;vec4 fc=fotg(lc/2.1,3.,(lo?gxl:gx)/2.1,(lo?gyl:gy)/2.1);co=vec3(.098,.096,.092)*fc.rgb*(.75+.5*n1);hc=fc.a*.028;}
 /* lastre del marciapiede e della zona pedonale */
 float kb=ped>.5?9.:2.7;bool al1=in1&&c0>-.5&&e<kb&&pla<.5&&g.a<90.;vec2 sq=al1?vec2(v,s):w;float fil=max(aas((.24-abs(pb-.5))*.62,max(px,.012)),in1&&ped<.5&&c0>-.5?aas(.07-abs(e-2.7),max(px,.01)):0.);vec2 sz=ped>.5?vec2(.62,.42):vec2(.5,.6);float r2=floor(sq.y/sz.y);vec2 sl=vec2(sq.x/sz.x+(ped>.5?.5*mod(r2,2.):0.),sq.y/sz.y),sf=abs(fract(sl)-.5);float jo=1.-aas(max((sf.x-.5)*sz.x,(sf.y-.5)*sz.y)+.006,max(px*1.6,.006));vec3 sb=ped>.5?mix(vec3(.23,.21,.19),vec3(.31,.27,.23),h2(floor(sl))):mix(vec3(.125,.123,.12),vec3(.16,.155,.15),h2(floor(sl)));sb*=.8+.35*n1;sb*=mix(1.,.45+.55*jo,mid);float hs=jo*.006+n2*.001;
 if(fo){ /* lastre di granito, ventagli di porfido al centro delle piazze, marciapiedi d'asfalto colato come in gran parte della città */
  vec4 fl=fotg(sq/2.1,4.,(al1?gxl:gx)/2.1,(al1?gyl:gy)/2.1);sb=mix(vec3(.142,.137,.13),vec3(.25,.225,.195),ped)*fl.rgb*(.72+.5*n1);hs=fl.a*.008;
  float ven=ped*smoothstep(3.3,3.4,wd)*step(.42,vn(w*.0085+5.)),ma=(1.-ped)*smoothstep(.45,.46,vn(w*.0125+17.));vec4 fp=foto(w/2.5,2.),fm=due(w/4.04,1.,vn(w*.21+4.));sb=mix(sb,vec3(.15,.143,.135)*fp.rgb*(.75+.45*n1),ven);hs=mix(hs,fp.a*.016,ven);sb=mix(sb,vec3(.118,.117,.118)*fm.rgb*(.8+.4*n1),ma);hs=mix(hs,fm.a*.004,ma);}
 vec3 aw=mix(as*1.35,sb,step(.35,h1(floor(big*3.)+floor(s*.01))));
 al=mix(sb,mix(as,co,cob),road);hgt=mix(hs,mix(ha,hc,cob),road);
 /* vialetto di ghiaia */
 if(pth>.5){vec3 gh=mix(vec3(.17,.145,.11),vec3(.24,.21,.17),n1)*(.7+.6*n3);if(fo)gh=vec3(.2,.178,.145)*fotg(w/2.5,11.,gx/2.5,gy/2.5).rgb*(.8+.4*n1);al=mix(al,gh,road);hgt=mix(hgt,n3*.006+n2*.004,road);}
 /* dove il terreno cade di colpo: muraglione di blocchi di pietra; in collina, lontano dalle strade, roccia */
 float pend=smoothstep(.985,.955,Ng.z)*(1.-road)*(in1&&e<3.2?0.:1.);float mur=mix(smoothstep(.87,.77,Ng.z),smoothstep(.74,.6,Ng.z),smoothstep(120.,330.,D));vec2 hn=normalize(Ng.xy+1e-5),hq=vec2(dot(w,vec2(-hn.y,hn.x)),P.z+uCam.z),hx=dFdx(hq),hy=dFdy(hq);if(mur>.0){vec2 q=vec2(dot(w,vec2(-hn.y,hn.x))/1.05,(P.z+uCam.z)/.52);q.x+=.5*mod(floor(q.y),2.);vec2 f=fract(q);float gg=min(smoothstep(0.,.03,f.x)*smoothstep(1.,.97,f.x),smoothstep(0.,.06,f.y)*smoothstep(1.,.94,f.y)),rk=in1&&e<26.?0.:1.;vec3 bl=mix(vec3(.21,.195,.165),vec3(.33,.31,.27),h2(floor(q)))*(.7+.45*n1)*(.85+.3*n3)*mix(1.,.5+.5*gg,mid);bl*=1.-.35*smoothstep(.45,.75,vn(vec2(q.x*.7,q.y*.12)));vec3 ro=mix(vec3(.2,.18,.15),vec3(.34,.31,.26),fb(vec2(q.x*.6,q.y*1.6)))*(.6+.7*n2);if(fo){vec4 r1=fotg(hq/2.7,12.,hx/2.7,hy/2.7),r2=fotg(hq/13.+.3,12.,hx/13.,hy/13.);bl*=mix(vec3(1.),r1.rgb,.8);ro=vec3(.27,.248,.21)*r1.rgb*mix(vec3(1.),r2.rgb,.8);gg=mix(gg+r1.a*.5,r1.a*2.6,rk);}al=mix(al,mix(bl,ro,rk),mur);hgt=mix(hgt,gg*.04,mur);road*=1.-mur;fil*=1.-mur;}
 /* cordolo di granito e cunetta */
 if(ped<.5&&c0>.5&&pth<.5){float cb=smoothstep(-.02,.0,e)*smoothstep(.2,.17,e);float cj=smoothstep(.0,.012,abs(fract(s/1.05)-.5)*1.05);al=mix(al,vec3(.24,.235,.23)*(.75+.4*n2)*(.6+.4*cj),cb*mid);hgt+=smoothstep(-.03,.03,e)*.05*(1.-smoothstep(.3,1.,e));al*=1.-.55*smoothstep(-.05,-.01,e)*smoothstep(.02,-.01,e)*mid;al*=1.-.35*smoothstep(-.5,-.05,e)*step(e,0.);}
 if(fil>.01&&e>.25){float jf=smoothstep(.0,.015,abs(fract((w.x*.8+w.y*.6)/.9)-.5)*.9);al=mix(al,vec3(.27,.265,.255)*(.75+.4*n2)*(.55+.45*jf),fil*mid);}
 /* erba d'inverno */
 float gs=max(smoothstep(.15,-.1,gr)*smoothstep(-.1,.4,e),pend*(1.-mur));vec3 gc=mix(vec3(.045,.055,.02),vec3(.1,.085,.04),fb(w*2.7))*(.6+.8*n2);gc=mix(gc,vec3(.14,.07,.025),step(.8,vn(w*7.))*step(.55,n1));gc=mix(gc,mix(vec3(.075,.06,.038),vec3(.12,.1,.06),n2)*(.6+.8*n1),pend*smoothstep(.3,.65,fb(w*.21)));vec4 fg=fo?due(w/2.,10.,vn(w*.47)):vec4(1.,1.,1.,.5);gc*=mix(vec3(1.),fg.rgb,.9);al=mix(al,gc,gs);hgt=mix(hgt,mix(n2*.02+n3*.01,fg.a*.035,uMo),gs);
 /* segnaletica: corsie, mezzeria, strisce, arresto, precedenza, frecce, stalli; ogni riga col suo spessore vero */
 float pv=max(length(vec2(dot(gx,nn),dot(gy,nn))),.004),ps=max(length(vec2(dot(gx,dr),dot(gy,dr))),.004),pa=0.,lx=9.,s2=s>6.?s-8.4:s;
 if(seg==1)pa=riga(abs(fract(v/1.05)-.5)*1.05,.26,pv)*tratto(s2,0.,3.8,ps)*step(abs(v),g.a-.12);
 else if(seg==2)pa=riga(v,g.a,pv)*tratto(s2,0.,.5,ps);
 else if(seg==3){float tt=clamp(s2/.7,0.,1.);pa=riga((fract(v/.72)-.5)*.72,.27*tt,pv)*tratto(s2,0.,.7,ps)*step(abs(v),g.a);}
 else if(seg==4)pa=freccia(vec2(v,s2),cd,max(pv,ps*.6));
 else if(c0>1.5&&(cd&63)>0){float nA=float(cd&7),nT=nA+float((cd>>3)&7),so=float((cd>>6)&1),pR=float(pk&15)*.4,pL=float(pk>>4)*.4,lw=(2.*g.a-pR-pL)/nT,xr=(v+g.a-pR)/lw,lk=floor(xr+.5),ld=(xr-lk)*lw;lx=xr>0.&&xr<nT?abs(abs(xr-floor(xr)-.5)*lw-.76):9.;
  if(lk>.5&&lk<nT-.5&&tr>1.5){bool ce=lk==nA&&nT>nA;if(ce&&nT>3.5)pa=max(riga(ld-.13,.055,pv),riga(ld+.13,.055,pv));else if(!ce||c0>2.5||nT>2.5)pa=riga(ld,.06,pv)*(so>.5?1.:ce?max(tratto(s,0.,3.,ps),tratto(s,8.4,11.4,ps)):max(tratto(mod(s,4.2),0.,1.5,ps),tratto(mod(s,4.2),4.2,5.7,ps)));}
  else if((lk<.5&&pR>1.&&xr<.5)||(lk>nT-.5&&pL>1.&&xr>nT-.5)){float m=mod(s,1.4);pa=riga(ld,.05,pv)*max(tratto(m,0.,.7,ps),tratto(m,1.4,2.1,ps))*.85;}}
 pa*=road*(.5+.5*smoothstep(.33,.6,n1+n2*.25))*(1.-.35*cob);al=mix(al,vec3(.6,.6,.58)*(.9+.2*n2),pa);hgt+=pa*.002;
 /* le ruote lucidano l'asfalto e lasciano la striscia scura in mezzo alla corsia */
 float whl=smoothstep(.36,.06,lx)*road*mid;al*=1.+whl*.1;ru-=whl*.08;
 /* binari del tram */
 float bed=smoothstep(1.3+px,1.28-px,tr);if(bed>.01){al=mix(al,mix(vec3(.12,.118,.115)*(.7+.5*n1),co,.55),bed*.85);float ra=abs(tr-.7175),rl=smoothstep(.038+px,.03,ra),gv=smoothstep(.03+px,.02,abs(tr-.655));al=mix(al,vec3(.012),gv*mid);al=mix(al,vec3(.34,.35,.37),rl);ru=mix(ru,.22,rl);hgt*=1.-rl;}
 /* neve: alta ai bordi, schiacciata dalle ruote, sciolta dove si passa */
 float ln=(cd&63)>0&&seg==0?lx:c0>1.5&&seg==0&&g.a<30.?.25:9.,tk=smoothstep(.42,.12,ln)*road,am=mix(.95,.42+.5*smoothstep(-1.1,-.05,e),road)+.5*smoothstep(.55,.0,abs(e-.05))*step(.5,c0);am-=tk*.55+bed*.35;am-=.32*smoothstep(.25,.75,vn(w*vec2(.6,.6)+9.))*(1.-gs);if(ped>.5)am-=.34*smoothstep(-.5,-2.6,e);float sn=smoothstep(.46,.66,am*uSnow*1.12+(n1-.5)*.55+(n2-.5)*.12)*step(.02,uSnow);
 float ft=0.;for(int i=0;i<24;i++){if(i>=uFn)break;vec2 d=w-uFt[i].xy;float a=uFt[i].z,c=cos(a),z=sin(a);d=vec2(d.x*c+d.y*z,-d.x*z+d.y*c);ft=max(ft,smoothstep(1.15,.8,length(d/vec2(.15,.055))));}
 vec3 sw=vec3(.78,.84,.94)*(.86+.2*fb(w*3.3));al=mix(al*(1.-.45*clamp(uWet*1.25-n1*.35*(1.-uWet),0.,1.)*(1.-sn)),sw*(1.-.45*ft),sn);hgt=mix(hgt,fb(w*2.2)*.05+n2*.004-ft*.03+(fo?foto(w/2.,14.).a*.012:0.),sn);
 /* pozze e bagnato */
 float pud=smoothstep(.735-.1*uPud,.785-.08*uPud,fb(w*.43+2.)+.02*vn(w*5.)+.13*smoothstep(-.7,-.05,e)*step(e,0.)+.035*whl-.05*ped)*(1.-sn)*smoothstep(.02,.35,uPud)*(1.-gs)*smoothstep(.994,.9988,Ng.z);float wet=max(uWet*(1.-.25*smoothstep(.25,.0,uWet-n1*.6)),pud*.9)*(1.-sn)*(1.-gs*.8)*(1.-pth*road*.75);ru=mix(ru,mix(.42,.05,pud),wet);
 vec3 N=bump(Ng,P,hgt*mix(1.,.06,pud)*(1.-smoothstep(.004,.02,px)*.9));
 if(uRn>.004&&D<16.){vec2 rg=rip(w)*(1.-smoothstep(9.,16.,D));N=normalize(N+vec3(rg*(.1*wet+.3*pud),0.));}
 float ao=mix(.42,1.,smoothstep(0.,5.5,wd))*mix(.62,1.,smoothstep(2.,16.,wd));float sha=shade(P,Ng);
 vec3 L=uAmb*ao+uSunC*sha*max(dot(N,uSun),0.)+lamps(P,N,.05)+vec3(1.,.72,.42)*uShop*uNight*.5*exp(-wd*.42)*smoothstep(.3,.7,vn(w*.24+5.));
 vec3 c=al*L;
 if(uSnow>.02){float gp=step(.992,h2(floor(w*42.)))*pow(vn(w*9.+V.xy*30.),6.)*sn*mid;c+=lamps(P,N,0.)*gp*9.+uSunC*sha*gp*3.;}
 /* riflesso della strada bagnata: le luci si allungano verso chi guarda */
 float F=.02+.98*pow(1.-clamp(dot(V,mix(N,Ng,.6)),0.,1.),5.);float gz=pow(1.-clamp(dot(V,Ng),0.,1.),9.);float rl=mix(wet*(.15+.85*max(pud,.66*gz)),1.,step(ru,.25)*.6);
 if(rl>.01){vec2 sc=gl_FragCoord.xy/uRes;sc.y-=2.*(P.z-uPlane)/(D*1.2+7.)*uFo;vec3 rf=vec3(0.);if(uRfOn>.5){vec2 dd=(N.xy-Ng.xy)*.32*(1.-smoothstep(8.,60.,D)*.6);float rg=smoothstep(.04,.5,ru),sp=mix(.006,.085,rg)*(.35+.65*smoothstep(1.,12.,D)),jt=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));for(int i=0;i<8;i++){float t=(float(i)+jt-2.6)*.27;vec2 k=sc+dd*.6+vec2((h1(float(i)+jt*7.)-.5)*sp*.12,t*sp);rf+=min(textureLod(uRf,clamp(k,.002,.998),.4+rg*2.6).rgb,vec3(5.));}rf*=.125;}else{vec3 R=reflect(-V,N);R.z=abs(R.z);rf=mix(uAmb*.22+GLW*uGl*.02,sky(R),smoothstep(.05,.34,R.z))+lamps(P,vec3(0,0,1),1.)*.1;}c=mix(c,rf,clamp(F*1.35+.035,0.,.92)*rl);}
 o=vec4(fog(c,P),1.);}`;

  /* ================= Danubio ================= */
  const WAT_V = HEAD + `uniform mat4 VP;uniform vec3 uCam;layout(location=0)in vec3 a;out vec3 vP;void main(){vP=a-uCam;gl_Position=VP*vec4(vP,1.);}`;
  const WAT_F = HEAD + COM + `uniform sampler2D uRf;uniform vec2 uRes;uniform float uRfOn;in vec3 vP;out vec4 o;
float wv(vec2 p){return vn(p*.06+vec2(uT*.06,uT*.13))*1.2+vn(p*.21+vec2(-uT*.12,uT*.22))*.5+vn(p*.7+vec2(uT*.3,uT*.35))*.22+vn(p*2.3+vec2(uT*.5,-uT*.6))*.07;}
void main(){vec3 P=vP,V=normalize(-P);vec2 w=P.xy+uCam.xy;float D=length(P),k=.36/(1.+D*.012),e=.22,h=wv(w);vec3 N=normalize(vec3(-(wv(w+vec2(e,0))-h)*k/e*.42,-(wv(w+vec2(0,e))-h)*k/e*.42,1.));float F=.02+.98*pow(1.-max(dot(N,V),0.),5.);vec3 R=reflect(-V,N);R.z=abs(R.z);vec3 rf;
 if(uRfOn>.5){vec2 sc=gl_FragCoord.xy/uRes;rf=vec3(0.);float jt=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));for(int i=0;i<7;i++){float t=(float(i)+jt-2.2)*.0125*smoothstep(3.,60.,D);rf+=min(textureLod(uRf,clamp(sc+N.xy*vec2(.09,.2)/(1.+D*.008)+vec2(0.,t),.002,.998),1.1).rgb,vec3(5.));}rf/=7.;}else rf=sky(R);
 vec3 c=mix(vec3(.018,.034,.036)*(uAmb*2.2+.02)+uSunC*.006,rf,F);c+=uSunC*pow(max(dot(R,uSun),0.),240.)*2.;c+=lamps(P,N,.3)*.02;float ic=smoothstep(.7,.74,fb(w*.09+vec2(uT*.02,uT*.045)))*uSnow;c=mix(c,vec3(.7,.78,.88)*(uAmb+lamps(P,vec3(0,0,1),.2)),ic*.7);o=vec4(fog(c,P),1.);}`;

  /* ================= cielo ================= */
  const SKY_V = HEAD + `layout(location=0)in vec2 a;out vec2 vA;void main(){vA=a;gl_Position=vec4(a,.99999,1.);}`;
  const SKY_F = HEAD + COM + CLO + `uniform mat3 uIV;uniform vec2 uTan;uniform vec4 uMoon,uMoonD;in vec2 vA;out vec4 o;
void main(){vec3 d=normalize(uIV*vec3(vA*uTan,-1.));if(uMir>.5)d.z=-d.z;vec3 c=sky(d);if(d.z<0.)c=mix(c,uAmb*.3,smoothstep(0.,-.2,d.z));
 float su=max(dot(d,uSun),0.);float lo=smoothstep(-.02,.03,d.z);c+=(uSunC*.9*pow(su,1400.)*6.+uSunC*.16*pow(su,34.)+uSunC*.05*pow(su,6.))*lo;
 if(uMoon.w>0.&&d.z>0.){vec3 m=uMoon.xyz;float a=dot(d,m);if(a>.99){vec3 r=normalize(cross(vec3(0,0,1),m)),t=cross(m,r);vec2 p=vec2(dot(d,r),dot(d,t))/.0075;float q=length(p);if(q<1.){vec3 n=vec3(p,sqrt(1.-q*q));vec3 nw=r*n.x+t*n.y-m*n.z;float l=smoothstep(-.03,.16,dot(nw,uMoonD.xyz));float ma=.72+.28*fb(p*2.4+7.);c+=(vec3(1.05,1.,.9)*l*1.5+vec3(.05,.06,.08))*ma*uMoon.w*smoothstep(1.,.93,q);}c+=vec3(.7,.75,.9)*uMoon.w*.012/(q*q*.06+.35)*uMoonD.w;}}
 float dy=smoothstep(.02,.4,uAmb.y),hz=smoothstep(.0,.1,d.z);vec3 sn=normalize(uSun.xy+1e-4).xyx;float az=.5+.5*dot(normalize(d.xy+1e-4),sn.xy),low=1.-dy;vec3 rim=mix(uAnt,uHor,az*az*az);
 /* cirri: velo chiaro, con l'alone a 22 gradi attorno al sole e alla luna */
 float k3=uCheap>.5?uCl.z*.4:higc(d)*hz;if(k3>.003){vec3 cc=uAmb*mix(.75,1.5,dy)+rim*mix(.34,.5,dy)+uSunC*(.12+.5*pow(su,5.));c=mix(c,cc,k3*.8);}
 if(uCl.z>.35&&uCl.x<.8&&uCheap<.5){vec3 hd=uNight>.6?uMoon.xyz:uSun;float an=acos(clamp(dot(d,hd),-1.,1.))*57.3,ri=smoothstep(1.6,0.,abs(an-22.4))+.5*smoothstep(5.,0.,an-22.4)*step(22.4,an);c+=(uNight>.6?vec3(.5,.55,.7)*uMoon.w*.012:uSunC*.018)*ri*uCl.z*(1.-uCl.x)*hz*step(-.02,hd.z);}
 /* altocumuli: batuffoli sottili */
 float k2=uCheap>.5?uCl.y*.6:midc(d)*hz;if(k2>.003){vec3 cc=uAmb*mix(.62,1.12,dy)+rim*mix(.32,.36,dy)+uSunC*(.1+.32*pow(su,4.))+GLW*uGl*.03;cc*=.86+.2*vn(d.xy/(d.z+.16)*9.);c=mix(c,cc,k2);}
 /* nubi basse: base scura, bordo acceso verso il sole; di notte prendono la luce della città */
 vec2 p=loP(d);float k1=lowc(p)*hz;if(k1>.003){vec2 to=normalize(uSun.xy+1e-4)*.16;float dn=uCheap>.5?.5:lowc(p+to),th=fb(p*1.15+vn(p*.9+5.)*.7)*1.4+uCl.w*.5,lit=exp(-dn*1.5)*(1.-.55*k1)+.12;
  vec3 cc=uAmb*mix(.62,1.05,dy)*(1.28-.62*th)+rim*mix(.3,.3,dy)*exp(-d.z*low*2.)*(.6+.7*lit)+uSunC*lit*(.2+.55*pow(su,3.))*(1.-uCl.x*.6)+GLW*uGl*.062*(1.25-.7*d.z)*(.55+.45*th);c=mix(c,cc,k1*mix(.9,.985,uCl.x));}
 float fq=1.-exp(-pow(uFogD*130./max(d.z,.012),1.25));c=mix(c,sky(vec3(d.xy,abs(d.z)*.35+.02))+GLW*uGl*.02,fq);
 if(uMir>.9&&d.z<.006){float t=1.62/max(-d.z,.004);c=mix(c,uAmb*.15+GLW*uGl*.012,smoothstep(.006,-.004,d.z)*exp(-uFogD*t));}
 o=vec4(max(c,vec3(0.)),1.);}`;
  /* stelle e pianeti veri, nella posizione di quella notte */
  const STA_V = HEAD + NOI + CLO + `uniform mat4 VP;uniform mat3 uEq;uniform float uPx,uVis,uMir2,uT,uFogD;layout(location=0)in vec4 a;layout(location=1)in vec4 c;out vec4 vC;void main(){vec3 d=uEq*a.xyz;float dz=d.z,cl=(1.-veil(d))*exp(-pow(uFogD*130./max(d.z,.012),1.25)*.6);if(uMir2>.5)d.z=-d.z;vec4 p=VP*vec4(d*900.,1.);gl_Position=vec4(p.xy,p.w*.99998,p.w);float tw=.8+.2*sin(uT*(3.+c.w*5.)+c.w*90.);float lo=smoothstep(.0,.22,dz);gl_PointSize=uPx*mix(1.4,6.5,clamp((3.-a.w)/6.5,0.,1.));vC=vec4(c.rgb,uVis*lo*tw*cl*cl*mix(.35,2.6,clamp((3.2-a.w)/6.,0.,1.)));}`;
  const STA_F = HEAD + `in vec4 vC;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p),s=pow(max(1.-r,0.),2.2)+.25*max(0.,1.-abs(p.x)*9.)*max(0.,1.-r)+.25*max(0.,1.-abs(p.y)*9.)*max(0.,1.-r);o=vec4(vC.rgb*s*vC.a,0.);}`;
  const LIN_V = HEAD + `uniform mat4 VP;uniform mat3 uEq;layout(location=0)in vec3 a;void main(){vec4 p=VP*vec4(uEq*a*900.,1.);gl_Position=vec4(p.xy,p.w*.99998,p.w);}`;
  const LIN_F = HEAD + `uniform vec4 uC;out vec4 o;void main(){o=uC;}`;

  /* ================= oggetti: lampioni, alberi, auto, tram, piccioni ================= */
  const OBJ_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uMir,uPlane,uT,uBird;uniform vec4 uWd,uAx;layout(location=0)in vec3 a0;layout(location=1)in vec3 n0;layout(location=2)in vec3 m;layout(location=3)in vec4 i;layout(location=4)in vec4 s;layout(location=5)in vec4 c;layout(location=6)in vec4 kk;
out vec3 vP,vN,vL,vC;out vec3 vM,vD;out vec4 vK;out float vClip;flat out float vF,vR;` + MIR + `
void main(){vec3 S=s.xyz,a=a0,n=n0;float sl=0.;float wq=floor(m.x/32.+.01);
if(wq>.5){float ax=wq<1.5?uAx.x:uAx.y,c1=cos(s.x),s1=sin(s.x),t2=wq<1.5?s.y:0.,c2=cos(t2),s2=sin(t2),ys=sign(a.y)*.76;vec2 q=vec2(a.x-ax,a.z-uAx.z);a.x=q.x*c1+q.y*s1;a.z=q.y*c1-q.x*s1+uAx.z;n.xz=vec2(n.x*c1+n.z*s1,n.z*c1-n.x*s1);a.xy=vec2(a.x*c2-(a.y-ys)*s2+ax,a.x*s2+(a.y-ys)*c2+ys);n.xy=vec2(n.x*c2-n.y*s2,n.x*s2+n.y*c2);}
if(S.z>50.){sl=S.z-200.;S=vec3(1.);}vec3 l=a*S,k=n/max(abs(S),vec3(.001));l.z+=a.x*sl;k.x-=k.z*sl;if(uBird>.5){float w=c.w;float f=sin(uT*17.+w*50.)*step(.5,w)*1.05;float ax=abs(a.y);if(ax>.05){l.z+=(ax-.05)*sin(f)*sign(1.)*s.z*1.4;l.y=sign(a.y)*(.05+(ax-.05)*mix(.18,cos(f),step(.5,w)))*s.y;}else if(w<.5&&a.x>.09)l.z-=max(0.,sin(uT*3.+w*90.))*.05*s.z;}
float z=cos(i.w),t=sin(i.w);vec3 p=vec3(l.x*z-l.y*t,l.x*t+l.y*z,l.z)+i.xyz+uOff;if(uWd.w>.5){float h=max(0.,l.z-1.2),q=i.x*.31+i.y*.23,b=h*h*.0016+h*.004+length(l.xy)*length(l.xy)*.0022;p.xy+=uWd.xy*b*(.55+.45*sin(uT*1.15+q)+.22*sin(uT*2.9+q*2.7+l.x*.8+l.z*.5))+vec2(uWd.y,-uWd.x)*b*.3*sin(uT*2.1+q*1.9+l.y);}if(i.z+uOff.z<-1.2&&length(i.xy+uOff.xy)<.85)p.z-=1e4;vP=p;vClip=mir(p);vN=vec3(k.x*z-k.y*t,k.x*t+k.y*z,k.z);vL=a;vM=vec3(m.x-32.*wq,m.yz);vK=kk;vD=vec3(-p.x*z-p.y*t,p.x*t-p.y*z,-p.z);vC=c.rgb;vF=c.w;vR=s.w;gl_Position=VP*vec4(p,1.);}`; /* p.z-=1e4: chi guarda non sta mai dentro un tronco o un palo */
  const OBJ_F = HEAD + COM + FOTO + `in vec3 vP,vN,vL,vC,vM,vD;in vec4 vK;in float vClip;flat in float vF,vR;uniform sampler2D uAu;uniform vec4 uAx;uniform float uVet;out vec4 o;
/* quello che si specchia in un'automobile: cielo, linea delle case, strada */
vec3 envc(vec3 R,float ro){float z=atan(R.y,R.x),h=.27+.1*sin(z*3.1+vR*6.)+.06*sin(z*7.7+vR*11.);vec3 s=sky(vec3(R.xy,max(R.z,.03)));vec2 q=vec2(z*8.,R.z*13.);float w=step(1.-uLit,h2(floor(q)))*step(.25,fract(q.x))*step(.3,fract(q.y));vec3 b=uAmb*(.3+.3*h1(floor(z*2.6)+3.))+WARM*uNight*(w*.16+uLamp*.022+uShop*.12*smoothstep(.12,.02,abs(R.z-.04)));vec3 g=(uAmb*.8+uSunC*.35)*.12+WARM*uLamp*uNight*.02;return mix(mix(s,b,smoothstep(h+.03+ro,h-.03-ro,R.z)),g,smoothstep(.015+ro,-.03-ro,R.z));}
vec3 env(vec3 R){vec3 s=sky(vec3(R.xy,abs(R.z)));float b=smoothstep(.5,.12,abs(R.z));vec2 q=vec2(atan(R.y,R.x)*9.,R.z*11.);float w=step(1.-uLit,h2(floor(q)))*step(.2,fract(q.x));return mix(s,uAmb*.5+WARM*w*uNight*.12+WARM*uLamp*uNight*.045,b);}
void main(){if(vClip<0.)discard;vec3 P=vP,V=normalize(-P),N=normalize(vN);if(dot(N,V)<0.)N=-N;vec3 al=vC,e=vec3(0.);int M=int(vM.x+.5);float sp=0.,F=0.,sn=0.,wrap=.15;vec2 w=P.xy+uCam.xy;
 if(uVet>.5&&M!=9&&M!=26&&M!=27)discard;bool nu=vK.a<.99;float tax=step(1.9,vF),fl=vF-2.*tax,lon=step(.5,fl),bk=clamp((fl-1.)*2.3,0.,1.),aoc=1.;
 if(nu){ /* automobili vere */
  aoc=mix(.34,1.,smoothstep(.1,.6,vL.z))*mix(.6,1.,smoothstep(-.75,-.1,N.z));float dz=(1.-smoothstep(.16,.52,vL.z+.14*vn(vL.xz*6.+vR*9.)))*(.3+.3*vR);
  if(M==0||M==23){float sh=1.;if(M==23){vec3 t=texture(uAu,vM.yz).rgb,r=pow(vK.rgb,vec3(2.2));sh=clamp((t.r+t.g+t.b)/max(r.r+r.g+r.b,.02),0.,1.2);}float y=dot(al,vec3(.3,.6,.1)),mt=smoothstep(.01,.05,y)*(1.-smoothstep(.3,.5,y));al*=sh*mix(1.,.66+.62*pow(max(dot(N,V),0.),1.4),mt);
   if(tax>.5&&abs(vL.y)>.5){vec2 q=vec2(.5-sign(vL.y)*(vL.x+.12)/1.05,(.86-vL.z)/.3);if(q.x>0.&&q.x<1.&&q.y>0.&&q.y<1.)al*=mix(.03,1.,texture(uAu,vec2(1792.+q.x*256.,512.+q.y*128.)/vec2(2048.,1024.)).r);}
   sp=1.;F=.045;sn=smoothstep(.72,.9,N.z)*smoothstep(.2,.55,uSnow)*(lon>.5?.3:1.);al=mix(al,vec3(.12,.108,.09),dz);sp*=1.-.75*dz;}
  else if(M==1){ /* vetri: si intravedono i sedili, chi guida e la luce dall'altra parte */
   al=vec3(.004);F=.07;sp=1.;vec3 d=-normalize(vD);float hi=uAx.w,van=step(.7,hi),x0=uAx.x-mix(1.4,.98,van),t1=(sign(d.y)*.7-vL.y)/(abs(d.y)<.001?.001:d.y),t2=((d.x>0.?x0+1.15:-1.75)-vL.x)/(abs(d.x)<.001?.001:d.x),tt=min(t1>.02?t1:9.,t2>.02?t2:9.),ez=vL.z+d.z*tt;
   vec3 inn=(uAmb+uSunC*.12)*.035;float win=smoothstep(.93,.97,ez-hi)*smoothstep(1.4,1.34,ez-hi)*(1.-van*step(tt,t1-.001)*step(d.x,0.));vec3 c1=mix(inn,envc(-V,.05)*.42,win);
   for(int q=0;q<2;q++){if(q==1&&van>.5)break;float xs=x0-.88*float(q),t=(xs-vL.x)/(abs(d.x)<.001?.001:d.x);if(t<.02||t>tt)continue;vec3 h=vL+d*t;float s=abs(h.y)-.36,z=h.z-hi;float seat=smoothstep(.25,.22,abs(s)+max(0.,z-.88)*.8)*step(z,1.02),hr=smoothstep(1.08,.95,length(vec2(s/.13,(z-1.09)/.085)));vec3 cs=inn*(.55+.5*smoothstep(.6,1.1,z));float who=lon*(q==0?(h.y>0.?1.:step(.62,fract(vR*13.7))):step(.8,fract(vR*(h.y>0.?31.3:57.1))));float hd=smoothstep(1.06,.94,length(vec2(s/.085,(z-1.155)/.115))),sho=smoothstep(1.06,.94,length(vec2(s/.23,(z-.88)/.2)));c1=mix(c1,cs,max(seat,hr));c1=mix(c1,inn*(1.6+2.*fract(vR*7.))*vec3(1.05,.95,.9),max(hd,sho)*who);}
   e+=c1*mix(vec3(.62,.68,.66),vec3(.3),step(vL.x,x0-.5)*step(.5,fract(vR*5.3)))+WARM*uNight*.012;}
  else if(M==2){al=mix(vec3(.013),vec3(.05,.046,.04),dz*.7);sp=.35;F=.03;}
  else if(M==3){al=vec3(.09,.092,.095);F=.55;sp=mix(.95,.5,dz);}
  else if(M==4){al=vec3(.35);F=.3;sp=1.;e+=vec3(1.,.96,.88)*lon*(1.2+7.*uNight+2.*uCloud);}
  else if(M==5){al=vec3(.2,.008,.006);F=.06;sp=1.;e+=vec3(1.,.045,.02)*lon*(.12+1.9*uNight+bk*(2.6+1.5*uNight));}
  else if(M==15){float g=floor(vR*55.99);vec3 t=texture(uAu,vec2(1536.+(mod(g,4.)+clamp(vM.y,.01,.99))*128.,640.+(floor(g/4.)+clamp(vM.z,.02,.98))*27.)/vec2(2048.,1024.)).rgb;al=t*.8*mix(vec3(1.),vec3(1.,.72,.05),tax);F=.04;sp=.4;e+=al*.3*lon*uNight*step(vL.x,0.);}
  else if(M==20){al=vK.rgb;sp=vK.a;F=.04;al=mix(al,vec3(.1,.09,.075),dz*.6);}
  else if(M==22){vec3 t=texture(uAu,vM.yz).rgb;al=t;sp=vK.a*.8;F=.05;al=mix(al,vec3(.1,.09,.075),dz*.45);}
  else if(M==24){vec3 t=texture(uAu,vM.yz).rgb;float r=step(t.g*2.2,t.r);al=t*.9;sp=1.;F=.06;e+=vL.x>0.?vec3(1.,.96,.88)*dot(t,t)*.33*lon*(1.4+7.*uNight+2.*uCloud):vec3(1.,.045,.02)*t.r*r*lon*(.3+2.6*uNight+bk*4.);}
 }
 else if(M==0){sp=.55;F=.045;sn=smoothstep(.72,.9,N.z)*smoothstep(.2,.55,uSnow)*(vF>.5?.3:1.);if(vF>1.5&&vF<2.5&&N.z<.6){vec2 q=vec2(vL.y*2.45/.1,vL.z*3.35/.1),i=floor(q);float d=smoothstep(.36,.1,length(fract(q)-.5))*(.4+.6*sin(uT*2.+h2(i)*30.));al*=.6;e+=mix(vec3(.6,.79,1.),vec3(1.,.66,.27),step(.5,fract(i.y*.5)))*max(d,0.)*(.3+2.6*uNight);}}                       /* carrozzeria */
 else if(M==1){al=vec3(.012,.014,.017);F=.09;sp=1.;if(vF>.5&&vF<9.){}e+=vec3(.02)*uNight;}                         /* vetro */
 else if(M==2)al=vec3(.018);else if(M==3){al=vec3(.3,.31,.33);sp=.6;F=.2;}
 else if(M==4){float on=vF>.5?1.:0.;al=vec3(.6);e+=vec3(1.,.96,.86)*on*(.6+7.*uNight+2.*uCloud);sp=.4;F=.05;}      /* fari */
 else if(M==5){float on=vF>.5?1.:0.;al=vec3(.22,.01,.008);e+=vec3(1.,.05,.02)*on*(.5+2.6*uNight);sp=.4;}           /* luci dietro */
 else if(M==6){al=vec3(.75,.7,.6);e+=vec3(1.,.68,.36)*uLamp*uNight*3.4;}                                            /* vetro del lampione */
 else if(M==7){al=vec3(.022,.03,.026)*(.8+.5*vn(vL.zx*vec2(9.,30.)));sp=.35;F=.04;sn=smoothstep(.6,.9,N.z)*uSnow;}  /* ghisa */
 else if(M==8){float bk=fb(vec2(atan(vL.y,vL.x)*4.+vL.x*9.,vL.z*2.4))*.7+vn(vec2(vL.x*31.+vL.y*27.,vL.z*7.))*.5;al=mix(vec3(.034,.03,.026),vec3(.12,.11,.095),bk);float hb=bk;if(uMo>.5){vec4 fc=foto(vec2(atan(vL.y,vL.x)*.32,vL.z/1.5),13.);al=vec3(.072,.064,.054)*fc.rgb*(.7+.6*bk);hb=fc.a*1.4;}N=bump(N,P,hb*.02*smoothstep(26.,6.,length(P)));sn=smoothstep(.25,.7,N.z)*uSnow*.95;wrap=.35;if(vM.y>90.){}} /* corteccia */
 else if(M==25){ /* dentro il tram */
  int c=int(vM.y+.5);vec3 a2=c==0?vec3(.5,.5,.47):c==1?vec3(.66):c==2?vec3(1.):c==3?mix(vec3(.028,.055,.135),vec3(.1,.105,.12),step(.86,fract(vL.z*3.35/.36+.12)))*(.8+.5*vn(vL.xy*vec2(300.,90.))):c==4?vec3(.78,.5,.02):c==5?vec3(.085,.085,.09):c==6?vec3(.03):vec3(.4,.41,.4);
  al=vec3(0.);e+=a2*bordo((vF>1.5?.62:1.)*(c>5?.3:1.))*mix(.42,1.,smoothstep(.13,.62,vL.z))*(c==1?1.:.62+.38*abs(dot(N,normalize(vec3(.25,.45,.86)))));if(c==2)e+=vec3(1.,.95,.86)*(.35+2.1*uNight);if(c==3||c==4){sp=.3;F=.04;}}
 else if(M==26||M==27){al=vec3(0.);F=.08;sp=M==27?.8:1.;if(uVet<.5)discard;}                                                       /* parabrezza */
 else if(M==9){ /* fianco del tram: giallo sotto, finestre trasparenti, luminarie su quelli di Natale */
  float x=vM.y,z=vL.z;float pl=step(.27,z)*step(z,.7);float cx=fract(x/1.7),mu=step(.035,cx)*step(cx,.965);float dr=step(.4,fract(x/4.25))*step(fract(x/4.25),.66);if(dr>.5){pl=step(.1,z)*step(z,.74);mu=step(.03,abs(fract(x/.55)-.5)*.55*2.);}
  al=mix(vec3(.86,.55,.02),vec3(.8,.8,.77),step(.72,z))*(vF>1.5?.55:1.);if(z<.09)al=vec3(.05);al*=.92+.12*vn(vec2(x*.7,z*3.));sp=.5;F=.05;float gl=pl*mu;
  bool den=dot(vN,V)>0.;if(den){al=vec3(0.);e+=(z>.735&&z<.825&&fract(x/1.05)>.1?mix(vec3(.6,.58,.54),.5+.5*cos(6.283*(h1(floor(x/1.05)*3.7+vR*9.)+vec3(0.,.33,.67))),.22)*(.7+.35*vn(vec2(x*9.,z*60.))):vec3(.47,.47,.44))*bordo(vF>1.5?.62:1.)*mix(.4,1.,smoothstep(.12,.6,z));sp=0.;F=0.;}
  if(vF>1.5&&!den){float zm=z*3.35,pw=fwidth(x)+fwidth(zm)+1e-4,lon2=smoothstep(.02,.075,pw),nt=.3+.7*uNight;
   vec2 q=vec2(x/.105,zm/.062),i=floor(q),f=fract(q)-.5;float zo=max(step(.1,z)*step(z,.255),step(.728,z)*step(z,.9)),tw=.5+.5*sin(uT*(1.3+2.2*h1(i.x))+h2(i)*30.);
   float sx=(fract(x/3.4)-.5)*3.4,sz=zm-.595,R=length(vec2(sx,sz)),th=atan(sz,sx),ra=abs(sin(th*3.))*R*.36,br=abs(abs(fract(R/.1)-.5)*.1-ra*.9);float st=step(z,.3)*step(R,.3)*max(smoothstep(.02+pw,.004,ra),smoothstep(.014+pw,.003,br)*step(ra,.05)*step(.08,R));
   float d=mix(smoothstep(.4,.1,length(f*vec2(1.7,1.))),.17,lon2)*step(.2,h2(i+3.))*zo*step(.33,R+step(.3,z));vec3 hu=mix(vec3(.6,.79,1.),vec3(.16,.36,1.),step(.62,h1(i.x*.371)));e+=hu*d*(.35+.65*tw)*(.25+2.5*uNight);
   e+=vec3(.9,.95,1.)*st*(.5+3.4*uNight)*(.75+.25*sin(uT*2.6+floor(x/3.4)*1.7));
   float r=min(min(abs(z-.098),abs(z-.262)),min(abs(z-.716),abs(z-.905))),on2=.6+.4*sin(x*.9-uT*2.4);float g=mix(smoothstep(.0105,.003,r)*smoothstep(.44,.18,abs(fract(x/.075)-.5)),smoothstep(.014,.002,r)*.42,lon2);e+=vec3(1.,.66,.27)*g*on2*(.4+4.2*uNight);
   float fw=min(abs(cx-.035),abs(cx-.965))*1.7,wi=step(.27,z)*step(z,.7)*(1.-dr);e+=vec3(1.,.74,.38)*wi*mix(smoothstep(.034,.008,fw)*smoothstep(.44,.18,abs(fract(zm/.075)-.5)),smoothstep(.05,.0,fw)*.35,lon2)*(.3+3.*uNight);}
  if(gl>.5){if(uVet<.5){if(max(e.r,e.b)<.14||den)discard;}else{al=e=vec3(0.);F=.08;sp=1.;}}else if(uVet>.5)discard;}
 else if(M==10){al=vec3(.72,.74,.74);sn=uSnow*.5;}
 else if(M==21){float q=vL.y/.115,i=floor(q),x=vL.x/2.3+h1(i*3.7)*5.,k=h1(i*1.9+floor(x)*7.3),px=fwidth(vL.y)+.001,j=min(abs(fract(q)-.5)*-.115+.0575,(.5-abs(fract(x)-.5))*2.3);al=mix(vec3(.15,.092,.052),vec3(.27,.175,.105),k)*(.72+.5*vn(vec2(vL.x*2.3+k*9.,vL.y*70.)));al*=mix(mix(.86,.2,smoothstep(.05,.01,px)),1.,smoothstep(.002,.005+px*.7,j));al*=1.-.3*uWet;sp=.12+.6*uWet;F=.035;sn=uSnow*.7;} /* tavole del ponte */
 else if(M==11){al=vC*.6;wrap=.4;}                                                                                 /* piume */
 else if(M==13){al=vec3(.018,.05,.026)*(.6+.8*vn(vL.xz*31.+vL.y*17.));sn=smoothstep(.35,.8,N.z)*uSnow;wrap=.5;}
 else if(M==14){float x=vM.y,z=vM.z,mu=step(.05,abs(fract(x/1.3)-.5)*1.3*2.)*step(.2,z)*step(z,.86);al=mix(vec3(.75,.75,.72),vec3(.012),mu);e+=mix(vec3(1.,.7,.38),vec3(1.,.85,.62),h1(floor(x/1.3)+vR*9.))*mu*(.05+.95*uNight)*(.45+.55*vn(vec2(x*3.,z*8.)));F=.06;sp=.7;}
 else if(M==15){al=vec3(.72);e+=vec3(.12)*uNight*step(.5,vF);}
 else if(M==16){int c=int(vM.y+.5);al=c==0?vec3(.11,.055,.025)*(.7+.6*vn(vec2(vL.x*3.,vL.y*3.+vL.z*40.))):c==1?vec3(.42,.02,.018):c==2?vec3(.8,.5,.03):c==3?vec3(.02,.07,.3):c==4?vec3(.27,.28,.28):c==5?vec3(.62,.62,.6):c==6?vec3(.02,.06,.04):c==7?vec3(.3,.29,.27)*(.75+.5*vn(vL.xy*9.+vL.z*7.)):c==8?vec3(.017,.018,.02):c==9?vec3(.03,.13,.3):c==10?vec3(.13,.42,.03):c==11?vec3(.2,.205,.21):c==12?vec3(.12,.15,.16):c==13?vec3(.1,.2,.3):c==14?vec3(.052,.036,.06):vec3(.03);
  sp=c==7||c==0?.12:c==12?1.:.5;F=c==12?.12:c==7||c==0?.02:.045;sn=smoothstep(.5,.85,N.z)*uSnow*.95;if(c==13)e+=vec3(.35,.7,1.)*(.35+.9*uNight)*(.6+.4*step(.3,fract(vL.z*17.)));al*=.9+.2*vn(vL.yz*vec2(7.,4.)+vL.x*5.);}      /* arredo verniciato */
 else if(M==19){al=vC*(.8+.25*vn(vL.xy*40.));wrap=.5;sp=.25*uWet;F=.03;e+=vC*(uAmb*.18+lamps(P,-N,.2)*.2);}                              /* tela dell'ombrello */
 else if(M==17){vec2 q=vec2(vM.y*7.,vM.z*2.1);vec2 i=floor(q),f=fract(q);float r=h2(i+vR*17.),b=step(.03,f.x)*step(f.x,.97)*step(.025,f.y)*step(f.y,.975);vec3 bg=.62*(.5+.5*cos(6.283*(r+vec3(0.,.33,.67))))*vec3(1.,.85,.8)+.04,fg=r>.5?vec3(.85,.82,.74):vec3(.05,.05,.07);float t1=step(.66,f.y)*step(f.y,.86)*step(.12,f.x)*step(f.x,.88)*step(.25,vn(vec2(f.x*26.,i.x*3.+i.y)+r*9.)),t2=step(.1,f.y)*step(f.y,.3)*step(.14,f.x)*step(f.x,.8)*step(.5,fract(f.y*22.))*step(.3,vn(vec2(f.x*40.,floor(f.y*22.)+r*50.))),pic=smoothstep(.27,.25,length((f-vec2(.5,.48))/vec2(1.,1.35)))*step(.35,h1(r*7.));al=mix(bg,mix(fg,bg.gbr,.4),pic*.8);al=mix(al,fg,max(t1,t2));al=mix(vec3(.3,.29,.26),al,b)*(.8+.3*vn(vL.xz*9.));sp=.12;F=.03;} /* manifesti */
 else if(M==18){vec2 f=vM.yz;float r=floor(vR*6.);vec3 a1=.5+.5*cos(6.283*(r*.17+vec3(.0,.33,.67))),a2=.5+.5*cos(6.283*(r*.17+.35+vec3(.0,.33,.67)));al=mix(a1,a2,smoothstep(.2,.9,f.y+.2*sin(f.x*5.+r)));float pic=smoothstep(.3,.28,length((f-vec2(.5,.52))/vec2(1.1,.8)));al=mix(al,vec3(.95,.92,.85)*(.7+.3*f.y),pic*.75);float t=step(.8,f.y)*step(f.y,.9)*step(.12,f.x)*step(f.x,.86)*step(.28,vn(vec2(f.x*22.,r)));al=mix(al,vec3(.98),t);e+=al*(.12+1.15*uNight);al*=.5;sp=.8;F=.05;}             /* pannello luminoso della pensilina */
 else if(M==12){al=vec3(.9,.62,.03);sp=.4;F=.04;e+=vec3(1.,.7,.12)*uNight*.9;}                                     /* insegna del taxi */
 al=mix(al,vec3(.8,.86,.95),sn);
 vec3 L=uAmb*(.62+.38*N.z)*aoc+uSunC*shade(P,N)*max(dot(N,uSun),0.)+lamps(P,N,wrap);vec3 c=al*L+e;
 if(F>0.){vec3 R=reflect(-V,N);float f=F+(1.-F)*pow(1.-clamp(dot(N,V),0.,1.),5.);c+=(nu?envc(R,.02)*mix(.45,1.,aoc):M==27?sky(vec3(R.xy,abs(R.z)))*.7:env(R))*f*sp*(1.-sn);for(int i=0;i<14;i++){if(i>=uLn)break;vec3 d=normalize(uLp[i].xyz-P);c+=WARM*uLp[i].w*pow(max(dot(R,d),0.),90.)*.012*sp*(1.-sn);}c+=uSunC*pow(max(dot(R,uSun),0.),160.)*sp*.8*shade(P,N)*(1.-sn);}
 if(uVet>.5){float f=F+(1.-F)*pow(1.-clamp(dot(N,V),0.,1.),5.),a=clamp((M==26?.24:M==27?.015:.1)+f*.95,0.,.97);o=vec4(fog(c/a,P)*a,a);return;}
 o=vec4(fog(c,P),1.);}`;

  /* ================= persone: corpo articolato, passo vero ================= */
  const MAN_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uMir,uPlane,uT;layout(location=0)in vec3 a;layout(location=1)in vec3 n;layout(location=2)in vec2 m;layout(location=3)in vec4 i;layout(location=4)in vec4 s;layout(location=5)in vec4 c;layout(location=6)in vec4 d;
out vec3 vP,vN,vL;out vec3 vC,vD;flat out float vM;out float vClip;` + MIR + `
vec3 rx(vec3 p,vec3 o,float t){float c=cos(t),z=sin(t);p-=o;return vec3(p.x*c+p.z*z,p.y,-p.x*z+p.z*c)+o;}
void main(){vec3 p=a,k=n;float f=s.w,g=c.w;int b=int(m.y+.5);float A=.52*g;float sg=b==1||b==3||b==5?1.:-1.;float ph=f+(sg>0.?0.:3.14159);
 if(b==1||b==2||b==3||b==4){float hip=sin(ph)*A,kn=max(0.,sin(ph+1.15))*.95*g+.04;vec3 H=vec3(0.,sg*.095,.93),N0=vec3(0.,sg*.095,.5);if(b==3||b==4){p=rx(p,N0,kn);k=rx(k,vec3(0.),kn);}p=rx(p,H,-hip);k=rx(k,vec3(0.),-hip);}
 else if(b>=5&&b<=8){float sw=(b==5||b==7)?-1.:1.;float sh=sin(f+(sw>0.?0.:3.14159))*.42*g*(1.-d.w),el=.35+.25*g+d.w*1.1;vec3 S=vec3(0.,-sw*.2,1.42),E=vec3(0.,-sw*.24,1.14);if(b>=7){p=rx(p,E,-el);k=rx(k,vec3(0.),-el);}p=rx(p,S,-sh-d.w*.35);k=rx(k,vec3(0.),-sh-d.w*.35);}
 else{float tw=sin(f)*.07*g;float co=cos(tw),si=sin(tw);p.xy=mat2(co,si,-si,co)*p.xy;if(b==9&&p.z<1.){float sf=sin(f),s0=sf>0.?.095:-.095,lx=(.95-p.z)*tan(abs(sf)*A)+.115,wF=smoothstep(.24,.05,abs(a.y-s0)),wB=smoothstep(.24,.05,abs(a.y+s0));if(a.x>=0.)p.x=max(p.x,mix(p.x,lx,wF));else p.x=min(p.x,-mix(-p.x,lx*.92,wB));p.x+=sin(f*2.+p.y*9.)*.02*(1.-p.z)*g;}}
 p.z+=abs(cos(f))*.035*g-.02*g;p*=vec3(s.x,s.y,s.z);float z=cos(i.w),t=sin(i.w);vec3 q=vec3(p.x*z-p.y*t,p.x*t+p.y*z,p.z)+i.xyz+uOff;vP=q;vClip=mir(q);vN=vec3(k.x*z-k.y*t,k.x*t+k.y*z,k.z);vL=a;vM=m.x;vC=c.rgb;vD=d.rgb;gl_Position=VP*vec4(q,1.);}`;
  const MAN_F = HEAD + COM + `in vec3 vP,vN,vL,vC,vD;flat in float vM;in float vClip;out vec4 o;
void main(){if(vClip<0.)discard;vec3 P=vP,V=normalize(-P),N=normalize(vN);if(dot(N,V)<0.)N=-N;int M=int(vM+.5);vec3 al=vC;if(M==1)al=vec3(.055,.06,.08)*(.7+vD.r);else if(M==2)al=mix(vec3(.62,.4,.29),vec3(.4,.24,.16),step(.8,vD.g));else if(M==3)al=vec3(.03,.02,.014)+vec3(.16,.09,.04)*step(.5,vD.g)*vD.b;else if(M==4)al=vec3(.025,.02,.018);else if(M==5)al=vD*vec3(.75,.35,.3)+.03;else if(M==6)al=mix(vD.brg,vC,.3)*.7+.02;
 if(M==2&&vL.z>1.5){float fx=step(.035,vL.x);vec2 e=vec2(abs(vL.y)-.031,vL.z-1.648);al*=1.-.8*fx*smoothstep(1.,.45,length(e/vec2(.018,.009)));al*=1.-.55*fx*smoothstep(1.,.5,length((e-vec2(0.,.021))/vec2(.022,.006)));al=mix(al,al*vec3(.85,.4,.4),fx*smoothstep(1.,.5,length(vec2(vL.y,vL.z-1.573)/vec2(.026,.0095))));al*=1.-.22*fx*smoothstep(.03,.0,abs(vL.y))*smoothstep(1.6,1.585,vL.z)*step(1.578,vL.z);al=mix(al,al*vec3(1.12,.8,.76),.6*fx*smoothstep(1.,.2,length((vec2(abs(vL.y)-.045,vL.z-1.605))/vec2(.028,.022))));}
 al*=M==2?1.:.86+.24*vn(vL.yz*46.+vL.x*31.);if(M==0){al*=.9+.16*sin(vL.y*26.+vL.z*5.)*smoothstep(1.3,.7,vL.z);al*=.72+.28*smoothstep(.0,.02,abs(vL.y))*1.;al*=.86+.14*step(.03,abs(fract(vL.z*4.2)-.5));}
 float rim=pow(1.-max(dot(N,V),0.),3.);vec3 L=uAmb*(.6+.4*N.z)+uSunC*shade(P,N)*max(dot(N,uSun),0.)+lamps(P,N,.3)+vec3(1.,.72,.42)*uShop*uNight*.1;vec3 c=al*L+rim*(uAmb*.12+lamps(P,-V,.8)*.05);c=mix(c,vec3(.7,.75,.85)*L,smoothstep(.55,.95,N.z)*uSnow*.28);o=vec4(fog(c,P),1.);}`;

  /* ================= luci sospese, aloni, neve, pioggia, vapore ================= */
  const GLO_V = HEAD + `uniform mat4 VP;uniform vec3 uOff,uRi,uUp;uniform float uMir,uPlane,uT;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 c;out vec2 vA;out vec3 vC;out float vClip;` + MIR + `
void main(){vec3 p=i.xyz+uOff;float d=length(p);vClip=mir(p);float tw=c.w<0.?1.:.35+.65*smoothstep(-.2,.6,sin(uT*(1.3+fract(c.w*7.)*1.6)+c.w*60.));vA=a;vC=c.rgb*tw*(c.w<-1.5?smoothstep(2600.,1500.,d):smoothstep(260.,120.,d));float r=max(i.w,d*.0016);vC*=min(1.,(i.w*i.w)/(r*r)*1.6);p+=(uRi*a.x+uUp*a.y)*r;gl_Position=VP*vec4(p,1.);gl_Position.z-=.0006*gl_Position.w;}`;
  const GLO_F = HEAD + `in vec2 vA;in vec3 vC;in float vClip;out vec4 o;void main(){if(vClip<0.)discard;float r=length(vA);float a=pow(max(1.-r,0.),2.4);o=vec4(vC*a,0.);}`;
  const SNO_V = HEAD + `uniform mat4 VP;uniform vec3 uCam,uV3,uOfs;uniform float uT,uPx,uRain;uniform vec4 uLp[14];uniform int uLn;layout(location=0)in vec4 a;out float vA;out vec3 vC;
void main(){vec3 B=vec3(26.,26.,17.);float sp=uRain>.5?1.:(.7+.6*a.w);vec3 w=a.xyz*B+uOfs*sp;if(uRain<.5){w.x+=sin(uT*(.6+a.w)+a.w*50.)*.45;w.y+=cos(uT*(.5+a.y)+a.x*50.)*.45;}vec3 p=mod(w-uCam,B)-B*.5;p.z+=2.;float d=length(p);gl_Position=VP*vec4(p,1.);gl_PointSize=clamp(uPx*(uRain>.5?.02:.028+.024*a.w)/max(gl_Position.w,.12),1.,uPx*.05);vA=smoothstep(13.,8.,d)*smoothstep(.25,1.1,d);vC=vec3(0.);for(int i=0;i<6;i++){if(i>=uLn)break;vec3 q=uLp[i].xyz-p;vC+=vec3(1.,.66,.36)*uLp[i].w/(dot(q,q)+2.5);}}`;
  const SNO_F = HEAD + `uniform vec3 uAmb;uniform float uRain;in float vA;in vec3 vC;out vec4 o;void main(){vec2 p=gl_PointCoord*2.-1.;float r=length(p),a=smoothstep(1.,.15,r)*vA;o=vec4((uAmb*1.05+vC*.42)*a*.9,a*(uRain>.5?.2:.72));}`;
  const RAI_V = HEAD + `uniform mat4 VP;uniform vec3 uCam,uV3,uRi,uOfs;uniform float uT,uPx,uLen;uniform vec4 uLp[14];uniform int uLn;layout(location=0)in vec2 q;layout(location=1)in vec4 a;out float vA;out vec2 vQ;out vec3 vC;
void main(){vec3 B=vec3(17.,17.,11.);vec3 v=uV3*(.82+.36*a.w);vec3 w=a.xyz*B+uOfs*(.82+.36*a.w);vec3 p=mod(w-uCam,B)-B*.5;p.z+=1.6;float d=length(p);vA=smoothstep(8.4,5.,d)*smoothstep(.7,2.6,d);vC=vec3(0.);for(int i=0;i<8;i++){if(i>=uLn)break;vec3 e=uLp[i].xyz-p;float r=dot(e,e)+1.2;vC+=vec3(1.,.66,.36)*uLp[i].w/r*(.35+2.4*pow(max(dot(normalize(p),e*inversesqrt(r)),0.),6.));}
 vec3 dir=normalize(v),sd=normalize(cross(dir,p));float wd=max(.0011+.0007*a.w,d/uPx*.75);vA*=min(1.,(.0014+.0007*a.w)/wd*1.6);p+=dir*(q.y*.5)*length(v)*uLen+sd*q.x*wd;vQ=q;gl_Position=VP*vec4(p,1.);}`;
  const RAI_F = HEAD + `uniform vec3 uAmb,uHor;in float vA;in vec2 vQ;in vec3 vC;out vec4 o;void main(){float a=vA*(1.-vQ.x*vQ.x)*smoothstep(1.,.55,abs(vQ.y));o=vec4((uAmb*.4+uHor*.06+vC*.42)*a,a*.32);}`;
  /* veli di pioggia o neve più lontani: due cilindri intorno, con le case vere davanti e dietro */
  const VEL_V = HEAD + `uniform mat4 VP;uniform float uR;layout(location=0)in vec2 a;out vec2 vA;out vec3 vP;void main(){float t=a.x*3.14159265;vA=vec2(t,a.y);vP=vec3(cos(t)*uR,sin(t)*uR,a.y*uR*.62+uR*.1);gl_Position=VP*vec4(vP,1.);}`;
  const VEL_F = HEAD + COM + `uniform float uR,uK,uSlant,uFall,uSn;in vec2 vA;in vec3 vP;out vec4 o;
float str(vec2 p,float f){float c=floor(p.x),r=h1(c*1.37+f*31.),y=p.y+r*23.,k=floor(y),q=h2(vec2(c,k)+f*7.),x=fract(p.x)-.5-(r-.5)*.5,w=max(.06,fwidth(p.x)*.8);y=fract(y);return smoothstep(w,0.,abs(x))*(.06/w)*smoothstep(0.,.35,y)*smoothstep(1.,.5,y)*step(q,.62)*(.4+q);}
float flk(vec2 p,float f){vec2 c=floor(p),q=fract(p)-.5;vec2 h=h22(c+f*7.);return smoothstep(.17,.05,length(q-(h-.5)*.55))*step(h.x,.5);}
void main(){float s=vA.x*uR,z=vP.z;float a=0.;if(uSn<.5){vec2 p=vec2(s+z*uSlant,z);a=str(vec2(p.x*3.4,p.y*1.3+uT*uFall*2.2),1.)+.8*str(vec2(p.x*5.3+3.,p.y*1.7+uT*uFall*2.7),2.);}else{vec2 p=vec2(s+z*uSlant*.5+sin(uT*.7+z)*.2,z);a=flk(vec2(p.x*2.2,p.y*2.2+uT*uFall*2.2),1.)+.8*flk(vec2(p.x*3.3+uT*.3,p.y*3.3+uT*uFall*3.3),2.);}
 a*=uK*smoothstep(1.,.62,abs(vA.y));vec3 c=uSn>.5?uAmb*1.05+lamps(vP,vec3(0.,0.,1.),.95)*.5:uAmb*1.05+uHor*.1+lamps(vP,vec3(0.,0.,1.),.95)*.8;o=vec4(c*a*(uSn>.5?.9:.5),a*(uSn>.5?.8:.45));}`;
  /* schizzi a terra: corona che si apre e ricade in un sesto di secondo */
  const SPL_V = HEAD + DEMF + `uniform mat4 VP;uniform vec3 uCam,uRi;uniform float uT,uN;layout(location=0)in vec2 q;layout(location=1)in vec4 a;out vec2 vQ;out float vL,vA;float hh(float n){return fract(sin(n*12.9898)*43758.5453);}
void main(){float t=uT*(3.4+a.w)+a.z*9.,k=floor(t),l=t-k;vec2 o=vec2(hh(a.x*91.+k*.37),hh(a.y*77.+k*.61))*2.-1.;float R=11.;vec2 w=floor(uCam.xy/R)*R+(o*1.5+.5)*R;vec2 e=w-uCam.xy;float d=length(e);vec3 p=vec3(e,ground(w)-uCam.z);float r=mix(.012,.05,sqrt(l))*(.7+.8*a.w);p+=uRi*q.x*r+vec3(0.,0.,(q.y*.5+.5)*r*1.5*(1.-l*.4));vQ=q;vL=l;vA=smoothstep(R*1.4,R*.6,d)*smoothstep(.5,1.3,d);gl_Position=VP*vec4(p,1.);gl_Position.z-=.0004*gl_Position.w;}`;
  const SPL_F = HEAD + `uniform vec3 uAmb,uHor;in vec2 vQ;in float vL,vA;out vec4 o;void main(){float x=vQ.x,y=vQ.y*.5+.5,h=.75*(1.-x*x*.7)*(1.-vL*.3);float cr=smoothstep(.16,.0,abs(abs(x)-.35-.5*y*vL-.1))*step(y,h),dr=smoothstep(.13,.04,length(vec2(abs(x)-.55-.3*vL,y-.55+vL*vL*.6)))+smoothstep(.1,.03,length(vec2(x*.9,y-.8+vL*.6)));float a=clamp(cr*.7+dr,0.,1.)*vA*(1.-vL);o=vec4((uAmb*.62+uHor*.1)*a,a*.4);}`;
  /* il fiato, quando fa freddo */
  const BRE_V = HEAD + `uniform mat4 VP;uniform vec3 uOff,uRi;uniform float uT;uniform vec2 uWv;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 k;out vec2 vA;out float vO,vS;out vec3 vP;
void main(){float T=k.z,l=fract(uT/T+k.y)*T/1.7;float g=1.-exp(-l*2.6);vec3 p=i.xyz+uOff+vec3(cos(i.w),sin(i.w),-.12)*g*.34+vec3(uWv*l*.35,l*.07);float r=mix(.02,.15,g)*(1.+l*.5);vA=a;vS=k.y*31.+floor(uT/T+k.y);vO=l<1.?smoothstep(0.,.1,l)*pow(1.-l,1.5)*k.x*smoothstep(.1,.5,length(p)):0.;p+=(uRi*a.x+vec3(0.,0.,1.)*a.y)*r;vP=p;gl_Position=VP*vec4(vO>0.?p:vec3(0.,0.,-99.),1.);}`;
  const BRE_F = HEAD + COM + `in vec2 vA;in float vO,vS;in vec3 vP;out vec4 o;void main(){float r=length(vA),n=fb(vA*2.3+vS);float a=smoothstep(1.,.05,r+(n-.45)*1.1)*vO*.5;vec3 c=uAmb*1.7+uSunC*.35*(.4+.6*pow(max(dot(normalize(vP),uSun),0.),4.))+lamps(vP,normalize(-vP),.9)*.55;o=vec4(c*a,a);}`;
  const SMO_V = HEAD + `uniform mat4 VP;uniform vec3 uOff,uRi,uUp;uniform float uT;uniform vec2 uWv;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 k;out vec2 vA;out float vO,vS;out vec3 vP;
void main(){float l=fract(uT*k.x+k.y);vec3 p=i.xyz+uOff+vec3(uWv*(l*2.+l*l*5.),l*6.5*(.4+i.w)/(1.+length(uWv)*.25));float r=mix(.25,2.3,sqrt(l))*i.w;vA=a;vS=k.y*17.;vO=smoothstep(0.,.12,l)*pow(1.-l,1.6);p+=(uRi*a.x+uUp*a.y)*r;vP=p;gl_Position=VP*vec4(p,1.);}`;
  const SMO_F = HEAD + COM + `in vec2 vA;in float vO,vS;in vec3 vP;out vec4 o;void main(){float r=length(vA);float n=fb(vA*1.7+vec2(vS,-uT*.35+vS));float a=smoothstep(1.,.1,r+(n-.45)*.9)*vO*.34;vec3 c=uAmb*1.5+uSunC*.2+lamps(vP,vec3(0,0,-1),.9)*.4+WARM*uLamp*uNight*.02;o=vec4(c*a,a);}`;

  /* ================= insegne, targhe, frecce ================= */
  /* ================= ghiaccio: pista levigata, lago gelato, balaustra ================= */
  const GHI_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;layout(location=0)in vec3 a;layout(location=1)in vec3 n;layout(location=2)in vec2 u;out vec3 vP;out vec2 vN,vU;flat out float vK;void main(){vP=a+uOff;vN=n.xy;vK=n.z;vU=u;gl_Position=VP*vec4(vP,1.);}`;
  const GHI_F = HEAD + COM + `uniform sampler2D uRf;uniform vec2 uRes;uniform float uRfOn,uPieno;in vec3 vP;in vec2 vN,vU;flat in float vK;out vec4 o;
float righe(vec2 w,float px){float s=0.;for(int i=0;i<5;i++){float a=float(i)*1.27+.4;vec2 d=vec2(cos(a),sin(a)),q=vec2(dot(w,d),dot(w,vec2(-d.y,d.x)));q.y+=sin(q.x*.21+float(i)*2.4)*1.3+vn(q*.11+float(i)*7.)*3.;float f=q.y*(1.1+.35*float(i)),r=floor(f),l=abs(fract(f)-.5+(h1(r*3.1+float(i))-.5)*.7);s+=smoothstep(.022+px*1.6,.0,l)*smoothstep(.35,.75,vn(vec2(q.x*.23+r*5.3,r*2.7)))*(.35+.65*h1(r*7.7));}return s;}
void main(){vec3 P=vP,V=normalize(-P);float D=length(P);int k=int(vK+.5);
 if(k>=2){vec3 N=k==3?vec3(0.,0.,1.):vec3(vN,0.);if(dot(N,V)<0.&&k==2)N=-N;vec3 c=vec3(.74,.76,.78);float h=vU.y,px=fwidth(h)+1e-4;if(k==2){c=mix(c,vec3(.72,.5,.05),smoothstep(.2+px,.2-px,h));if(h<0.)c=vec3(.16,.15,.14);float j=abs(fract(vU.x/2.4)-.5)*2.4;c*=1.-.45*smoothstep(.012+px,.0,j);c*=.86+.14*vn(vec2(vU.x*3.,h*9.));}else c=vec3(.08,.16,.34);vec3 L=uAmb*.85+uSunC*shade(P,N)*max(dot(N,uSun),0.)+lamps(P,N,.3);o=vec4(fog(c*L,P),1.);return;}
 vec2 w=P.xy+uCam.xy;float px=max(fwidth(w.x),fwidth(w.y)),nv=fb(w*.16+3.),gr=vn(w*7.)*.5+vn(w*17.)*.3;vec3 N=normalize(vec3((vn(w*1.3)-.5)*.018,(vn(w*1.3+9.)-.5)*.018,1.));float R0;vec3 c;
 if(k==1){float s=righe(w,px)*(1.-smoothstep(.015,.09,px));float ne=smoothstep(.5,.78,nv+.18*gr);c=mix(vec3(.50,.59,.66),vec3(.8,.84,.88),clamp(s*.55+ne*.5,0.,1.));c*=.94+.08*gr;R0=.055*(1.-.7*clamp(s+ne,0.,1.));}
 else{float ne=smoothstep(.42,.7,nv+.12*gr),cr=smoothstep(.02,.0,abs(fb(w*.21+11.)-.47));c=mix(vec3(.13,.165,.18),vec3(.6,.65,.69),ne*.8);c+=vec3(.12)*cr;R0=.05*(1.-.8*ne);}
 float F=R0+(1.-R0)*pow(1.-max(dot(N,V),0.),5.)*.75;vec3 rf;if(uRfOn>.5){vec2 sc=gl_FragCoord.xy/uRes;float jt=fract(52.98*fract(dot(gl_FragCoord.xy,vec2(.0671,.00584))));rf=vec3(0.);for(int i=0;i<4;i++){float t=(float(i)+jt-1.5)*.011;rf+=min(textureLod(uRf,clamp(sc+vec2((gr-.4)*.006,t),.002,.998),1.6).rgb,vec3(4.));}rf*=.25;}else{vec3 R=reflect(-V,N);R.z=abs(R.z);rf=sky(R);}
 vec3 L=uAmb*.92+uSunC*shade(P,N)*max(dot(N,uSun),0.)+lamps(P,N,.1);if(k==1)L+=vec3(.95,.97,1.)*uNight*.2*uPieno;o=vec4(fog(c*L*(1.-F)+rf*F*1.25,P),1.);}`;

  /* ================= vetrine vere: un riquadro per negozio, davanti al muro, all'altezza vera del marciapiede ================= */
  const VET_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uMir,uPlane;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 k;layout(location=3)in vec4 r;layout(location=4)in vec4 e;
invariant gl_Position;out vec2 vQ;out vec3 vP,vN;flat out vec4 vI,vR,vE;out float vClip;` + MIR + `
void main(){vec3 n=vec3(k.xy,0.),t=vec3(-k.y,k.x,0.);float y=a.y>0.?k.z:-1.1;vec3 p=i.xyz+uOff+t*a.x*i.w+vec3(0.,0.,y)+n*.075;vP=p;vClip=mir(p);vN=n;vQ=vec2(a.x*i.w,y);vI=vec4(i.w,k.z,k.w,0.);vR=r;vE=e;gl_Position=VP*vec4(p,1.);}`;
  const VET_F = HEAD + COM + FOTO + `uniform sampler2D uTx,uIn;uniform vec4 uInO;in vec2 vQ;in vec3 vP,vN;flat in vec4 vI,vR,vE;in float vClip;out vec4 o;` + STANZA + `
vec3 unp(float f){vec3 c=vec3(floor(f/65536.),floor(mod(f,65536.)/256.),mod(f,256.))/255.;return c*c;}
/* locale fotografato: la foto sta sulla parete di fondo e prosegue specchiata su fianchi, soffitto e pavimento */
vec3 locale(vec2 p,vec3 d,vec2 s,float D,float ti,vec2 gx,vec2 gy){vec3 oo=vec3(p,0.),iv=1./(d+vec3(1e-4)),B=vec3(s,D),t=max(-oo*iv,(B-oo)*iv);float k=min(t.x,min(t.y,t.z));vec3 h=oo+d*k;float f=clamp((D-h.z)/D,0.,1.),sh=1.;vec2 q=h.xy/s;
 if(k<t.z){if(k==t.x){q.x=d.x<0.?f*.42:1.-f*.42;sh=.8-.42*f;}else{q.y=d.y<0.?f*.2:1.-f*.26;sh=d.y<0.?.72-.3*f:.8-.3*f;}}
 float as=s.x/s.y/1.5;if(as<1.)q.x=.5+(q.x-.5)*as;else q.y=.42+(q.y-.42)/min(as,1.6);
 q=clamp(vec2(q.x,1.-q.y),.006,.994);vec2 g=vec2(mod(ti,uInO.x),floor(ti/uInO.x)),c=1./uInO.xy;float z=1.+h.z/max(length(p)+2.,2.);vec3 c3=textureGrad(uIn,(g+q)*c,gx*c/s*z,gy*c/s*z).rgb;return c3*c3*sh*(.72+.5*smoothstep(1.5,.0,abs(h.x/s.x-.5)*2.));}
void main(){if(vClip<0.)discard;vec3 P=vP,V=normalize(-P),N=normalize(vN);if(dot(N,V)<=0.)discard;
 float hw=vI.x,H=vI.y,sd=vI.z,m=vE.x,lit=vE.y,ins=step(1.99,vE.y);lit-=2.*ins;int st=int(mod(m,8.));float ti=mod(floor(m/8.),64.);int tn=int(mod(floor(m/512.),4.)),dr=int(mod(floor(m/2048.),4.)),gk=int(mod(floor(m/8192.),4.));bool chiuso=mod(floor(m/32768.),2.)>.5;
 vec3 T=vec3(-N.y,N.x,0.);float x=vQ.x,y=vQ.y;vec2 gx=dFdx(vQ),gy=dFdy(vQ);float px=length(vec2(length(gx),length(gy)))*.75+1e-4,w=max(px*1.6,.007),det=1.-smoothstep(.02,.1,px),mid=1.-smoothstep(.12,.5,px);
 vec3 v=vec3(dot(V,T),V.z,max(dot(V,N),.05)),di=vec3(-v.xy,v.z),cp=unp(vE.z),cs=unp(vE.w),c=cp,e=vec3(0.),tint=tn==0?vec3(1.,.86,.66):tn==1?vec3(1.,.95,.86):vec3(.95,.98,1.);float hh=0.,gl=0.,ao=1.,rg=.05;bool fo=uMo>.5&&px<.5;
 if(st==3){ /* bancomat murato */
  vec2 q=vec2(x,y-1.42);float b=max(abs(q.x)-.46,abs(q.y)-.74);if(b>0.)discard;float hd=y-1.86;c=mix(vec3(.5,.51,.53),cs,.25);c*=.75+.25*smoothstep(0.,.03,-b);hh=.03*smoothstep(0.,.02,-b);
  if(hd>0.){c=cs;vec2 z=vec2(q.x/.84+.5,.5-(y-2.01)/.13);if(vR.z>vR.x&&z.x>0.&&z.x<1.&&z.y>0.&&z.y<1.){vec4 t=textureGrad(uTx,mix(vR.xy,vR.zw,z),gx/vec2(.84,-.13)*(vR.zw-vR.xy),gy/vec2(.84,-.13)*(vR.zw-vR.xy));c=t.rgb*t.rgb;}e+=c*(.25+1.3*uNight);}
  else{float sc=max(abs(q.x+.06)-.2,abs(y-1.56)-.15);if(sc<0.){c=vec3(.01);float r=y-1.56;vec3 s=mix(vec3(.05,.2,.55),vec3(.65,.75,.9),smoothstep(.055,.07,abs(r-.09)))*(.5+.5*step(.3,fract((y-1.4)*14.)));e+=s*(.45+.5*uNight);}else if(sc<.022)c*=.35;
   float kp=max(abs(q.x+.06)-.11,abs(y-1.2)-.085);if(kp<0.){vec2 g=abs(fract(vec2((q.x+.17)/.055,(y-1.115)/.0425))-.5);c=mix(vec3(.1),vec3(.62,.63,.65),step(max(g.x,g.y),.36)*det+(1.-det)*.5);}
   float sl=max(abs(q.x-.27)-.06,abs(y-1.5)-.012);c=mix(c,vec3(.02),step(sl,0.));if(abs(q.x-.27)<.07&&abs(y-1.53)<.008)e+=vec3(.1,1.2,.35)*.7;float di2=max(abs(q.x+.06)-.17,abs(y-.98)-.02);c=mix(c,vec3(.015),step(di2,0.));e+=c*vec3(.8,.9,1.)*exp(-pow((y-1.86)*2.6,2.))*uNight*1.1;}
  rg=.12;}
 else if(st==4){ /* armadietti dei pacchi */
  if(y>2.1||abs(x)>hw-.03)discard;float cw=.46,cx=floor(x/cw+.5),fx=x-cx*cw,hdr=y-1.86;float n=mod(cx,3.)<.5?6.:mod(cx,3.)<1.5?4.:8.;c=cs;vec2 g=vec2(cw*.5-abs(fx),(.5-abs(fract(max(y-.12,0.)/1.74*n)-.5))*1.74/n);
  if(hdr>0.){vec2 z=vec2(x/1.6+.5,.5-(y-1.98)/.2253);if(vR.z>vR.x&&z.x>0.&&z.x<1.&&z.y>0.&&z.y<1.){vec4 t=textureGrad(uTx,mix(vR.xy,vR.zw,z),gx/vec2(1.6,-.2253)*(vR.zw-vR.xy),gy/vec2(1.6,-.2253)*(vR.zw-vR.xy));c=t.rgb*t.rgb;}e+=c*uNight*.5;}
  else if(y<.12)c=vec3(.03);else{float ed=aas(.006-min(g.x,g.y),w);c=mix(mix(cs,vec3(.75),.12),vec3(.02),ed*.8);hh=-.01*ed;if(cx==0.){float s=max(abs(fx)-.13,abs(y-1.38)-.1);c=mix(vec3(.12),c,step(0.,s)*.4);if(s<0.)e+=vec3(.3,.5,.8)*.6;}}
  rg=.12;}
 else if(st==6){ /* portone, dove la strada e' in salita */
  float a=hw-.3,yt=H-.35-a;vec2 q=vec2(x,y);float dw=y>yt?length(vec2(x,y-yt))-a:abs(x)-a;if(dw>.24)discard;if(dw>0.){c=cp*(fo?foto(q/1.4,6.).rgb:vec3(1.));hh=.05*smoothstep(.24,.2,dw)*smoothstep(0.,.03,dw);rg=0.;}
  else{vec2 p=q-v.xy/v.z*.34;float d2=p.y>yt?length(vec2(p.x,p.y-yt))-a:abs(p.x)-a;if(d2>0.)c=cp*.5;else{vec3 wood=mix(vec3(.05,.085,.06),vec3(.11,.055,.03),step(.4,sd));if(sd>.8)wood=vec3(.045,.06,.1);if(p.y>yt-.05){float ra=abs(fract(atan(p.x,p.y-yt+.05)*2.8)-.5);float g=step(.08,ra)*step(d2,-.08);c=wood;e+=WARM*g*.6*uNight;gl=g*.4;}else{vec2 pf=vec2(abs(p.x)-a*.5,mod(p.y-.14,1.02)-.5);float pn=max(abs(pf.x)-a*.33,abs(pf.y)-.38);c=wood*(.55+.5*smoothstep(0.,.03,abs(pn)))*(pn<0.?1.15:1.);c*=.45+.55*smoothstep(.0,.018,abs(p.x));c*=.8+.4*fb(p*vec2(16.,2.));float kn=length(vec2(abs(p.x)-.1,p.y-1.12));c=mix(c,vec3(.7,.5,.2),step(kn,.045));c=mix(c,vec3(.5,.36,.14),step(p.y,.2)*step(.03,p.y)*.6);}}}
 }
 else{
  float nw=st==2?.07:st==1?.24:.2,yb=st==2?.14:st==5?.3:.44,b1=H-.17,bh=min(.6,(H-2.25)*.44),b0=b1-bh,yt=b0-(st==2?.04:.09),A=hw-nw,hd=min(.55,A*.5),xd=dr==1?0.:(dr==0?-1.:1.)*(A-hd),yk=min(2.34,yt-.12);
  bool ind=abs(x-xd)<hd;float ra=x<xd?-A:xd+hd,rb=x<xd?xd-hd:A,rw=rb-ra,nk=max(1.,floor(rw/(st==2?2.3:1.6)+.5)),cw=max(rw/nk,.01);
  /* materiale del portale: legno laccato, pietra, metallo */
  vec3 mt=cp;if(st==1){vec4 g=fo?(lumi(cp)>.12?due(vQ/1.7,4.,vn(vQ*.6+sd*9.)):foto(vQ/.9+sd,6.)):vec4(1.,1.,1.,.5);mt=cp*mix(vec3(1.),g.rgb,.8);float j=min(abs(fract(x/.9+.5)-.5)*.9,abs(fract(y/1.05)-.5)*1.05);mt*=mix(1.,.62,aas(.005-j,w)*det);rg=.2;}
  else if(st==2)rg=.14;else{mt=cp*(.9+.2*fb(vec2(x*7.,y*.9)+sd*31.));rg=.08;}
  c=mt;
  if(y<yt&&abs(x)<A&&(ind||(y>yb&&rw>.3))){ /* vetri e porta, arretrati */
   float dp=ind?(st==2?.06:hw>1.75?.55:.16):(st==2?.05:.11);vec2 p=vQ-v.xy/v.z*dp;vec4 bx=ind?vec4(xd-hd,0.,xd+hd,yt):vec4(ra,yb,rb,yt);vec2 d2=max(bx.xy-p,p-bx.zw);float jam=det>0.?max(d2.x,d2.y):-1.;
   if(jam>0.){bool su=p.y>bx.w,giu=p.y<bx.y;c=su?mt*.3:giu?(ind?vec3(.3,.28,.25)*(.6+.4*ao):mt*1.15):mt*.62;if(su||!giu)e+=mt*tint*lit*.12;if(ind&&giu)e+=vec3(.3,.27,.23)*tint*lit*.18;rg=0.;}
   else{p=clamp(p,bx.xy+.001,bx.zw-.001);float fr;
    if(ind){vec2 h=vec2(abs(p.x-xd),p.y);fr=max(max(h.x-(hd-(st==2?.055:.1)),(st==2?.1:.3)-h.y),max(.04-abs(h.y-yk),h.y-yt+.05)*1.);fr=max(fr,.04-abs(h.y-yk));}
    else{float fx=(fract((p.x-ra)/cw)-.5)*cw;fr=max(abs(fx)-(cw*.5-(st==2?.022:.038)),max(yb+.05-p.y,p.y-yt+.05));if(st!=2)fr=max(fr,.024-abs(p.y-yk));}
    float fm=smoothstep(-px,px,fr);c=mt*(st==2?.9:.8);hh=.012*fm;gl=1.-fm;
    if(st==5&&!ind){c=mix(cs*(.75+.25*smoothstep(yb,yt,p.y)),c,fm);gl*=.35;}
    else if(gl>.01){vec3 rm;float D=st==5?2.:3.7;vec2 bs=vec2(2.*A,max(yt+.35,3.)),pr=vec2(p.x+A,p.y);
     if(uInO.z>.5&&ti<62.5&&uCheap<.5){float A2=max(A,1.85);rm=locale(vec2(p.x+A2,p.y),di,vec2(2.*A2,bs.y),D,ti,gx,gy);rm=mix(vec3(dot(rm,vec3(.3,.58,.12))),rm,.84)*mix(vec3(1.),tint,.8);rm=rm*(lit*1.6+.012)+rm*uAmb*.16;}
     else{rm=mid>.01&&uCheap<.5?room(clamp(pr,vec2(.02),bs-.02),di,vec3(bs,D),sd,lit*1.05,tint):tint*lit*.36;if(mid>.02&&uCheap<.5){vec2 pd=p+di.xy/di.z*.5;vec4 g=shopd(vec2((fract((pd.x-ra)/cw)-.5)*cw,pd.y),sd,cw,px);rm=mix(rm*.8,g.rgb*tint*(lit*.8+.03)+g.rgb*uAmb*.25,g.a*mid);}}
     /* piano della vetrina: pedana, e faretti in alto quando e' accesa */
     if(!ind&&mid>.02){vec2 pd=p+di.xy/di.z*.42;float pb=aas(yb+.09-pd.y,px*2.);rm=mix(rm,mix(vec3(.2,.13,.08),vec3(.42,.4,.37),step(.5,h1(sd*7.)))*(tint*(lit*.55+.02)+uAmb*.2),pb*mid);float lx=abs(fract(pd.x/.62)-.5)*.62,ly=yt-.05-pd.y;float sp=aas(.026-length(vec2(lx,ly)),px*1.5);rm+=tint*sp*lit*3.*mid;}
     if(chiuso&&h1(sd*43.)<.42&&(h1(sd*43.)<.2||!ind)){vec2 g=vec2(abs(fract(p.x/.11)-.5)*.11,abs(fract(p.y/.075+.5*mod(floor(p.x/.11),2.))-.5)*.075);float gr=mix(.15,aas(.0032-min(g.x,g.y),w),det);rm=mix(rm,vec3(.2,.205,.21)*(uAmb*.7+tint*lit*.22+lamps(P,N,.3)*.45),gr*.8);}
     e+=rm*gl;vec3 R=reflect(-V,N);float F=.04+.96*pow(1.-clamp(dot(V,N),0.,1.),5.);e+=env(R)*(F*.92+.045)*gl;c*=1.-gl;
     if(ind){vec2 h=vec2(abs(abs(p.x-xd)-(hd-.17)),abs(p.y-1.08));if((p.x-xd)*(dr==0?-1.:1.)<0.&&max(h.x-.012,h.y-.2)<0.){c=vec3(.6,.58,.52);e*=.3;}float ca=max(abs(p.x-xd)-.075,abs(p.y-1.52)-.1);if(ca<0.&&det>.2){float tx=step(.45,fract(p.y*46.))*step(abs(p.x-xd),.05);c=vec3(.78,.77,.73)*(1.-.55*tx);e=c*tint*lit*.12;gl=0.;}}}
    rg*=1.-gl;}}
  else if(y>b0&&y<b1&&abs(x)<hw-.05){ /* insegna */
   float tw=min(bh*7.104,(hw-.09)*2.),th=tw/7.104;vec2 z=vec2(x/tw+.5,.5-(y-(b0+b1)*.5)/th);c=cs;float le=0.;if(vR.z>vR.x&&z.x>0.&&z.x<1.&&z.y>0.&&z.y<1.){vec2 k=vec2(1./tw,-1./th)*(vR.zw-vR.xy);vec4 t=textureGrad(uTx,mix(vR.xy,vR.zw,z),gx*k,gy*k);c=t.rgb*t.rgb;le=smoothstep(.02,.12,length(c-cs));}
   if(gk==1)e+=c*(.1+uNight*1.05)*mix(1.,.42,smoothstep(.15,.85,lumi(c)))*ins;else if(gk==2){e+=c*le*(.15+uNight*1.7)*ins;c*=mix(.9,1.,le);e+=cs*uNight*.05*ins;}else{float n=max(2.,floor(hw*1.7)),lx=(fract((x/(2.*hw)+.5)*n)-.5)*2.*hw/n;float sp=exp(-lx*lx*9.)*(.35+.65*smoothstep(b0-.15,b1,y));e+=c*vec3(1.,.8,.52)*sp*uNight*1.25*ins;}
   float eg=min(min(y-b0,b1-y),hw-.05-abs(x));hh=-.02*smoothstep(.02,.0,eg-.012);c*=mix(1.,.6,aas(.012-eg,w));rg=gk==1?.06:.03;}
  else if(y>=b1){float q=(y-b1)/(H-b1);c=mt*(q>.55?1.18:.62+.5*q);hh=.05*smoothstep(.5,.6,q)+.03*smoothstep(.1,.2,q);c=mix(c,vec3(.85,.9,.96),uSnow*step(.9,q)*.8);}
  else if(y>=yt){float q=(y-yt)/max(b0-yt,.01);hh=.025*smoothstep(.2,.5,q);c=mt*(.75+.3*q);}
  else if(abs(x)>=A){float u=abs(abs(x)-hw+nw*.5);if(st==0){float pn=max(u-nw*.24,abs(mod(y-.62,1.35)-.675)-.56);hh=-.012*smoothstep(.012,0.,pn);c*=1.-.35*aas(.006-abs(pn),w)*det;}}
  else{ /* zoccolo sotto i vetri */
   float fx=(fract((x-ra)/cw)-.5)*cw;if(st==0){float pn=max(abs(fx)-(cw*.5-.1),abs(y-.24)-.12);hh=-.014*smoothstep(.014,0.,pn);c*=1.-.35*aas(.007-abs(pn),w)*det;}if(y>yb-.05){c*=1.2;hh+=.02;}}
  c*=mix(.62,1.,smoothstep(-.05,.4,y));if(y<.02&&!(ind&&y>0.)){vec3 pz=fo?foto(vQ/2.2,4.).rgb:vec3(1.);c=vec3(.3,.28,.25)*pz;rg=0.;hh=0.;}
 }
 vec3 Nb=bump(N,P,hh*det);vec3 L=uAmb*(.62*ao+.12)+uSunC*shade(P,N)*max(dot(Nb,uSun),0.)+lamps(P,Nb,.14);vec3 k=c*L+e;if(rg>.0){vec3 R=reflect(-V,Nb);float F=.04+.96*pow(1.-clamp(dot(V,Nb),0.,1.),5.);k+=env(R)*F*min(rg*3.,1.);}
 o=vec4(fog(k,P),1.);}`.replace("vec3 unp(", "float lumi(vec3 c){return dot(c,vec3(.3,.59,.11));}\nvec3 unp(");

  /* ================= facciate fotografate =================
     un quadro davanti alla parete: il muro è la fotografia, i vetri (alfa 8..120, un livello per finestra) riflettono il cielo e di notte si accendono da soli */
  const FAC_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uMir,uPlane;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 k;layout(location=3)in vec4 r;layout(location=4)in vec4 e;
out vec2 vQ,vT;out vec3 vP,vN;flat out vec4 vE;flat out float vB;out float vClip;` + MIR + `
void main(){vec3 n=vec3(k.xy,0.),t=vec3(-k.y,k.x,0.);float y=mix(k.z-e.y,k.w,a.y*.5+.5);vec3 p=i.xyz+uOff+t*a.x*i.w+vec3(0.,0.,y)+n*.045;vP=p;vClip=mir(p);vN=n;vQ=vec2(a.x*i.w,y);vT=r.xy+vec2(a.x*.5+.5,(k.w-y)/(k.w-k.z))*r.zw;vB=r.y+r.w;vE=e;gl_Position=VP*vec4(p,1.);}`;
  const FAC_F = HEAD + COM + FOTO + `uniform sampler2D uFa;in vec2 vQ,vT;in vec3 vP,vN;flat in vec4 vE;flat in float vB;in float vClip;
/* da vicino un punto della foto copre molti pixel: il bordo dei vetri si legge con una curva, non a scalini */
float orlo(vec2 u,vec2 S){vec2 x=u*S-.5,i=floor(x),f=x-i,g=1.-f,a=g*g*g/6.,b=(4.-6.*f*f+3.*f*f*f)/6.,d=f*f*f/6.,A=a+b,B=1.-A,p=(i-.5+b/A)/S,q=(i+1.5+d/B)/S;return (textureLod(uFa,p,0.).a*A.x+textureLod(uFa,vec2(q.x,p.y),0.).a*B.x)*A.y+(textureLod(uFa,vec2(p.x,q.y),0.).a*A.x+textureLod(uFa,q,0.).a*B.x)*B.y;}
vec3 tin(float f){vec3 c=vec3(floor(f/65536.),floor(mod(f,65536.)/256.),mod(f,256.))/255.;return c*c;}out vec4 o;` + STANZA + `
void main(){if(vClip<0.)discard;vec3 P=vP,V=normalize(-P),N=normalize(vN),T=vec3(-N.y,N.x,0.);if(dot(N,V)<=0.)discard;
 vec2 S=vec2(textureSize(uFa,0)),w=fwidth(vT*S);float lp=max(w.x,w.y),mg=1.-smoothstep(.45,1.,lp);vec4 t=texture(uFa,vT);float px=fwidth(vQ.x)+fwidth(vQ.y)+1e-4,muro=smoothstep(.6,.86,t.a);if(mg>0.)muro=mix(muro,smoothstep(.5,.74,orlo(vT,S)),mg);float det=1.-smoothstep(.02,.09,px);
 bool sotto=vT.y>vB;if(sotto){muro=1.;t=vec4(sqrt(tin(vE.w))*(.93+.1*fb(vQ*1.7)),1.);}float lu=dot(t.rgb,vec3(.3,.59,.11)),fi=vn(vQ*38.)*.6+vn(vQ*95.)*.4;vec3 al=t.rgb*t.rgb*vE.z*mix(1.,.88+.24*fi,det);al=mix(vec3(dot(al,vec3(.3,.59,.11))),al,.86);al*=1.-uWet*.1;
 vec3 Nb=bump(N,P,(lu*.07+fi*.0025)*det);float ao=mix(.55,1.,smoothstep(0.,15.,vQ.y));
 vec3 L=al*(uAmb*ao+uSunC*shade(P,N)*max(dot(Nb,uSun),0.)+lamps(P,Nb,.12));
 if(muro<.995){/* sull'orlo il punto è già muro: la finestra è quella accanto, altrimenti si accende un filo di luce attorno ai vetri spenti */ivec2 C=ivec2(vT*S),Z=ivec2(S)-1;int st=int(clamp(ceil(lp),1.,8.));float ca=texelFetch(uFa,C,0).a;if(ca>.6)for(int j=-1;j<2;j++)for(int k=-1;k<2;k++)ca=min(ca,texelFetch(uFa,clamp(C+ivec2(k,j)*st,ivec2(0),Z),0).a);float id=floor(ca*255./8.+.5),r=h1(id*7.31+vE.x*3.7),r3=h1(r*313.+1.);if(id>20.){vec2 q=floor(vQ/vec2(2.2,3.4));r=h2(q+vE.x);}
  float lv=step(h2(vec2(r*77.,floor(uT/240.+r*9.))),uLit);vec3 tint=mix(vec3(1.,.62,.28),vec3(1.,.82,.58),r3);if(r3>.93)tint=vec3(.45,.6,1.)*(.6+.4*vn(vec2(uT*3.,r*50.)));
  vec3 v=vec3(dot(V,T),V.z,max(dot(V,N),.06));vec2 q=vQ-v.xy/v.z*.35;float fo=.8+.2*sin((q.x+r)*44.)*det;vec3 ten=mix(vec3(.9,.82,.68),mix(vec3(.6,.25,.18),vec3(.5,.55,.42),h1(r*5.)),step(.72,h1(r*8.)))*fo;
  vec3 rm=mix(tint*lv*(.2+.2*fract(q.y/3.6))+uAmb*.03,ten*(tint*lv*.42+uAmb*.16),h1(r*51.)<.45?.8:.18);
  vec3 R=reflect(-V,normalize(N+vec3(.012*(r-.5),.012*(r3-.5),.01*(h1(r*17.)-.5))));float F0=.05+.95*pow(1.-clamp(dot(V,N),0.,1.),5.);vec3 g=rm+env(R)*(F0*.9+.05);L=mix(g,L,muro);}
 o=vec4(fog(L,P),1.);}`;
  const SIG_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uMir,uPlane;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 k;layout(location=3)in vec4 r;layout(location=4)in vec4 e;out vec2 vT,vA;out vec3 vP,vN;flat out vec4 vE;out float vClip;` + MIR + `
void main(){vec3 n=vec3(k.xy,0.),t=vec3(-k.y,k.x,0.);vec3 p=i.xyz+uOff+t*a.x*k.z+vec3(0.,0.,a.y*k.w)+n*i.w;vP=p;vClip=mir(p);vN=n;vA=a;vT=mix(r.xy,r.zw,vec2(a.x*.5+.5,.5-a.y*.5));vE=e;gl_Position=VP*vec4(p,1.);}`;
  const SIG_F = HEAD + COM + `uniform sampler2D uTx;in vec2 vT,vA;in vec3 vP,vN;flat in vec4 vE;in float vClip;out vec4 o;void main(){if(vClip<0.)discard;vec4 t=texture(uTx,vT);if(vE.y>.5&&t.a<.4)discard;vec3 c=t.rgb*t.rgb;vec3 N=normalize(vN);if(vE.w>.5&&vE.w<1.5&&dot(vN,vP)>0.){c=vec3(.2,.205,.21);N=-N;}if(vE.w>1.5){o=vec4(fog(c*vE.x,vP),1.);return;}vec3 L=uAmb*.8+uSunC*shade(vP,N)*max(dot(N,uSun),0.)+lamps(vP,N,.25);float gl=vE.x;vec3 e=c*gl*(.12+uNight*1.6);o=vec4(fog(c*L+e,vP),1.);if(vE.z>.5)o.rgb=c*(1.1+.9*uNight)+e*.2;}`;

  /* ================= percorso a terra e fascio sulla meta ================= */
  const WAY_V = HEAD + DEMF + `uniform mat4 VP;uniform vec3 uCam;uniform float uWi;layout(location=0)in vec4 a;layout(location=1)in vec2 b;out float vS,vL;out vec3 vP;void main(){vec2 w=a.xy+a.zw*b.y*uWi;float z=max(ground(w),b.x<-1e5?0.:-1e9);vP=vec3(w,z+.05)-uCam;vS=b.y;vL=b.x;gl_Position=VP*vec4(vP,1.);gl_Position.z-=.0004*gl_Position.w;}`;
  const WAY_F = HEAD + `uniform float uT,uPos,uNight,uAr;in float vS,vL;in vec3 vP;out vec4 o;void main(){float d=length(vP),x=abs(vS),e=fwidth(vS)*1.5,l=vL-uPos;if(l<-1.)discard;float ed=smoothstep(1.,1.-max(e,.06),x);float q=(l-uT*1.5)/1.55+x*.62,f=fract(q);float ch=smoothstep(.0,.07,f)*smoothstep(.42,.34,f);float bo=smoothstep(.8,.87,x);float fl=smoothstep(.86,1.,fract((l-uT*7.)/38.));vec3 y=vec3(1.,.72,.06);float a=(.2+.62*ch+.75*bo+.45*fl)*ed*smoothstep(.2,1.8,l+1.)*smoothstep(130.,60.,d);o=vec4(y*a*(1.15+.75*uNight+fl*.8),a*mix(.62,.9,uAr));}`;
  const BEA_V = HEAD + `uniform mat4 VP;uniform vec3 uAt,uRi;uniform float uHh,uW;layout(location=0)in vec2 a;out vec2 vA;void main(){vA=a;vec3 p=uAt+uRi*a.x*uW+vec3(0.,0.,(a.y*.5+.5)*uHh);gl_Position=VP*vec4(p,1.);}`;
  const BEA_F = HEAD + `uniform float uT,uA;in vec2 vA;out vec4 o;void main(){float y=vA.y*.5+.5,x=abs(vA.x);float a=pow(max(1.-x,0.),2.2)*pow(1.-y,1.5)*(.8+.2*sin(uT*2.-y*9.));o=vec4(vec3(1.,.74,.2)*a*.9*uA,0.);}`;

  /* ================= fuochi d'artificio ================= */
  const FIR_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uT,uPx,uMir,uPlane;layout(location=0)in vec4 a;layout(location=1)in vec4 b;layout(location=2)in vec4 c;out vec3 vC;` + MIR + `void main(){float t=uT-b.w;vec3 p=a.xyz;float s=a.w;vec3 v=b.xyz;float k=1.-exp(-1.7*max(t,0.));p+=v*k/1.7*1.9;p.z-=2.1*max(t,0.)*max(t,0.)*.9;p+=uOff;mir(p);gl_Position=VP*vec4(p,1.);float li=t<0.?0.:pow(max(0.,1.-t/s),1.4);float fl=t>s*.55?.45+.55*step(.45,fract(sin(dot(b.xyz,vec3(12.9,78.2,37.7))+floor(uT*24.))*43758.5)):1.;vC=c.rgb*li*fl*(1.+5.*exp(-t*7.));gl_PointSize=clamp(uPx*c.w/max(gl_Position.w,1.),1.5,26.)*(li>0.?1.:0.);if(li<=0.)gl_Position=vec4(2.,2.,2.,1.);}`;
  const FIR_F = HEAD + `in vec3 vC;out vec4 o;void main(){float r=length(gl_PointCoord*2.-1.);o=vec4(vC*pow(max(1.-r,0.),1.7),0.);}`;

  /* ================= finitura: alone delle luci, esposizione, grana ================= */
  const FS_V = HEAD + `layout(location=0)in vec2 a;out vec2 v;void main(){v=a*.5+.5;gl_Position=vec4(a,0.,1.);}`;
  const DN_F = HEAD + `uniform sampler2D t;uniform vec2 p;uniform float k;in vec2 v;out vec4 o;vec3 s(vec2 d){return min(texture(t,v+d*p).rgb,vec3(24.));}void main(){vec3 c=s(vec2(0))*.125+(s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)))*.125+(s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)))*.03125+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,-2))+s(vec2(0,2)))*.0625;if(k>.5){float l=max(c.r,max(c.g,c.b));c*=smoothstep(.35,2.2,l);}o=vec4(c,1.);}`;
  const UP_F = HEAD + `uniform sampler2D t;uniform vec2 p;uniform float k;in vec2 v;out vec4 o;void main(){vec3 c=texture(t,v).rgb*4.;for(int i=-1;i<2;i+=2){c+=texture(t,v+vec2(float(i),0.)*p).rgb*2.+texture(t,v+vec2(0.,float(i))*p).rgb*2.+texture(t,v+vec2(float(i),float(i))*p).rgb+texture(t,v+vec2(float(i),-float(i))*p).rgb;}o=vec4(c/16.*k,1.);}`;
  const END_F = HEAD + `uniform sampler2D t,b;uniform float uEx,uT,uBl,uFade,uVi,uDrop;uniform vec2 uRes;in vec2 v;out vec4 o;
float h(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
vec3 agx(vec3 c){const mat3 A=mat3(.842479,.0423282,.0423756,.0784336,.878468,.0784336,.0792237,.0791661,.879142);const mat3 B=mat3(1.19687,-.0528968,-.0529716,-.0980208,1.15190,-.0980434,-.0990297,-.0989611,1.15107);c=A*max(c,vec3(1e-9));c=clamp((log2(c)+12.47393)/16.5,0.,1.);vec3 x=c*c,y=x*x;c=15.5*y*x-40.14*y*c+31.96*y-6.868*x*c+.4298*x+.1191*c-.00232;c=pow(max(c,vec3(0.)),vec3(1.12));float l=dot(c,vec3(.2126,.7152,.0722));c=l+(c-l)*1.22;return clamp(B*c,0.,1.);}
void main(){vec2 u=v;if(uDrop>.01){vec2 g=v*vec2(uRes.x/uRes.y,1.)*9.,i=floor(g),f=fract(g)-.5;float r=h(i+floor(uT*.12+h(i)*9.));vec2 c=(vec2(h(i+3.),h(i+7.))-.5)*.55;float d=length(f-c),s=.05+.1*r;if(r<uDrop*.35&&d<s)u+=(f-c)*.16*(1.-d/s);}
 vec3 c=texture(t,u).rgb;vec3 bl=texture(b,u).rgb;c=c*uEx+bl*uBl*uEx;vec2 q=v-.5;c*=1.-uVi*dot(q,q)*1.5;c=agx(c*1.35);c+=(h(gl_FragCoord.xy+fract(uT)*91.)-.5)*.018;o=vec4(c*uFade,1.);}`;
  const CPY_F = HEAD + `uniform sampler2D t;in vec2 v;out vec4 o;void main(){o=vec4(texture(t,v).rgb,1.);}`;

  /* funi, cavi del tram e ombre d'appoggio */
  const WIR_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;uniform float uMir,uPlane;layout(location=0)in vec3 a;out vec3 vP;out float vClip;` + MIR + `void main(){vec3 p=a+uOff;vP=p;vClip=mir(p);gl_Position=VP*vec4(p,1.);}`;
  const WIR_F = HEAD + COM + `in vec3 vP;in float vClip;out vec4 o;void main(){if(vClip<0.)discard;float d=length(vP);o=vec4(fog(vec3(.012)+uAmb*.02,vP),.9*smoothstep(170.,25.,d));}`;
  const OMB_V = HEAD + `uniform mat4 VP;uniform vec3 uOff;layout(location=0)in vec2 a;layout(location=1)in vec4 i;layout(location=2)in vec4 k;out vec2 vA;flat out vec3 vK;void main(){float c=cos(i.w),s=sin(i.w);vec2 e=k.xy+k.z;vec2 q=a*e;vA=q;vK=k.xyz;vec3 p=vec3(q.x*c-q.y*s,q.x*s+q.y*c,.03)+i.xyz+uOff;gl_Position=VP*vec4(p,1.);gl_Position.z-=.0005*gl_Position.w;}`;
  const OMB_F = HEAD + `uniform float uK;in vec2 vA;flat in vec3 vK;out vec4 o;void main(){vec2 d=abs(vA)-vK.xy+vK.z*.6;float r=length(max(d,0.))+min(max(d.x,d.y),0.);float a=smoothstep(vK.z*1.5,-vK.z*.9,r);o=vec4(0.,0.,0.,a*a*uK);}`;

  /* ================= persone vere: ossa, vestiti fotografati, sciarpe e berretti di lana ================= */
  const PER_B = `uniform mat4 VP;uniform float uMir,uPlane,uT;uniform highp sampler2D uBo;uniform vec4 uCap;uniform vec2 uCap2;layout(location=0)in vec3 a;layout(location=1)in vec2 m;layout(location=2)in vec3 n;layout(location=3)in vec2 t;layout(location=4)in vec4 b;layout(location=5)in vec4 w;layout(location=6)in vec4 i;layout(location=7)in vec4 c;layout(location=8)in vec4 d;
mat3x4 bo(float k,int r){int x=int(k+.5)*3;return mat3x4(texelFetch(uBo,ivec2(x,r),0),texelFetch(uBo,ivec2(x+1,r),0),texelFetch(uBo,ivec2(x+2,r),0));}
bool body(out vec3 q,out vec3 k){int M=int(m.x+.5),fl=int(i.y+.5),r=int(i.x+.5);q=vec3(0.,1.,0.);k=vec3(0.,0.,1.);if((M==3&&(fl&1)==0)||(M==4&&(fl&2)==0))return false;vec3 p=a/8192.;
 if((fl&2)!=0&&(M==1||M==2)){float z=p.z-uCap.w-(p.x-uCap.x)*uCap2.y;if(z>-.012){vec2 e=vec2((p.x-uCap.x)/uCap.y,p.y/uCap.z);float h=clamp(z/(uCap2.x+.02),0.,1.),R=mix(1.,.9,smoothstep(-.012,.012,z))*pow(max(1.-h*h,.0),.36),l=length(e);e*=min(l,R)/max(l,1e-4);p.xy=vec2(uCap.x+e.x*uCap.y,e.y*uCap.z);p.z=min(p.z,uCap.w+(p.x-uCap.x)*uCap2.y+uCap2.x*.97);}}
 mat3x4 K=bo(b.x,r)*w.x;if(w.y>0.)K+=bo(b.y,r)*w.y;if(w.z>0.)K+=bo(b.z,r)*w.z;if(w.w>0.)K+=bo(b.w,r)*w.w;q=vec4(p,1.)*K;k=vec4(n,0.)*K;return true;}
`;
  const PER_V = HEAD + PER_B + `out vec3 vP,vN,vL;out vec2 vT;flat out float vM,vS,vIn;out float vD,vClip;flat out vec4 vC,vK;` + MIR + `
void main(){vec3 q,k;vM=m.x;vS=i.z;vIn=float(int(i.y+.5)>>2);vD=m.y;vC=c;vK=d;vT=t;vL=a/8192.;bool ok=body(q,k);vP=q;vN=k;if(!ok){vClip=-1.;gl_Position=vec4(2.,2.,2.,1.);return;}vClip=mir(q);vP=q;gl_Position=VP*vec4(q,1.);}`;
  const PER_F = HEAD + "precision mediump sampler2DArray;\n" + COM + `uniform sampler2DArray uBd,uHd,uAl;uniform vec4 uLy;uniform float uDy;in vec3 vP,vN,vL;in vec2 vT;flat in float vM,vS,vIn;in float vD,vClip;flat in vec4 vC,vK;out vec4 o;
void main(){if(vClip<0.)discard;vec3 P=vP,V=normalize(-P),N=normalize(vN);if(dot(N,V)<0.)N=-N;int M=int(vM+.5);vec3 al;float A=1.,wr=.18,ri=1.,sp=0.;
 if(M==0){al=texture(uBd,vec3(vT,uLy.x)).rgb;float l=dot(al,vec3(.3,.59,.11))*uDy;if(vD>1.5)al=vec3(.035,.04,.055)*(l*1.1+.05);else if(vD>.5)al=mix(al,vC.rgb*min(l*l*.35+l*.65,2.4),vC.a);}
 else if(M==1){al=texture(uHd,vec3(vT,uLy.y)).rgb;wr=.34;al=mix(al,al*vec3(1.1,.88,.85),.35);sp=.05;}
 else if(M==2){al=texture(uHd,vec3(vT,uLy.z)).rgb;A=texture(uAl,vec3(vT,uLy.w)).r;A=clamp((A-.38)/max(fwidth(A),.05)+.5,0.,1.);if(A<.03)discard;wr=.3;}
 else if(M==3){float x=vT.x*64.,y=vT.y*46.;float r=.5+.5*sin((x+abs(fract(y)-.5))*6.2832);vec3 k2=mix(vK.rgb,vec3(.55,.5,.42),.75);float sb=step(.62,fract(vS*7.3)),bd=step(.5,fract(vT.x*7.+vT.y*2.))*sb;al=mix(vK.rgb,k2,bd*.8);al=mix(al,vec3(dot(al,vec3(.33))),.22)*(.7+.34*r)*(.8+.4*vn(vT*vec2(260.,90.)));ri=1.8;}
 else{float x=vT.x*40.;float r=.5+.5*cos(x*6.2832),y=.5+.5*sin(vT.y*260.);vec3 b=mix(vK.rgb,vec3(dot(vK.rgb,vec3(.33))),fract(vS*3.7)*.8);al=b*(.55+.5*r)*(.86+.2*y);ri=1.8;}
 float ao=mix(.55,1.,smoothstep(.0,.75,vL.z))*mix(1.,.8,smoothstep(.2,-.9,N.z));
 float rim=pow(1.-max(dot(N,V),0.),3.5);vec3 L=uAmb*(.62+.38*N.z)*ao+uSunC*shade(P,N)*max((dot(N,uSun)+wr*.5)/(1.+wr*.5),0.)+lamps(P,N,wr)+vec3(1.,.72,.42)*uShop*uNight*.12;vec3 c=al*L+ri*rim*(uAmb*.045+lamps(P,-V,.8)*.02);
 if(vIn>.5){c=al*bordo(vIn>1.5?.26:1.15)*(.5+.5*clamp(N.z*.6+.75,0.,1.))*mix(.6,1.,smoothstep(.3,1.3,vL.z));o=vec4(fog(c,P),A);return;}
 if(sp>0.){vec3 H=normalize(uSun+V);c+=sp*uSunC*shade(P,N)*pow(max(dot(N,H),0.),24.);}
 if(M!=1)c=mix(c,vec3(.7,.75,.85)*L,smoothstep(.55,.95,N.z)*uSnow*.3);o=vec4(fog(c,P),A);}`;
  /* ombre mosse a terra: dal sole o dal lampione più vicino, distese sul terreno */
  const PRO = `uniform vec3 uCam,uSun;uniform float uPt;out vec3 vP;flat out vec4 vI;
void casta(vec3 q,vec4 L,vec3 g){vec3 e=uPt>.5?q-L.xyz:-uSun;float s=max(q.z-g.z,0.)/max(-e.z,.035);vec3 p=q+e*s;p.z=max(ground(p.xy+uCam.xy)-uCam.z,g.z-1.5)+.02;vP=p;vI=vec4(g.xy,L.w,0.);gl_Position=VP*vec4(p,1.);gl_Position.z-=.0006*gl_Position.w;}`;
  const PES_V = HEAD + DEMF + PER_B + PRO + `void main(){vec3 q,k;if(!body(q,k)||i.y>3.5){vP=q;vI=vec4(0.);gl_Position=vec4(2.,2.,2.,1.);return;}int r=int(i.x+.5);casta(q,texelFetch(uBo,ivec2(69,r),0),texelFetch(uBo,ivec2(70,r),0).xyz);}`;
  const PES_F = HEAD + COM + `uniform float uPt,uSa;in vec3 vP;flat in vec4 vI;out vec4 o;void main(){float d=length(vP.xy-vI.xy);float a=uPt>.5?vI.z*smoothstep(6.5,.2,d):uSa*shade(vP,vec3(0.,0.,1.))*smoothstep(22.,3.,d);if(a<.004)discard;o=vec4(0.,0.,0.,a);}`;

  window.StradaGL = { mat: [FS_V, HEAD + `uniform sampler2D t;uniform vec4 a,b;in vec2 v;out vec4 o;void main(){vec2 q=clamp(v,b.w*.5,1.-b.w*.5);o=vec4(texelFetch(t,ivec2(a.xy+v*a.z),0).rgb,texture(t,(b.xy+q*b.z)/vec2(textureSize(t,0))).r);}`], per: [PER_V, PER_F], pes: [PES_V, PES_F], obs: [OBJ_V.replace(HEAD, HEAD + DEMF).replace("void main(){", PRO + "void main(){").replace("gl_Position=VP*vec4(p,1.);}", "casta(p,vec4(0.),i.xyz+uOff);}").replace("out vec3 vP,vN,vL,vC;", "out vec3 vN,vL,vC;"), PES_F], wir: [WIR_V, WIR_F], omb: [OMB_V, OMB_F], objd: [OBJ_V, DEP_F], city: [CITY_V, CITY_F], dep: [DEP_V, DEP_F], seg: [SEG_V, SEG_F], tri: [TRI_V, TRI_F], gro: [GRO_V, GRO_F], alt: [ALT_V, ALT_F], mus: [MUS_V, MUS_F], wat: [WAT_V, WAT_F], sky: [SKY_V, SKY_F], sta: [STA_V, STA_F], lin: [LIN_V, LIN_F], obj: [OBJ_V, OBJ_F], man: [MAN_V, MAN_F], glo: [GLO_V, GLO_F], sno: [SNO_V, SNO_F], rai: [RAI_V, RAI_F], vel: [VEL_V, VEL_F], spl: [SPL_V, SPL_F], bre: [BRE_V, BRE_F], smo: [SMO_V, SMO_F], sig: [SIG_V, SIG_F], ghi: [GHI_V, GHI_F], fac: [FAC_V, FAC_F], vet: [VET_V, VET_F], way: [WAY_V, WAY_F], bea: [BEA_V, BEA_F], fir: [FIR_V, FIR_F], dn: [FS_V, DN_F], up: [FS_V, UP_F], end: [FS_V, END_F], cpy: [FS_V, CPY_F] };
})();
