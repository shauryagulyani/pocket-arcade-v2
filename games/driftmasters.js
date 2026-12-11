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

function driftLead(track,time,out) {
  const angle=-Math.PI/2+.48+time*.91;
  const radius=track.shape(angle)+Math.sin(angle*2.8)*.073;
  const nextAngle=angle+.012;
  const nextRadius=track.shape(nextAngle)+Math.sin(nextAngle*2.8)*.073;
  const x=180+track.rx*radius*Math.cos(angle),y=200+track.ry*radius*Math.sin(angle);
  out.x=x;out.y=y;
  out.yaw=Math.atan2(200+track.ry*nextRadius*Math.sin(nextAngle)-y,
    180+track.rx*nextRadius*Math.cos(nextAngle)-x)+Math.sin(angle*1.7)*.27;
  return out;
}
function driftTandem(car,lead) {
  const dx=lead.x-car.x,dy=lead.y-car.y,range=Math.hypot(dx,dy);
  return range>=22 && range<=72 && dx*Math.cos(lead.yaw)+dy*Math.sin(lead.yaw)>0;
}

function driftMasters(el) {
  const id='driftmasters', width=360,height=400;
  const bindings=arcadeGameBindings.resolve(id);
  const save=store.d.saves.driftMasters ||= {};
  const variants={score:'Score attack',zones:'Drift zones',tandem:'Tandem practice'};
  const compounds={street:{name:'Street',grip:1,turn:1},sport:{name:'Sport',grip:1.12,turn:1.06},
    drift:{name:'Drift',grip:.87,turn:1.11}};
  const lead={};
  const smoke=Array.from({length:48},()=>({x:0,y:0,life:0}));
  let engineSound,puffSlot=0,puffBudget=0;
  const livery=arcadeSeasonStyle.status()?.equipped?.vehicle;
  const paintColour=()=>livery?arcadeSeasonStyle.accent(livery.accent):driftPaints[save.paint];
  const keys=new Set(), touches=new Map(), events=new AbortController();
  const {signal}=events;
  const option=(values,selected,label)=>Object.entries(values).map(([key,value])=>
    '<option value="'+key+'" '+(key===selected?'selected':'')+'>'+label(key,value)+'</option>').join('');
  const controls={left:'Left',right:'Right',brake:'Brake',drive:'Throttle',handbrake:'Handbrake'};
  el.innerHTML=`<div class="hud"><span>Drift <b data-drift-score>0</b></span><span>Best <b data-drift-best>${best(id)}</b></span>
    <button class="btn" data-drift-restart>Restart</button></div>
    <div class="drift-options">
      <label>Track <select data-drift-track aria-label="Track">${option(driftCircuits,save.track,(_key,item)=>item.name)}</select></label>
      <label>Event <select data-drift-event aria-label="Event">${option(variants,save.event,(_key,label)=>label)}</select></label>
    </div>
    <details class="drift-garage"><summary>Driver garage</summary><div class="drift-options">
      <label>Setup <select data-drift-setup aria-label="Setup">${option(driftSetups,save.setup,(_key,item)=>item.name)}</select></label>
      <label>Paint <select data-drift-paint aria-label="Paint">${option(driftPaints,save.paint,key=>key[0].toUpperCase()+key.slice(1))}</select></label>
      <label>Tyre compound <select data-drift-compound>${option(compounds,save.compound,(_key,item)=>item.name)}</select></label>
    </div></details>
    <p data-drift-objective class="hint"></p><p data-drift-combo class="hint"></p><canvas width="360" height="400" class="drift-canvas" aria-label="Drift Masters track"></canvas>
    <div class="drift-touch" aria-label="Touch driving controls">${Object.entries(controls).map(([key,label])=>
      `<button class="btn" data-drift-hold="${key}">${label}</button>`).join('')}</div>
    <p class="hint">W/↑ throttle · S/↓ brake · A/D steer · Space handbrake. Stay on asphalt for drift points. Controller: RT/LT, left stick, A handbrake.</p>`;

  const $=name=>el.querySelector('[data-drift-'+name+']');
  const canvas=el.querySelector('canvas');
  canvas.tabIndex=-1;
  const ctx=canvas.getContext('2d');
  const backdrop=document.createElement('canvas');
  backdrop.width=width;backdrop.height=height;
  const map=backdrop.getContext('2d');
  let car,track,setup,score,chain,time,ended,marks,frame,last,retryHeld=false,accumulator,zones;
  const carArt=document.createElement('canvas');
  carArt.width=42;carArt.height=26;
  const art=carArt.getContext('2d');
  const zoneCentres=[-.55,1.18,2.93];
  function vehicleArt() {
    art.clearRect(0,0,42,26);
    art.save();art.translate(21,13);
    art.fillStyle='#141a20';
    for(const x of [-11,7]) for(const y of [-11,7]) art.fillRect(x,y,6,4);
    const paint=art.createLinearGradient(0,-9,0,9);
    paint.addColorStop(0,'#e9e8fb');paint.addColorStop(.25,paintColour());paint.addColorStop(1,'#3c304c');
    art.fillStyle=paint;art.beginPath();art.roundRect(-16,-8.4,32,16.8,4);art.fill();
    art.fillStyle='#222e3d';art.beginPath();art.roundRect(-9,-7,14,14,3);art.fill();
    art.fillStyle='#a0d1ed';art.fillRect(1,-6,4,12);
    art.fillStyle=paintColour();art.fillRect(-6,-6,6,12);
    art.fillStyle='#ffeccb';for(const y of [-5,3]) art.fillRect(12,y,2,3);
    art.fillStyle='#ff624f';for(const y of [-5,3]) art.fillRect(-15,y,2,3);
    art.fillStyle='#111925';art.fillRect(-16,-8,3,16);
    art.restore();
  }
  function openAudio() {
    if(engineSound) return;
    const context=audio();
    if(!context) return;
    const oscillator=context.createOscillator(),filter=context.createBiquadFilter(),gain=context.createGain();
    oscillator.type='sawtooth';filter.type='lowpass';gain.gain.value=0;
    oscillator.connect(filter).connect(gain).connect(context.destination);
    oscillator.start();
    engineSound={context,oscillator,filter,gain};
  }
  function updateEngine(throttle) {
    if(!engineSound) return;
    const {context,oscillator,filter,gain}=engineSound;
    const at=context.currentTime;
    const rev=car.speed*(car.speed>102?.46:.78)+throttle*46;
    oscillator.frequency.setTargetAtTime(29+rev,at,.09);
    filter.frequency.setTargetAtTime(145+rev*3,at,.12);
    gain.gain.setTargetAtTime(!ended && store.d.settings.sound!==false?.016+throttle*.035:0,at,.11);
  }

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
    if(save.event==='zones') {
      for(const angle of zoneCentres) {
        map.beginPath();
        for(let step=-8;step<=8;step++) {
          const direction=angle+step*.044,radius=track.shape(direction);
          const x=180+track.rx*radius*Math.cos(direction),y=200+track.ry*radius*Math.sin(direction);
          if(step===-8) map.moveTo(x,y);else map.lineTo(x,y);
        }
        map.lineWidth=15;map.strokeStyle='#dfb06488';map.stroke();map.lineWidth=1;
      }
    }
    map.strokeStyle='#eee';map.setLineDash([8,12]);path(map,0);map.stroke();map.setLineDash([]);
  }
  function reset() {
    save.track=$('track').value;
    save.event=$('event').value;
    save.compound=$('compound').value;
    save.setup=$('setup').value;
    save.paint=$('paint').value;
    store.save();
    track=driftCircuits[save.track];
    const base=driftSetups[save.setup], compound=compounds[save.compound];
    setup={...base,grip:base.grip*compound.grip,turn:base.turn*compound.turn};
    const start=-Math.PI/2;
    car={x:180,y:200-track.ry*track.shape(start),yaw:0,yawRate:0,vx:0,vy:0,speed:0,slip:0};
    score=0;time=45;ended=false;marks=[];accumulator=0;
    for(const puff of smoke) puff.life=0;
    puffSlot=puffBudget=0;
    zones=zoneCentres.map(()=>0);
    if(save.event==='tandem') driftLead(track,0,lead);
    vehicleArt();
    chain={seconds:0,gap:0,tier:0,points:0};
    $('score').textContent='0';
    drawTrack();
  }
  function draw() {
    ctx.drawImage(backdrop,0,0);
    ctx.fillStyle='#16182277';
    for(const mark of marks) ctx.fillRect(mark.x,mark.y,3,3);
    for(const puff of smoke) {
      if(puff.life<=0) continue;
      ctx.globalAlpha=puff.life*.45;
      ctx.fillStyle='#e0e5eb';
      ctx.beginPath();ctx.arc(puff.x,puff.y,3+(1-puff.life)*11,0,Math.PI*2);ctx.fill();
    }
    ctx.globalAlpha=1;
    if(save.event==='tandem') {
      ctx.save();ctx.translate(lead.x,lead.y);ctx.rotate(lead.yaw);
      ctx.fillStyle='#ffd76b';ctx.beginPath();ctx.roundRect(-15,-8,30,16,4);ctx.fill();
      ctx.fillStyle='#423a36';ctx.fillRect(-8,-6,12,12);
      ctx.restore();
    }
    ctx.save();ctx.translate(car.x,car.y);ctx.rotate(car.yaw);
    ctx.drawImage(carArt,-21,-13);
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
        if(save.event==='tandem') {
          driftLead(track,45-time,lead);
          if(driftTandem(car,lead)) score+=chain.points;
        } else if(save.event==='zones') {
          const angle=Math.atan2((car.y-200)/track.ry,(car.x-180)/track.rx);
          const zone=zoneCentres.findIndex(centre=>Math.abs(Math.atan2(Math.sin(angle-centre),Math.cos(angle-centre)))<.36);
          if(zone>=0) { zones[zone]+=chain.points;score+=chain.points; }
        } else score+=chain.points;
      }
      for(const puff of smoke) {
        if(puff.life<=0) continue;
        puff.life-=dt*1.45;
        puff.x+=puff.vx*dt;
        puff.y+=puff.vy*dt;
      }
      if(chain.points>0) {
        puffBudget+=dt*(20+car.slip*55);
        while(puffBudget>=1) {
          puffBudget--;
          const side=puffSlot%2?1:-1,cos=Math.cos(car.yaw),sin=Math.sin(car.yaw);
          const x=car.x-10*cos-side*6*sin,y=car.y-10*sin+side*6*cos;
          Object.assign(smoke[puffSlot++%smoke.length],{x,y,life:1,vx:car.vx*.16-side*3,vy:car.vy*.16+side*3});
          marks.push({x,y});
          if(marks.length>360) marks.shift();
        }
      }
      updateEngine(action.drive);
      $('score').textContent=Math.floor(score);
      $('combo').textContent=chain.tier?'Drift chain '+chain.seconds.toFixed(1)+'s · Tier '+chain.tier:
        'Build a drift chain on asphalt · '+Math.round(car.speed)+' km/h';
      const objective=save.event==='zones'?'Clear all three marked zones · '+zones.filter(value=>value>=25).length+'/3':
        save.event==='tandem'?'Drift behind the lead car · '+Math.round(Math.hypot(car.x-lead.x,car.y-lead.y))+' m gap':
          'Score points by linking drifts on asphalt.';
      if($('objective').textContent!==objective) $('objective').textContent=objective;
      if(time<=0) {
        ended=true;updateEngine(0);
        if(save.event==='score') {
          submit(id,Math.floor(score));$('best').textContent=best(id);
          if(score>=10) arcadeWallet.complete(id);
        } else {
          const records=save.practice ||= {};
          const key=save.track+':'+save.event;
          records[key]=Math.max(records[key]||0,Math.floor(score));
          $('objective').textContent='Best on this circuit · '+records[key]+' points';
          store.save();
        }
        sfx.win();
      }
      draw();
    }
    frame=requestAnimationFrame(tick);
  }
  const handled=Object.values(bindings).flatMap(action=>action.codes);
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.metaKey || event.altKey || event.target.closest('input,select,textarea,button,summary')) return;
    if(handled.includes(event.code)) { event.preventDefault();openAudio();keys.add(event.code); }
  },{signal});
  document.addEventListener('keyup',event=>keys.delete(event.code),{signal});
  window.addEventListener('blur',()=>{keys.clear();touches.clear();},{signal});
  el.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-drift-hold]');
    if(!button) return;
    event.preventDefault();openAudio();
    button.setPointerCapture(event.pointerId);
    touches.set(event.pointerId,button.dataset.driftHold);
  },{signal});
  for(const type of ['pointerup','pointercancel','lostpointercapture']) {
    el.addEventListener(type,event=>touches.delete(event.pointerId),{signal});
  }
  $('restart').onclick=()=>{reset();canvas.focus({preventScroll:true});};
  $('track').onchange=reset;
  $('setup').onchange=reset;
  $('event').onchange=reset;
  $('compound').onchange=reset;
  $('paint').onchange=()=>{save.paint=$('paint').value;store.save();vehicleArt();if(ended) draw();};
  reset();last=performance.now();frame=requestAnimationFrame(tick);
  return ()=>{
    if(engineSound) {
      engineSound.oscillator.stop();
      for(const node of ['oscillator','filter','gain']) engineSound[node].disconnect();
    }
    cancelAnimationFrame(frame);events.abort();
  };
}

registerGame({id:'driftmasters',name:'Drift Masters',icon:'🏎️',desc:'Closed-track drifting',order:23,fmt:value=>value+' pts',fn:driftMasters});
