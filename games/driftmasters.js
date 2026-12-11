function driftChainWindow(chain, asphalt, speed, slip, dt) {
  if(!asphalt || speed<=45) return {seconds:0,gap:0,tier:0,points:0};
  if(slip>.15) {
    const seconds=chain.seconds+dt, tier=Math.min(5,1+Math.floor(seconds/2));
    return {seconds,gap:0,tier,points:slip*speed*dt*tier};
  }
  const gap=chain.gap+dt;
  return gap<=.28?{seconds:chain.seconds,gap,tier:chain.tier,points:0}:{seconds:0,gap:0,tier:0,points:0};
}

const driftCircuits={
  oval:{name:'Oval',rx:125,ry:138,width:.285,shape:()=>1},
  technical:{name:'Technical Oval',rx:112,ry:140,width:.285,shape:()=>1},
  hillside:{name:'Hillside Loop',rx:112,ry:125,width:.255,shape:a=>1+.11*Math.cos(2*a+.6)+.075*Math.sin(3*a)},
  harbour:{name:'Harbour Chicane',rx:111,ry:130,width:.245,shape:a=>1+.16*Math.sin(2*a)+.07*Math.cos(4*a)}
};
const driftSetups={
  balanced:{name:'Balanced',power:168,grip:5.5,turn:2.42,top:210},
  agile:{name:'Agile',power:150,grip:6.1,turn:2.82,top:194},
  power:{name:'Power',power:188,grip:4.8,turn:2.28,top:220}
};
const driftPaints={lavender:'#8f9aff',red:'#e85757',mint:'#3ce1bc',amber:'#f3c455'};
const driftClamp=(value,min,max)=>Math.max(min,Math.min(max,value));

function driftOnRoad(track,x,y) {
  const px=(x-180)/track.rx,py=(y-200)/track.ry;
  return Math.abs(Math.hypot(px,py)-track.shape(Math.atan2(py,px)))<=track.width;
}
function driftStep(car,track,setup,input,dt) {
  const asphalt=driftOnRoad(track,car.x,car.y);
  const speed=Math.hypot(car.vx,car.vy);
  const steering=1-Math.exp(-(asphalt?12:7)*dt);
  const speedFactor=(speed/90)/(1+(speed/152)**2);
  const turn=input.steer*setup.turn*speedFactor*(input.handbrake?1.37:1)*(asphalt?1:.77);
  car.yawRate+=(turn-car.yawRate)*steering;
  car.yaw+=car.yawRate*dt;
  const cos=Math.cos(car.yaw),sin=Math.sin(car.yaw);
  let forward=car.vx*cos+car.vy*sin, side=-car.vx*sin+car.vy*cos;
  const throttle=input.drive*(input.handbrake?.82:1);
  const drag=9+speed*.19+(asphalt?0:speed*.58);
  forward=Math.max(0,forward+(setup.power*throttle-input.brake*242-drag-(input.handbrake?28:0))*dt);
  const grip=asphalt?setup.grip:2.4;
  side*=Math.exp(-grip*(input.handbrake?.35:1)*dt);
  const magnitude=Math.hypot(forward,side);
  const limit=asphalt?setup.top:Math.max(80,speed-175*dt);
  const ratio=magnitude>limit?limit/magnitude:1;
  car.vx=(forward*cos-side*sin)*ratio;
  car.vy=(forward*sin+side*cos)*ratio;
  const x=car.x+car.vx*dt,y=car.y+car.vy*dt;
  car.x=driftClamp(x,12,348);
  car.y=driftClamp(y,12,388);
  if(car.x!==x) car.vx*=-.24;
  if(car.y!==y) car.vy*=-.24;
  car.speed=Math.hypot(car.vx,car.vy);
  car.slip=magnitude?Math.abs(side)/magnitude:0;
}

function driftMasters(el) {
  const id='driftmasters', width=360,height=400;
  const bindings=arcadeGameBindings.resolve(id);
  const save=store.d.saves.driftMasters ||= {};
  const keys=new Set(), touches=new Map(), events=new AbortController();
  const {signal}=events;
  const option=(values,selected,label)=>Object.entries(values).map(([key,value])=>
    '<option value="'+key+'" '+(key===selected?'selected':'')+'>'+label(key,value)+'</option>').join('');
  const controls={left:'Left',right:'Right',brake:'Brake',drive:'Throttle',handbrake:'Handbrake'};
  el.innerHTML=`<div class="hud"><span>Drift <b data-drift-score>0</b></span><span>Best <b data-drift-best>${best(id)}</b></span>
    <button class="btn" data-drift-restart>Restart</button></div>
    <div class="drift-options">
      <label>Track <select data-drift-track aria-label="Track">${option(driftCircuits,save.track,(_key,item)=>item.name)}</select></label>
      <label>Setup <select data-drift-setup aria-label="Setup">${option(driftSetups,save.setup,(_key,item)=>item.name)}</select></label>
      <label>Paint <select data-drift-paint aria-label="Paint">${option(driftPaints,save.paint,key=>key[0].toUpperCase()+key.slice(1))}</select></label>
    </div>
    <p data-drift-combo class="hint"></p><canvas width="360" height="400" class="drift-canvas" aria-label="Drift Masters track"></canvas>
    <div class="drift-touch" aria-label="Touch driving controls">${Object.entries(controls).map(([key,label])=>
      `<button class="btn" data-drift-hold="${key}">${label}</button>`).join('')}</div>
    <p class="hint">W/↑ throttle · S/↓ brake · A/D steer · Space handbrake. Stay on asphalt for drift points. Controller: RT/LT, left stick, A handbrake.</p>`;

  const $=name=>el.querySelector('[data-drift-'+name+']');
  const ctx=el.querySelector('canvas').getContext('2d');
  const backdrop=document.createElement('canvas');
  backdrop.width=width;backdrop.height=height;
  const map=backdrop.getContext('2d');
  let car,track,setup,score,chain,time,ended,smoke,marks,frame,last,retryHeld=false,accumulator;

  function path(ctx,shift) {
    ctx.beginPath();
    for(let i=0;i<=120;i++) {
      const theta=i*Math.PI/60,radius=track.shape(theta)+shift;
      const x=180+track.rx*radius*Math.cos(theta),y=200+track.ry*radius*Math.sin(theta);
      if(i===0) ctx.moveTo(x,y);
      else ctx.lineTo(x,y);
    }
    ctx.closePath();
  }
  function drawTrack() {
    map.fillStyle='#315d41';map.fillRect(0,0,width,height);
    map.fillStyle='#d7d5c9';path(map,track.width+.036);map.fill();
    map.fillStyle='#333845';path(map,track.width);map.fill();
    map.fillStyle='#d7d5c9';path(map,-track.width);map.fill();
    map.fillStyle='#315d41';path(map,-track.width-.036);map.fill();
    map.strokeStyle='#eee';map.setLineDash([8,12]);path(map,0);map.stroke();map.setLineDash([]);
  }
  function reset() {
    save.track=$('track').value;
    save.setup=$('setup').value;
    save.paint=$('paint').value;
    store.save();
    track=driftCircuits[save.track];
    setup=driftSetups[save.setup];
    const start=-Math.PI/2;
    car={x:180,y:200-track.ry*track.shape(start),yaw:0,yawRate:0,vx:0,vy:0,speed:0,slip:0};
    score=0;time=45;ended=false;smoke=[];marks=[];accumulator=0;
    chain={seconds:0,gap:0,tier:0,points:0};
    $('score').textContent='0';
    drawTrack();
  }
  function draw() {
    ctx.drawImage(backdrop,0,0);
    ctx.fillStyle='#16182277';
    for(const mark of marks) ctx.fillRect(mark.x,mark.y,3,3);
    ctx.fillStyle='#e4e8f0';
    for(const puff of smoke) {
      ctx.globalAlpha=puff.life*.45;
      ctx.beginPath();ctx.arc(puff.x,puff.y,3+(1-puff.life)*10,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
    ctx.save();ctx.translate(car.x,car.y);ctx.rotate(car.yaw);
    ctx.fillStyle=driftPaints[save.paint];ctx.fillRect(-13,-7,26,14);
    ctx.fillStyle='#bde7fa';ctx.fillRect(1,-5,6,10);
    ctx.fillStyle='#111';
    for(const x of [-9,7]) for(const y of [-8,5]) ctx.fillRect(x,y,6,3);
    ctx.restore();
    ctx.fillStyle='#fff';ctx.font='bold 15px system-ui';ctx.textAlign='center';
    ctx.fillText(Math.ceil(time)+'s · '+(driftOnRoad(track,car.x,car.y)?'ASPHALT':'GRASS'),180,200);
    if(ended) overlay(ctx,width,height,'Time up!',Math.floor(score)+' points · Restart to retry');
  }
  const step=1/120;
  function tick(now) {
    const dt=Math.min(.075,(now-last)/1000);
    last=now;
    const pad=Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
    const held=[...touches.values()];
    const input=action=>bindings[action].codes.some(code=>keys.has(code)) || held.includes(action)
      ?1:pad?.buttons[bindings[action].button]?.value || 0;
    const retry=input('retry')>.55;
    if(ended && retry && !retryHeld) reset();
    retryHeld=retry;
    if(!ended) {
      accumulator+=dt;
      const digital=Number(input('right')>.55)-Number(input('left')>.55);
      const axis=arcadeControllerNav.axis(pad,0),deadzone=arcadeControllerNav.deadzone(.16);
      const steer=digital||Math.sign(axis)*Math.max(0,(Math.abs(axis)-deadzone)/(1-deadzone));
      const action={steer,drive:input('drive'),brake:input('brake'),handbrake:input('handbrake')>.55};
      while(accumulator>=step && time>0) {
        accumulator-=step;time=Math.max(0,time-step);
        driftStep(car,track,setup,action,step);
        chain=driftChainWindow(chain,driftOnRoad(track,car.x,car.y),car.speed,car.slip,step);
        score+=chain.points;
      }
      for(const puff of smoke) puff.life-=dt*1.4;
      while(smoke.length && smoke[0].life<=0) smoke.shift();
      if(chain.points>0 && Math.random()<dt*40) {
        smoke.push({x:car.x-10*Math.cos(car.yaw),y:car.y-10*Math.sin(car.yaw),life:1});
        marks.push({x:car.x,y:car.y});
        if(marks.length>360) marks.shift();
      }
      $('score').textContent=Math.floor(score);
      $('combo').textContent=chain.tier?'Drift chain '+chain.seconds.toFixed(1)+'s · Tier '+chain.tier:
        'Build a drift chain on asphalt · '+Math.round(car.speed)+' km/h';
      if(time<=0) {
        ended=true;submit(id,Math.floor(score));$('best').textContent=best(id);
        if(score>=10) arcadeWallet.complete(id);
        sfx.win();
      }
    }
    draw();frame=requestAnimationFrame(tick);
  }
  const handled=Object.values(bindings).flatMap(action=>action.codes);
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,select,textarea,button,summary')) return;
    if(handled.includes(event.code)) { event.preventDefault();keys.add(event.code); }
  },{signal});
  document.addEventListener('keyup',event=>keys.delete(event.code),{signal});
  window.addEventListener('blur',()=>{keys.clear();touches.clear();},{signal});
  el.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-drift-hold]');
    if(!button) return;
    event.preventDefault();
    button.setPointerCapture(event.pointerId);
    touches.set(event.pointerId,button.dataset.driftHold);
  },{signal});
  for(const type of ['pointerup','pointercancel','lostpointercapture']) {
    el.addEventListener(type,event=>touches.delete(event.pointerId),{signal});
  }
  $('restart').onclick=reset;
  $('track').onchange=reset;
  $('setup').onchange=reset;
  $('paint').onchange=()=>{save.paint=$('paint').value;store.save();};
  reset();last=performance.now();frame=requestAnimationFrame(tick);
  return ()=>{cancelAnimationFrame(frame);events.abort();};
}

registerGame({id:'driftmasters',name:'Drift Masters',icon:'🏎️',desc:'Closed-track drifting',order:23,fmt:value=>value+' pts',fn:driftMasters});
