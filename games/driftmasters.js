function driftChainWindow(chain, asphalt, speed, slip, dt) {
  if(!asphalt || speed<=45) return {seconds:0,gap:0,tier:0,points:0};
  if(slip>.15) {
    const seconds=chain.seconds+dt, tier=Math.min(5,1+Math.floor(seconds/2));
    return {seconds,gap:0,tier,points:slip*speed*dt*tier};
  }
  const gap=chain.gap+dt;
  return gap<=.28?{seconds:chain.seconds,gap,tier:chain.tier,points:0}:{seconds:0,gap:0,tier:0,points:0};
}
(()=>{function game(el){const id='driftmasters',W=360,H=400,C=colors();const bindings=arcadeGameBindings.resolve(id);let previousRetry=false;let x,y,a,v,slip,score,t,raf,last,ended,keys=new Set(),track=0,chain={seconds:0,gap:0,tier:0,points:0},smoke=[],marks=[],paint="#8f9aff";el.innerHTML=`<div class="hud"><span>Drift <b id="s">0</b></span><span>Best <b id="b">${best(id)}</b></span><button class="btn" id="r">Restart</button></div><select id="track"><option>Oval</option><option>Technical oval</option></select><label>Car colour <select id="paint"><option value="#8f9aff">Lavender</option><option value="#e85757">Red</option><option value="#3ce1bc">Mint</option></select></label><p id="combo" class="hint"></p><canvas width="360" height="400" style="display:block;margin:8px auto"></canvas><p class="hint">W/↑ accelerate · S/↓ brake · A/D steer · Space handbrake. Stay on asphalt for drift points. 45 seconds. Controller: RT/LT, left stick, A handbrake. Remap controls in Arcade Settings.</p>`;const $=x=>el.querySelector('#'+x),ctx=el.querySelector('canvas').getContext('2d');function reset(){track=$('track').selectedIndex;x=180;y=62;a=0;v=0;slip=0;score=0;t=45;ended=false;chain={seconds:0,gap:0,tier:0,points:0};smoke=[];marks=[];paint=$('paint').value;$('s').textContent=0}function road(){const nx=(x-180)/(track?112:125),ny=(y-200)/(track?140:138),r=Math.hypot(nx,ny);return r>=.72&&r<=1.29}function draw(){ctx.fillStyle='#315d41';ctx.fillRect(0,0,W,H);ctx.fillStyle='#d7d5c9';ctx.beginPath();ctx.ellipse(180,200,(track?112:125)*1.33,(track?140:138)*1.33,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#333845';ctx.beginPath();ctx.ellipse(180,200,(track?112:125)*1.29,(track?140:138)*1.29,0,0,Math.PI*2);ctx.fill();ctx.fillStyle='#315d41';ctx.beginPath();ctx.ellipse(180,200,(track?112:125)*.72,(track?140:138)*.72,0,0,Math.PI*2);ctx.fill();ctx.strokeStyle='#eee';ctx.setLineDash([8,12]);ctx.beginPath();ctx.ellipse(180,200,track?112:125,track?140:138,0,0,Math.PI*2);ctx.stroke();ctx.setLineDash([]);for(const m of marks){ctx.fillStyle='#16182266';ctx.fillRect(m.x,m.y,3,3);}for(const p of smoke){ctx.globalAlpha=Math.max(0,p.life)*.45;ctx.fillStyle='#e4e8f0';ctx.beginPath();ctx.arc(p.x,p.y,3+(1-p.life)*10,0,Math.PI*2);ctx.fill();}ctx.globalAlpha=1;ctx.save();ctx.translate(x,y);ctx.rotate(a);ctx.fillStyle=paint;ctx.fillRect(-13,-7,26,14);ctx.fillStyle='#bde7fa';ctx.fillRect(2,-5,6,10);ctx.fillStyle='#111';for(let i of [-8,8])for(let j of [-8,5])ctx.fillRect(i,j,6,3);ctx.restore();ctx.fillStyle='#fff';ctx.font='bold 15px system-ui';ctx.textAlign='center';ctx.fillText(Math.ceil(t)+'s · '+(road()?'ASPHALT':'GRASS'),180,200);if(ended)overlay(ctx,W,H,'Time up!',Math.floor(score)+' points · Restart to retry')}function frame(now){
  const d=Math.min(.05,(now-last)/1000);
  last=now;
  const pad=Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
  const input=action=>bindings[action].codes.some(code=>keys.has(code))?1:pad?.buttons[bindings[action].button]?.value || 0;
  const retry=input('retry')>.55;
  if(ended && retry && !previousRetry) reset();
  previousRetry=retry;
  if(!ended){
    t=Math.max(0,t-d);
    const gas=input('drive'),brake=input('brake'),hand=input('handbrake')>.55;
    const digital=Number(input('right')>.55)-Number(input('left')>.55);
    const turn=digital||arcadeControllerNav.axis(pad,0);
    const limit=road()?210:85;
    v=clamp(v+(gas*165-brake*255-(1-gas)*28-(hand?18:0))*d,0,210);
    if(v>limit) v=Math.max(limit,v-182*d);
    a+=turn*d*(v/100)*(hand?3.0:1.9);slip+=Math.atan2(Math.sin(a-slip),Math.cos(a-slip))*Math.min(1,d*(hand?1.7:5.5));const nx=x+Math.cos(slip)*v*d,ny=y+Math.sin(slip)*v*d;
    x=clamp(nx,12,W-12);y=clamp(ny,12,H-12);
    if(nx!==x || ny!==y) v*=.78;
        smoke.forEach(p=>p.life-=d*1.4);
    smoke=smoke.filter(p=>p.life>0);
    chain=driftChainWindow(chain,road(),v,Math.abs(Math.sin(a-slip)),d);
    score+=chain.points;
    if(chain.points>0) {
      if(Math.random()<d*40) {
        smoke.push({x:x-10*Math.cos(a),y:y-10*Math.sin(a),life:1});
        marks.push({x,y});
        if(marks.length>360) marks.shift();
      }
      $('s').textContent=Math.floor(score);
    }
    $('combo').textContent=chain.tier?'Drift chain '+chain.seconds.toFixed(1)+'s · Tier '+chain.tier:
      'Build a drift chain on asphalt · '+Math.round(v)+' km/h';
    if(t<=0){ended=true;submit(id,Math.floor(score));$('b').textContent=best(id);if(score>=10)arcadeWallet.complete('driftmasters');sfx.win()}}draw();raf=requestAnimationFrame(frame)}const kd=e=>{
    if(e.ctrlKey || e.metaKey || e.altKey || e.target.closest('input,select,textarea,button,summary')) return;
    if(Object.values(bindings).some(action=>action.codes.includes(e.code))) {
      e.preventDefault();keys.add(e.code);
    }
  },ku=e=>keys.delete(e.code),blur=()=>keys.clear();
  document.addEventListener('keydown',kd);document.addEventListener('keyup',ku);window.addEventListener('blur',blur);$('r').onclick=reset;$('track').onchange=reset;$('paint').onchange=()=>paint=$('paint').value;reset();last=performance.now();raf=requestAnimationFrame(frame);return()=>{cancelAnimationFrame(raf);document.removeEventListener('keydown',kd);document.removeEventListener('keyup',ku);window.removeEventListener('blur',blur)}}registerGame({id:'driftmasters',name:'Drift Masters',icon:'🏎️',desc:'Closed-track drifting',order:23,fmt:v=>v+' pts',fn:game});})();