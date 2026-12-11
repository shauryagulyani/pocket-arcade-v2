function rocketArena(root,options) {
  const online=options?.rocketRoom;
  const seat=online?.seat ?? 0;
  const rpc=(action,payload)=>arcadeOnline.rankRpc('arcade_live',{action,room_code:online.code,...(payload?{payload}:{})},controller.signal);
  const {field,create,step,readSnapshot,controls,idle}=rocketArenaCore;
  const bindings=arcadeGameBindings.resolve('rocket-arena');
  const colors={mint:'#68f2bf',ice:'#7ebdff',orchid:'#dda4fe',sunset:'#ffb069'};
  const saved=store.d.saves.rocketArena ||= {color:'mint',decal:'stripe',boost:'mint',wins:0,best:0};
  const controller=new AbortController(), events={signal:controller.signal};
  const keys=new Set(), pointers=new Map();
  let state=create(), settings, screen='setup', frame=0, previous=0, lag=0, previousPhase='', previousPads=[];
  let needsPaint=true, network=null, sending=false, opened=false, remote=idle, lastPeer=0, lastSync=0;
  let from=null, arrived=0;
  const statusText=message=>{ if($('[data-rocket-network]').textContent!==message)$('[data-rocket-network]').textContent=message; };
  const fixed=1/120, size=15, middleX=500, middleY=305;
  const formatClock = seconds => Math.floor(Math.ceil(seconds)/60)+':'+String(Math.ceil(seconds)%60).padStart(2,'0');

  root.innerHTML=`<section class="rocket-arena">
    <div class="rocket-hud"><div class="rocket-team"><small data-rocket-side="0">YOU</small><strong data-rocket-home>0</strong></div>
      <div class="rocket-time"><small data-rocket-opponent>LOCAL MATCH</small><strong data-rocket-clock>2:00</strong></div>
      <div class="rocket-team"><small data-rocket-side="1">BOT</small><strong data-rocket-away>0</strong></div></div>
    <div class="rocket-board"><canvas width="1000" height="610" tabindex="0" aria-label="Top-down car football arena"></canvas>
      <div class="rocket-overlay" data-rocket-overlay></div></div>
    <div class="rocket-commands">
      <label>Boost <progress max="100" value="100" data-rocket-boost></progress></label>
      ${online?'<button class="btn" data-rocket-action="leave">Leave room</button>':'<button class="btn" data-rocket-action="pause">Pause</button><button class="btn" data-rocket-action="setup">Match setup</button>'}
    </div>
    <p class="v5-status" role="status" data-rocket-network></p>
    <div class="rocket-touch" aria-label="Touch controls">
      <button class="btn" data-rocket-hold="left" aria-label="Turn left">←</button>
      <button class="btn" data-rocket-hold="right" aria-label="Turn right">→</button>
      <button class="btn" data-rocket-hold="brake">Brake</button>
      <button class="btn" data-rocket-hold="drive">Drive</button>
      <button class="btn" data-rocket-hold="jump">Jump</button>
      <button class="btn" data-rocket-hold="boost">Boost</button>
    </div>
    <details><summary>Controls</summary><p>Default keyboard controls are W/A/S/D or the arrows, Space to jump, Shift to boost, and Esc to pause. On a standard gamepad use left stick to turn, right trigger to drive, left trigger to brake, A or Cross to jump, and X or Square to boost. Remap controls in Settings.</p></details>
  </section>`;

  const $=selector=>root.querySelector(selector);
  const canvas=$('canvas'), ctx=canvas.getContext('2d');
  const overlay=$('[data-rocket-overlay]');
  const stage=document.createElement('canvas');
  stage.width=canvas.width; stage.height=canvas.height;
  const backdrop=stage.getContext('2d');
  const x=meters=>middleX+meters*size, y=meters=>middleY+meters*size;

  function scenery() {
    const dark=backdrop.createLinearGradient(0,0,1000,610);
    dark.addColorStop(0,'#132b40'); dark.addColorStop(.55,'#101a36'); dark.addColorStop(1,'#281b48');
    backdrop.fillStyle=dark; backdrop.fillRect(0,0,1000,610);
    const left=x(-field.halfLength), top=y(-field.halfWidth), width=field.halfLength*2*size, height=field.halfWidth*2*size;
    backdrop.fillStyle='#1c5963'; backdrop.fillRect(left,top,width,height);
    for (let index=0;index<12;index++) {
      backdrop.fillStyle=index%2?'#124652':'#154d56';
      backdrop.fillRect(left+width*index/12,top,width/12,height);
    }
    backdrop.strokeStyle='#94e8e186'; backdrop.lineWidth=2;
    backdrop.strokeRect(left+.5,top+.5,width-1,height-1);
    backdrop.beginPath(); backdrop.moveTo(500,top); backdrop.lineTo(500,top+height); backdrop.stroke();
    backdrop.beginPath(); backdrop.arc(500,305,66,0,Math.PI*2); backdrop.stroke();
    backdrop.fillStyle='#d9ffea'; backdrop.beginPath(); backdrop.arc(500,305,4,0,Math.PI*2); backdrop.fill();
    for (const side of [-1,1]) {
      const end=x(side*field.halfLength);
      const front=end+side*38, inner=end-side*89;
      const post=color=>{ backdrop.strokeStyle=color; backdrop.lineWidth=4; };
      const color=side<0?'#68f2bf':'#ffad78';
      backdrop.fillStyle=side<0?'#386a58':'#774343';
      backdrop.fillRect(Math.min(end,front),y(-field.opening),38,field.opening*2*size);
      backdrop.strokeStyle='#dbefef64'; backdrop.lineWidth=1;
      for (let i=-4;i<=4;i++) {
        backdrop.beginPath(); backdrop.moveTo(end,y(i)); backdrop.lineTo(front,y(i)); backdrop.stroke();
      }
      for (let i=9;i<38;i+=9) {
        backdrop.beginPath(); backdrop.moveTo(end+side*i,y(-field.opening)); backdrop.lineTo(end+side*i,y(field.opening)); backdrop.stroke();
      }
      post(color);
      backdrop.strokeRect(Math.min(end,front),y(-field.opening),38,field.opening*2*size);
      post('#a7e5de61');
      backdrop.lineWidth=2;
      backdrop.strokeRect(Math.min(end,inner),y(-8.5),Math.abs(end-inner),17*size);
      backdrop.fillStyle=color;
      backdrop.fillRect(end-5,y(-field.opening)-5,10,10);
      backdrop.fillRect(end-5,y(field.opening)-5,10,10);
    }
    for (let i=0;i<23;i++) {
      backdrop.fillStyle=i%3===0?'#76cdba':'#46617c';
      backdrop.fillRect(55+i*40,35,13,5);
      backdrop.fillRect(55+i*40,570,13,5);
    }
  }

  function paint(now=performance.now()) {
    let view=state;
    if(online && seat===1 && from && state.phase==='play' && from.phase==='play') {
      const blend=Math.min(1,(now-arrived)/250);
      const animate=(old,next)=>({...next,
        x:old.x+(next.x-old.x)*blend,y:old.y+(next.y-old.y)*blend,z:old.z+(next.z-old.z)*blend,
        angle:old.angle===undefined?undefined:old.angle+Math.atan2(Math.sin(next.angle-old.angle),Math.cos(next.angle-old.angle))*blend
      });
      view={...state,ball:animate(from.ball,state.ball),cars:state.cars.map((car,i)=>animate(from.cars[i],car))};
    }
    ctx.drawImage(stage,0,0);
    const shadows=view.cars.map(car=>[x(car.x)+4,y(car.y)+4,19,11]);
    shadows.push([x(view.ball.x)+4,y(view.ball.y)+6,11,7]);
    ctx.fillStyle='#06111b80';
    for (const [cx,cy,w,h] of shadows) {
      ctx.beginPath(); ctx.ellipse(cx,cy,w,h,0,0,Math.PI*2); ctx.fill();
    }
    for (const [index,car] of view.cars.entries()) {
      const primary=index===seat?(colors[saved.color]||colors.mint):index===0?'#68f2bf':'#ffa66e';
      ctx.save();
      ctx.translate(x(car.x),y(car.y)-car.z*6);
      ctx.rotate(car.angle);
      if (car.boosting) {
        const jet=ctx.createLinearGradient(-54,0,-16,0);
        jet.addColorStop(0,'#ffffff00'); jet.addColorStop(1,index===0?colors[saved.boost]||colors.mint:'#ffc491');
        ctx.fillStyle=jet; ctx.beginPath(); ctx.moveTo(-17,-6); ctx.lineTo(-55,0); ctx.lineTo(-17,6); ctx.fill();
      }
      ctx.fillStyle='#152338';
      for (const px of [-14,7]) for (const py of [-11,7]) ctx.fillRect(px,py,10,5);
      ctx.fillStyle=primary;
      ctx.beginPath(); ctx.moveTo(-20,-9); ctx.lineTo(14,-10); ctx.lineTo(22,-6); ctx.lineTo(22,6); ctx.lineTo(14,10); ctx.lineTo(-20,9); ctx.closePath(); ctx.fill();
      ctx.fillStyle='#20304b'; ctx.fillRect(-6,-7,14,14);
      ctx.fillStyle='#e4f6f7'; ctx.fillRect(17,-7,4,3); ctx.fillRect(17,4,4,3);
      ctx.fillStyle='#f17c67';ctx.fillRect(-20,-7,3,4);ctx.fillRect(-20,3,3,4);
      if (index===0 && saved.decal==='number') {
        ctx.fillStyle='#f2f9fd';ctx.font='800 10px system-ui';ctx.textAlign='center';ctx.fillText('7',1,4);
      } else { ctx.fillStyle='#ffffff85';ctx.fillRect(-3,-1,19,2); }
      ctx.restore();
    }
    const ball=view.ball, bx=x(ball.x), by=y(ball.y)-(ball.z-.65)*7.8, r=9+(ball.z-.65)*.85;
    const glow=ctx.createRadialGradient(bx-3,by-4,1,bx,by,r);
    glow.addColorStop(0,'#fffce0');glow.addColorStop(.70,'#ffda7c');glow.addColorStop(1,'#b96e24');
    ctx.fillStyle=glow;ctx.beginPath();ctx.arc(bx,by,r,0,Math.PI*2);ctx.fill();
    ctx.strokeStyle='#875922a8';ctx.lineWidth=1;
    ctx.beginPath();ctx.ellipse(bx,by,r*.67,r*.39,ball.rotation,0,Math.PI*2);ctx.stroke();
  }

  function colorOptions(selected) {
    return Object.keys(colors).map(id=>`<option value="${id}" ${id===selected?'selected':''}>${id[0].toUpperCase()+id.slice(1)}</option>`).join('');
  }
  function drawSetup() {
    overlay.innerHTML=`<form class="rocket-card" data-rocket-setup><h3>Rocket Arena</h3>
      <label>Opponent <select name="opponent">
        <option value="practice">Free training · no opponent</option><option value="wall-pass">Wall-pass training</option><option value="rookie" selected>Rookie bot</option><option value="club">Club bot</option></select></label>
      <div class="rocket-form-grid"><label>Match time <select name="seconds">
        <option value="60">1 minute</option><option value="120" selected>2 minutes</option><option value="180">3 minutes</option></select></label>
        <label>Goals to win <select name="limit"><option value="3">3 goals</option><option value="5">5 goals</option><option value="7">7 goals</option></select></label></div>
      <details><summary>Car and boost</summary><div class="rocket-form-grid">
        <label>Car colour <select name="color">${colorOptions(saved.color)}</select></label>
        <label>Boost colour <select name="boost">${colorOptions(saved.boost)}</select></label>
        <label>Decal <select name="decal"><option value="stripe">Stripe</option><option value="number" ${saved.decal==='number'?'selected':''}>Number 7</option></select></label>
      </div></details><button class="btn big">Start match</button> <button type="button" class="btn" data-rocket-action="online">Private online 1v1</button><p>Personal best: ${saved.best||0} goals · ${saved.wins||0} bot match wins</p></form>`;
  }

  function drawOverlay() {
    const playing=screen==='match' && state.phase==='play';
    overlay.hidden=playing;
    $('.rocket-touch').classList.toggle('rocket-controls-visible',playing);
    const pause=$('[data-rocket-action=pause]');
    if (pause) pause.disabled=screen!=='match' || state.phase==='final';
    if (screen==='connecting') { overlay.innerHTML='<p class="rocket-splash">Waiting for both players</p>';return; }
    if (screen==='setup') { drawSetup(); return; }
    if (screen==='paused') {
      overlay.innerHTML='<section class="rocket-card"><h3>Paused</h3><button class="btn" data-rocket-action="resume">Resume match</button> <button class="btn" data-rocket-action="restart">Restart match</button></section>';
      overlay.querySelector('button').focus({preventScroll:true});
    } else if (state.phase==='goal') {
      overlay.innerHTML=`<p class="rocket-splash">${state.lastGoal===0?'GOAL!':'ORANGE SCORES'}</p>`;
    } else if (state.phase==='kickoff') {
      overlay.innerHTML=`<p class="rocket-splash">${state.overtime?'OT · ':''}${Math.max(1,Math.ceil(state.delay))}</p>`;
    } else if (state.phase==='final') {
      const won=state.scores[seat]>state.scores[1-seat];
      overlay.innerHTML=`<section class="rocket-card"><h3>${won?'You win!':online?'Opponent wins':'Bot wins'}</h3>
        <p class="rocket-final-score">${state.scores.join(' – ')}</p>
        ${online?'<button class="btn big" data-rocket-action="lobby">Return to lobby</button>':'<button class="btn big" data-rocket-action="restart">Play again</button>'}</section>`;
      overlay.querySelector('button').focus({preventScroll:true});
    }
  }

  function hud() {
    const training=state.opponent==='practice';
    $('[data-rocket-home]').textContent=state.scores[0];
    $('[data-rocket-away]').textContent=state.scores[1];
    $('[data-rocket-opponent]').textContent=online?'PRIVATE 1V1':training?'TRAINING':state.opponent==='club'?'CLUB BOT':'ROOKIE BOT';
    $('[data-rocket-clock]').textContent=training?(state.drill==='wall-pass'?'WALL PASS':'FREE PLAY'):state.overtime?'OVERTIME':formatClock(state.remaining);
    $('[data-rocket-boost]').value=state.cars[seat]?.boost || 0;
  }

  function resetInput() { keys.clear(); pointers.clear(); }
  function start() {
    resetInput();
    state=create(settings);
    screen='match';
    previousPhase='';
    drawOverlay(); hud();
    canvas.focus({preventScroll:true});
  }
  async function action(name) {
    if(name==='online'){show('multiplayer',{suggested:'live:rocket-arena'});return;}
    if(name==='lobby'){show('multiplayer',online);return;}
    if(name==='leave'){
      if(sending || !confirm('Close this live match?'))return;
      sending=true;
      try { await rpc('leave'); if(!controller.signal.aborted)show('multiplayer'); }
      catch(error){if(!controller.signal.aborted)statusText(error.message);}
      finally { sending=false; }
      return;
    }
    if(online)return;
    if (name==='setup') { screen='setup'; resetInput(); drawOverlay(); needsPaint=true; }
    if (name==='pause' && screen==='match' && state.phase!=='final') {
      screen='paused'; resetInput(); drawOverlay();
    }
    if (name==='resume' && screen==='paused') {
      screen='match'; drawOverlay(); canvas.focus({preventScroll:true});
    }
    if (name==='restart' && settings) start();
  }

  function input() {
    const pad=Array.from(navigator.getGamepads?.()||[]).find(item=>item?.mapping==='standard');
    const button=index=>pad?.buttons[index]?.value||0;
    const edge=index=>button(index)>.55 && !previousPads[index];
    if (edge(bindings.pause.button)) action(screen==='paused'?'resume':'pause');
    if (edge(0) && screen==='setup') overlay.querySelector('form')?.requestSubmit();
    else if (edge(0) && state.phase==='final') action('restart');
    previousPads=Array.from(pad?.buttons||[],button=>button.value>.55);
    const touch=key=>Array.from(pointers.values()).includes(key);
    const pressed=action=>bindings[action].codes.some(code=>keys.has(code));
    const left=pressed('left')||touch('left'), right=pressed('right')||touch('right');
    const turn=arcadeControllerNav.axis(pad,0,.17);
    const drive=pressed('drive')||touch('drive')?1:button(bindings.drive.button);
    const brake=pressed('brake')||touch('brake')?1:button(bindings.brake.button);
    return {turn:left||right?Number(right)-Number(left):turn,drive:drive-brake,
      jump:pressed('jump')||touch('jump')||button(bindings.jump.button)>.55,
      boost:pressed('boost')||touch('boost')||button(bindings.boost.button)>.55};
  }

  async function exchange(player,now) {
    if(sending || network?.closed || now-lastSync<250) return;
    lastSync=now;sending=true;
    const snapshot={game:'rocket-arena',version:1,state,done:state.phase==='final'};
    try {
      const reply=await (opened?rpc('sync',seat===0?snapshot:controls(player)):rpc('get'));
      if(controller.signal.aborted)return;
      const recovered=readSnapshot(reply.snapshot);
      if(recovered && (!opened || seat===1 && JSON.stringify(reply.snapshot)!==JSON.stringify(network?.snapshot))) {
        from=state;state=recovered;arrived=performance.now();
      }
      network=reply;opened=true;
      lastPeer=performance.now()-(Number(seat===0?reply.guestAge:reply.hostAge) || 0)*1000;
      if(seat===0)remote=controls(reply.input);
      for(const index of [0,1]) $("[data-rocket-side='"+index+"']").textContent=(reply.players?.[index] || ('Player '+(index+1)))+
        (index===seat?' (you)':'');
      statusText(reply.closed?'Room closed. Return to the room browser.':'');
    } catch(error) {
      if(!controller.signal.aborted && !/sync too fast/i.test(error.message))statusText(error.message);
    } finally {sending=false;}
  }

  function loop(now) {
    const delta=previous?Math.min(.1,(now-previous)/1000):0;
    previous=now;
    const player=input();
    if(online) {
      exchange(player,now);
      const next=state.phase==='final'?'match':opened&&network?.joined&&!network.closed&&now-lastPeer<3600?'match':'connecting';
      if(next!==screen){screen=next;previousPhase='';lag=0;drawOverlay();needsPaint=true;}
    }
    if(screen==='match') {
      if(state.phase!=='final' && (!online || seat===0)) {
        lag+=delta;
        while(lag>=fixed){step(state,player,fixed,remote);lag-=fixed;}
      }
      const phase=state.phase==='kickoff'?state.phase+Math.ceil(state.delay):state.phase;
      if(phase!==previousPhase) {
        if(state.phase==='goal')sfx.match();
        if(state.phase==='final' && !online) {
          saved.best=Math.max(saved.best||0,state.scores[0]);
          if(state.scores[0]>state.scores[1]){saved.wins=(saved.wins||0)+1;sfx.win();}
          store.save();
        }
        previousPhase=phase;drawOverlay();
      }
      hud();paint(now);
    } else if(needsPaint){paint(now);needsPaint=false;}
    frame=requestAnimationFrame(loop);
  }

  const keyActions=new Set(Object.entries(bindings).filter(([id])=>id!=='pause').flatMap(([,binding])=>binding.codes));
  document.addEventListener('keydown',event=>{
    if (event.ctrlKey||event.metaKey||event.altKey) return;
    if (!event.target.closest('input,textarea,select') && bindings.pause.codes.includes(event.code)) {
      if(!event.repeat){event.preventDefault();action(screen==='paused'?'resume':'pause');}
      return;
    }
    if (event.target.closest('input,textarea,select') || !keyActions.has(event.code) || screen!=='match' || state.phase==='final') return;
    if (['Enter','Space'].includes(event.code) && event.target.closest('button,summary')) return;
    event.preventDefault(); keys.add(event.code);
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  document.addEventListener('visibilitychange',()=>{
    resetInput();
    if (document.hidden) { action('pause'); cancelAnimationFrame(frame); frame=0; }
    else if (!frame) { previous=0; lag=0; frame=requestAnimationFrame(loop); }
  },events);
  window.addEventListener('blur',resetInput,events);
  root.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-rocket-hold]');
    if (!button || screen!=='match') return;
    event.preventDefault();button.setPointerCapture(event.pointerId);
    pointers.set(event.pointerId,button.dataset.rocketHold);
  },events);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event=>pointers.delete(event.pointerId),events);
  root.addEventListener('click',event=>{
    const button=event.target.closest('[data-rocket-action]');
    if (button) action(button.dataset.rocketAction);
  },events);
  root.addEventListener('submit',event=>{
    if (!event.target.hasAttribute('data-rocket-setup')) return;
    event.preventDefault();
    const fields=new FormData(event.target), opponent=fields.get('opponent');
    const wallPass=opponent==='wall-pass';
    const practice=wallPass||opponent==='practice';
    settings={opponent:practice?'practice':opponent,seconds:practice?0:Number(fields.get('seconds')),
      limit:practice?0:Number(fields.get('limit')),...(wallPass?{drill:'wall-pass'}:{})};
    saved.color=fields.get('color');saved.decal=fields.get('decal');saved.boost=fields.get('boost');
    store.save();start();
  },events);
  if(online){
    state=create({opponent:'human'});screen='connecting';canvas.focus({preventScroll:true});
  }
  scenery();drawOverlay();hud();paint();
  frame=requestAnimationFrame(loop);
  return ()=>{controller.abort();cancelAnimationFrame(frame);};
}

registerGame({id:'rocket-arena',name:'Rocket Arena',icon:'⚽',desc:'Car football · training and bot matches',order:3.5,
  localOnly:true,fmt:value=>value+' goals',fn:rocketArena});
