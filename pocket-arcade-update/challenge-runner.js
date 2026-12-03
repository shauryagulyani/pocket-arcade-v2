/* Sandbox: no account, persistent storage, wallet or ranked access. */
const challengeMeta={"moto":["Moto Rush",60,"high","#s",1000000],"mtbrider":["MTB Rider",60,"high","#s",1000],"driftmasters":["Drift Masters",60,"high","#s",1000000],"brickbreaker":["Brick Breaker",60,"high","#s",1000000],"cubejump":["Cube Jump",60,"high","#s",100],"minigolf":["Mini Golf",180,"low",null,10000],"raredive":["Rare Dive",90,"depth","#depth",10000],"geoguess":["GeoGuess",60,"high","#s",1000],"higherlower":["Higher or Lower",60,"high","#s",10000],"dino":["Dino Run",60,"high","#s",1000000],"maze":["Maze Escape",90,"low",null,10000],"snake":["Snake",60,"high","#s",1000],"tetris":["Tetris",60,"high","#s",1000000],"flappy":["Flappy",60,"high","#s",10000],"pong":["Pong vs CPU",60,"high","#ps",1000],"g2048":["2048",60,"high","#s",1000000],"memory":["Memory",90,"low",null,10000]};
const store={d:{best:{},saves:{},settings:{sound:false}},save(){}};
const best=g=>store.d.best[g]||0;
const arcadeWallet={complete(){}};const arcadeRanks={increment(){},record(){}};
let observed=0;let currentId='';let currentMode='high';let limit=1000000;
function observe(v){v=Math.floor(Number(v));if(!Number.isFinite(v)||v<0||v>limit)return;if(currentMode==='low'){if(v>0)observed=observed?Math.min(observed,v):v;}else observed=Math.max(observed,v);}
function submit(g,v,lower=false){if(g===currentId)observe(v);const b=best(g);if(!b||(lower?v<b:v>b)){store.d.best[g]=v;return true;}return false;}
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colors = () => ({ bg: css('--canvas'), good: css('--good'), bad: css('--bad'), text: css('--text'), accent: css('--accent') });

// ---------- sound ----------
let actx = null;
function tone(freq, dur = 0.08, type = 'square', vol = 0.05, delay = 0) {
  if (!store.d.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  } catch (e) {}
}
function audio() {
  if (!store.d.settings.sound) return null;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  } catch (e) { return null; }
}
const sfx = {
  eat:    () => tone(660, .07),
  move:   () => tone(220, .03, 'triangle', .04),
  flip:   () => tone(400, .04, 'triangle', .05),
  pop:    () => tone(500, .05, 'triangle', .06),
  paddle: () => tone(440, .05, 'square', .05),
  flap:   () => tone(520, .06, 'sine', .07),
  score:  () => tone(880, .08, 'sine', .06),
  match:  () => { tone(700, .08, 'sine', .06); tone(940, .1, 'sine', .06, .07); },
  line:   () => { tone(440, .08); tone(660, .1, 'square', .05, .08); },
  hit:    () => tone(120, .25, 'sawtooth', .07),
  over:   () => { tone(330, .15); tone(247, .15, 'square', .05, .15); tone(165, .3, 'square', .05, .3); },
  win:    () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .12, 'square', .05, i * .1)),
};

// ---------- helpers ----------
function onKeys(handler) {
  const f = e => { if (e.ctrlKey || e.metaKey || e.altKey) return; handler(e); };
  document.addEventListener('keydown', f);
  return () => document.removeEventListener('keydown', f);
}
function overlay(ctx, w, h, title, sub) {
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = 'bold 26px system-ui'; ctx.fillText(title, w / 2, h / 2 - 6);
  ctx.font = '14px system-ui'; ctx.fillText(sub, w / 2, h / 2 + 22);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function wireRestart(el, fn) {
  const b = el.querySelector('#r');
  b.addEventListener('click', () => { b.blur(); fn(); });
}


(()=>{const p=new URLSearchParams(location.search),id=p.get('game'),seed=p.get('seed'),meta=challengeMeta[id],game=GAMES.find(g=>g.id===id);const $=s=>document.getElementById(s),arena=$('arena'),go=$('challenge-go'),finish=$('challenge-finish'),info=$('challenge-info'),clock=$('challenge-clock');if(!meta||!game||!/^([0-9a-f]{20})$/.test(seed||'')){info.textContent='Game unavailable. Check your installed arcade files.';go.disabled=true;return;}currentId=id;currentMode=meta[2];limit=meta[4];$('challenge-name').textContent=meta[0];clock.textContent=meta[1]+'s';info.textContent=meta[2]==='low'?'Finish within the time limit. Lowest completed result wins.':'Best score reached before time runs out wins.';let timer=0,cleanup=null,started=false,ended=false,deadline=0;
function sample(){if(meta[3]){const el=arena.querySelector(meta[3]);if(el){const n=parseFloat(el.textContent);observe(meta[2]==='depth'?Math.floor(n/20):n);}}}
function end(){if(!started||ended)return;sample();ended=true;clearInterval(timer);try{cleanup?.()}catch(e){}finish.disabled=true;go.disabled=true;clock.textContent='Finished';arena.replaceChildren();info.textContent='Result: '+(meta[2]==='low'&&!observed?'DNF':observed)+' · sending to room';parent.postMessage({type:'arcade-challenge-result',game:id,seed,score:observed},'*');}
function tick(){sample();const left=Math.max(0,Math.ceil((deadline-performance.now())/1000));clock.textContent=left+'s · '+(meta[2]==='low'&&!observed?'DNF':observed);if(!left)end();}
go.onclick=()=>{if(started)return;let s=2166136261;for(const c of seed){s=Math.imul(s^c.charCodeAt(0),16777619)>>>0;}Math.random=()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};started=true;go.disabled=true;finish.disabled=false;deadline=performance.now()+meta[1]*1000;try{cleanup=game.fn(arena);}catch(e){info.textContent='Could not start game: '+e.message;finish.disabled=true;return;}timer=setInterval(tick,100);tick();};finish.onclick=end;})();
