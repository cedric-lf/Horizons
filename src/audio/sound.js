// Procedural soundscapes (Web Audio): every sound is synthesised, no audio files.
// Buses 0..3 are the four destinations; their levels follow what you look at and where you are.
export const AU = { ctx: null, on: true, w: [], lv: [0, 0, 0, 0, 0] };
export function sfx(n, a) { try { AU[n] && AU[n](a); } catch (e) { /* audio is optional */ } }
export function setLevels(levels) {
  if (!AU.ctx) return; const t = AU.ctx.currentTime;
  levels.forEach((v, i) => { AU.lv[i] = v; AU.w[i] && AU.w[i].gain.setTargetAtTime(v, t, .2); });
}
export function toggleSound() { audioInit(); AU.on = !AU.on; if (AU.m) AU.m.gain.setTargetAtTime(AU.on ? .85 : 0, AU.ctx.currentTime, .08); if (AU.on && AU.ctx) AU.ctx.resume(); return AU.on; }
["pointerdown", "keydown", "touchend", "click"].forEach((e) => addEventListener(e, audioInit));
document.addEventListener("visibilitychange", () => { if (AU.ctx) { document.hidden ? AU.ctx.suspend() : AU.on && AU.ctx.resume(); } });

export function audioInit(){
 if(AU.ctx){if(AU.ctx.state!=="running"&&AU.on)AU.ctx.resume();return}
 const C=window.AudioContext||window.webkitAudioContext;if(!C)return;
 const ctx=AU.ctx=new C(),m=AU.m=ctx.createGain();m.gain.value=AU.on?.85:0;m.connect(ctx.destination);
 const sr=ctx.sampleRate,nb=ctx.createBuffer(1,sr*4,sr),nd=nb.getChannelData(0);for(let i=0;i<nd.length;i++)nd[i]=Math.random()*2-1;
 const bb=ctx.createBuffer(1,sr*4,sr),bd=bb.getChannelData(0);let l=0;for(let i=0;i<bd.length;i++){l=(l+.02*(Math.random()*2-1))/1.02;bd[i]=l*3.5}
 const ir=ctx.createBuffer(2,sr*2.5|0,sr);for(let c=0;c<2;c++){const d=ir.getChannelData(c);for(let i=0;i<d.length;i++)d[i]=(Math.random()*2-1)*Math.pow(1-i/d.length,3)}
 const conv=ctx.createConvolver();conv.buffer=ir;const rv=ctx.createGain();rv.gain.value=.6;conv.connect(rv);rv.connect(m);
 const N=b=>{const s=ctx.createBufferSource();s.buffer=b||nb;s.loop=true;s.start(0,Math.random()*3);return s};
 const F=(t,f,q)=>{const x=ctx.createBiquadFilter();x.type=t;x.frequency.value=f;if(q)x.Q.value=q;return x};
 const G=v=>{const g=ctx.createGain();g.gain.value=v;return g};
 const L=(p,r,d)=>{const o=ctx.createOscillator(),g=G(d);o.frequency.value=r;o.connect(g);g.connect(p);o.start();return o};
 const ch=(...n)=>{for(let i=0;i<n.length-1;i++)n[i].connect(n[i+1]);return n[n.length-1]};
 const R=()=>Math.random()*2-1;
 for(let i=0;i<5;i++){const g=G(0);g.connect(m);AU.w[i]=g}
 const bed=(i,...n)=>{ch(...n).connect(AU.w[i])};
 const pan=v=>{if(!ctx.createStereoPanner)return null;const p=ctx.createStereoPanner();p.pan.value=v;return p};
 const out=(g,i,o)=>{const p=pan(o.pan||0),x=p?(g.connect(p),p):g;x.connect(i<0?m:AU.w[i]);if(o.rev){const s=G(o.rev);x.connect(s);s.connect(conv)}};
 const tone=(i,o)=>{const t=ctx.currentTime,os=ctx.createOscillator(),g=G(0);os.type=o.type||"sine";os.frequency.setValueAtTime(o.f,t);if(o.f2)os.frequency.exponentialRampToValueAtTime(o.f2,t+o.dur*(o.glide||1));
  g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.vol,t+(o.att||.01));g.gain.exponentialRampToValueAtTime(.0001,t+o.dur);os.connect(g);out(g,i,o);os.start(t);os.stop(t+o.dur+.1)};
 const burst=(i,o)=>{const t=ctx.currentTime,s=ctx.createBufferSource(),g=G(0),f=F("bandpass",o.f,o.q||1);s.buffer=nb;g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(o.vol,t+.003);g.gain.exponentialRampToValueAtTime(.0001,t+o.dur);s.connect(f);f.connect(g);out(g,i,o);s.start(t,Math.random()*3);s.stop(t+o.dur+.05)};
 const rep=(i,fn,a,b)=>{const go=()=>{if(AU.lv[i]>.02)fn();setTimeout(go,(a+Math.random()*(b-a))*1000)};setTimeout(go,500+Math.random()*2000)};
 /* 0 Dolomites: mountain wind, birds, distant cowbells */
 {const w=G(.12);L(w.gain,.07,.07);L(w.gain,.13,.04);bed(0,N(),F("bandpass",450,.7),w);bed(0,N(),F("highpass",2500),G(.012))}
 rep(0,()=>{const n=2+Math.random()*3|0,f=2600+Math.random()*1800,p=R()*.8;for(let k=0;k<n;k++)setTimeout(()=>tone(0,{f,f2:f*(Math.random()<.5?1.3:.75),dur:.12,vol:.04,pan:p,rev:.3,glide:.8}),k*140)},3,8);
 rep(0,()=>{const f=520+Math.random()*120,p=R(),n=1+Math.random()*3|0;for(let k=0;k<n;k++)setTimeout(()=>{tone(0,{f,dur:1.5,vol:.05,pan:p,rev:.6});tone(0,{f:f*2.76,dur:.5,vol:.02,pan:p,rev:.6})},k*(350+Math.random()*250))},5,12);
 /* 1 Algarve: waves, breeze, gulls */
 {const w=G(.22);L(w.gain,.11,.16);L(w.gain,.037,.05);bed(1,N(bb),F("lowpass",700),w);const f=G(.05);L(f.gain,.105,.04);bed(1,N(),F("highpass",1800),f);bed(1,N(),F("bandpass",800,.5),G(.025))}
 rep(1,()=>{const f=1300+Math.random()*300,p=R(),n=2+Math.random()*2|0;for(let k=0;k<n;k++)setTimeout(()=>{tone(1,{type:"triangle",f,f2:f*.62,dur:.5,vol:.03,pan:p,rev:.5});tone(1,{type:"triangle",f:f*2,f2:f*1.3,dur:.4,vol:.01,pan:p,rev:.5})},k*420)},7,16);
 /* 2 Arashiyama: bamboo rustle, stream, shishi-odoshi, warbler */
 {const b=G(.04);L(b.gain,.21,.028);bed(2,N(),F("bandpass",3200,1.2),b);bed(2,N(),F("lowpass",300),G(.03));const s=G(.03);L(s.gain,.23,.008);L(s.gain,.41,.006);bed(2,N(),F("bandpass",1500,.45),s)}
 rep(2,()=>{burst(2,{f:600,q:3,dur:.18,vol:.18,rev:.4});tone(2,{f:330,f2:290,dur:.3,vol:.09,rev:.6})},9,16);
 rep(2,()=>tone(2,{f:700+Math.random()*900,f2:1800,dur:.06,vol:.012,pan:R(),rev:.3}),.4,1.3);
 rep(2,()=>{const f=1500+Math.random()*500,p=R()*.7;tone(2,{f,f2:f*1.6,dur:.35,vol:.035,pan:p,rev:.5,att:.05});setTimeout(()=>tone(2,{f:f*1.7,f2:f*1.5,dur:.3,vol:.03,pan:p,rev:.5}),400)},6,14);
 /* 3 Merzouga: desert wind, fire, night insects, plucked strings */
 {const f=F("bandpass",600,3);L(f.frequency,.05,250);const w=G(.09);L(w.gain,.09,.05);bed(3,N(),f,w);bed(3,N(bb),F("lowpass",180),G(.1));const o=ctx.createOscillator();o.frequency.value=4300;const g=G(.004);L(g.gain,26,.004);o.connect(g);g.connect(AU.w[3]);o.start()}
 rep(3,()=>burst(3,{f:2500+Math.random()*3000,q:.8,dur:.02+Math.random()*.04,vol:.03+Math.random()*.08,pan:R()*.4}),.05,.35);
 rep(3,()=>{const sc=[146.8,155.6,185,196,220,233.1,293.7],pick=()=>sc[Math.random()*sc.length|0];tone(3,{type:"triangle",f:pick(),dur:1.6,vol:.07,att:.004,pan:-.3,rev:.8});if(Math.random()<.5)setTimeout(()=>tone(3,{type:"triangle",f:pick(),dur:1.4,vol:.06,att:.004,pan:-.3,rev:.8}),300+Math.random()*400)},5,11);
 /* portal effects */
 AU.whoosh=d=>{const t=ctx.currentTime+(d>0?.5:1.2),s=N(),f=F("bandpass",d>0?250:1600,d>0?1.2:.7),g=G(0);f.frequency.setValueAtTime(d>0?250:1600,t);f.frequency.exponentialRampToValueAtTime(d>0?3500:250,t+1.2);g.gain.setValueAtTime(0,t);g.gain.linearRampToValueAtTime(d>0?.22:.06,t+(d>0?.5:.7));g.gain.exponentialRampToValueAtTime(.0001,t+1.4);s.connect(f);f.connect(g);g.connect(m);s.stop(t+1.6);if(d>0)setTimeout(()=>tone(-1,{f:523.25,dur:1.6,vol:.05,att:.2,rev:.8}),500)};
 AU.tick=()=>tone(-1,{f:1320,f2:990,dur:.06,vol:.03});
 if(ctx.state!=="running")ctx.resume();
}
