const arcadeLive = (()=>{
const E=window.ArcadeLiveEngine;if(!E)return;
const rpc=(action,args={})=>arcadeOnline.rankRpc('arcade_live',{action,...args});
function mount(el,offline=null,lobbyCode=null,options={}){let active=true,room=null,state=null,seat=0,mode=null,inFlight=false,raf=0,timer=0,last=0,notice='',remote={},remoteAt=0,localKeys=new Set(),aim={x:360,y:220},queue=[],batch=null,seq=0,session=Math.random().toString(36).slice(2),canvas=null,ctx=null,scoreEl=null,msg=null,net=null,botClock=0,shotStart=null,drag=null,buildView={},recordedWin=false;
 const touchKeys=new Map();
 let padKeys=new Set();
 const id=()=>session+':'+(++seq);
 const newInput=()=>({keys:[...new Set([...localKeys,...touchKeys.values(),...padKeys])].join(','),x:aim.x,y:aim.y,seq:batch?.seq||null,acts:batch?.acts||[]});
 function collect(){if(!batch&&queue.length)batch={seq:id(),acts:queue.splice(0,12)};return newInput();}
 function acknowledge(){if(batch&&state?.last?.[seat]===batch.seq)batch=null;}
 function add(a){if(queue.length<24)queue.push(a);}
 function say(t){notice=t;if(msg)msg.textContent=t;}
 function lobby(){el.innerHTML=`<section class="mp-wrap"><div class="v5-sectionhero"><h2>Live Arena</h2><p>Join a multiplayer lobby or practise offline against the CPU.</p></div><div class="mp-panel"><div class="mp-actions"><button class="btn big" data-live="browser">Room browser</button><button class="btn" data-live="webgl">Build Battle 3D · WebGL</button></div><label>Classic live game<select id="live-mode">${Object.entries(E.names).map(([g,n])=>`<option value="${g}">${n}</option>`).join('')}</select></label><div class="mp-actions"><button class="btn" data-live="practice">Practice offline</button></div></div><p id="live-msg" role="status"></p></section>`;msg=el.querySelector('#live-msg');say(notice);canvas=null;}
 function match(){el.innerHTML=`<section class="mp-wrap"><div class="v5-sectionhero"><small>${offline?'OFFLINE PRACTICE':'PRIVATE LIVE ROOM'}</small><h2>${state.drill?(state.drill.mode==='free'?'Free-throw practice':'Three-point contest'):E.names[mode]}</h2><p>${state.drill?'Hold Space or A / Cross. Release in the green zone.':E.hints[mode]}</p></div><div class="mp-panel" style="margin:8px 0"><div id="live-score" style="font-size:19px;font-weight:700;text-align:center"></div><p id="live-net" class="hint" style="text-align:center"></p>${room && options.visibility==='friends'?`<p>Invite code: <b class="mp-code">${room.code}</b> <button class="btn" data-live="copy">Copy</button></p>`:''}<canvas id="live-canvas" tabindex="0" width="720" height="440" aria-label="${E.names[mode]} game" style="display:block;width:100%;height:auto;max-width:720px;touch-action:none;border-radius:12px;background:#101a29"></canvas>${mode==='hoops'?`<div class="street-touch" aria-label="Basketball touch controls">
 <button class="btn" data-street-key="a" aria-label="Move left">←</button><button class="btn" data-street-key="w" aria-label="Move up">↑</button>
 <button class="btn" data-street-key="s" aria-label="Move down">↓</button><button class="btn" data-street-key="d" aria-label="Move right">→</button>
 <button class="btn" data-street-key=" " aria-label="Hold to shoot">Shoot</button><button class="btn" data-street-key="e">Steal</button>
 <button class="btn" data-street-key="j">Block</button><button class="btn" data-street-key="q">Crossover</button></div>`:''}<div class="mp-actions"><button class="btn" data-live="leave">${offline?'Back':'Close room'}</button>${options.room&&mode==='hoops'?'<button class="btn" data-live="lobby">Return to lobby</button>':''}${offline?'<button class="btn" data-live="restart">Restart</button>':''}</div><p id="live-msg" role="status"></p></div></section>`;canvas=el.querySelector('#live-canvas');ctx=canvas.getContext('2d');scoreEl=el.querySelector('#live-score');net=el.querySelector('#live-net');msg=el.querySelector('#live-msg');canvas.focus();say(notice);}
 function start(g,off){recordedWin=false;mode=g;drag=null;buildView={};if(g==='build')aim={x:seat===0?0:360,y:220};offline=off?g:null;state=E.init(g);if(off&&options.drill)E.startDrill(state,options.drill);localKeys.clear();touchKeys.clear();padKeys.clear();queue=[];batch=null;remote={};remoteAt=0;last=0;botClock=0;shotStart=null;match();}
 function install(r){room=r;seat=r.seat;mode=r.game;if(r.snapshot?.g===mode&&(!state||seat===1||!canvas))state=r.snapshot;if(!state||state.g!==mode)state=E.init(mode);if(seat===0){remote=r.input||{};remoteAt=Date.now()-(Number(r.guestAge)||0)*1000;}if(r.closed)say('Room closed. Return to the lobby.');}
 async function connect(action,args){
  if(inFlight)return;
  inFlight=true;
  say('Connecting…');
  try{
   const result=await rpc(action,args);
   if(!active)return;
   start(result.game,false);
   state=null;
   install(result);
   if(mode==='build'){
    const yaw=state.p?.[seat]?.a;
    aim={x:Number.isFinite(yaw)?yaw*360/Math.PI:(seat===0?0:360),y:220};
   }
   match();
   say('');
  }catch(e){if(active)say(e.message||String(e));}
  finally{inFlight=false;}
 }
 async function sync(){if(!active||!room||room.closed||inFlight||(mode==='hoops'&&state?.version!==4||mode==='build'&&state?.version!==5)&&seat===0)return;inFlight=true;try{let r=await rpc('sync',{room_code:room.code,payload:seat===0?state:collect()});if(active&&room?.code===r.code){install(r);acknowledge();say('');}}catch(e){if(active)say('Connection: '+(e.message||e));}finally{inFlight=false;}}
 function cpu(dt){if(mode==='build'&&state.version===5&&E.buildBot){botClock+=dt;let u=E.buildBot(state,botClock);if(u.acts.length)u.seq=id();return u;}if(mode==='hoops'&&state.version===4){botClock+=dt;let u=E.hBot(state,botClock);if(u.acts.length)u.seq=id();return u;}let p=state.p[1],q=state.p[0];botClock+=dt;let u={keys:'',x:q.x,y:q.y,seq:null,acts:[]}, act=a=>{u.seq=id();u.acts.push(a);};if(mode==='checkers'){if(state.turn===1&&botClock>.45){botClock=0;let ms=E.checkMoves(state.b,-1,state.forced),m=ms.find(m=>m[0]===state.sel)||ms[0];if(m){let i=state.sel===m[0]?m[1]:m[0];act({type:'click',x:140+(i%8)*55+27,y:(i>>3)*55+27});}}}else if(mode==='build'){let dx=q.x-p.x,dy=q.y-p.y,d=Math.hypot(dx,dy);u.keys=[d>190?(dx>0?'d':'a'):d<110?(dx>0?'a':'d'):'',d>190?(dy>0?'s':'w'):d<110?(dy>0?'w':'s'):'',' '].filter(Boolean).join(',');}else if(mode==='pong')u.keys=state.ball.y>p.y+10?'s':state.ball.y<p.y-10?'w':'';else if(mode==='hoops'){u.keys=[p.x>365?'a':p.x<355?'d':'',p.y>170?'w':'',state.owner===1&&botClock%1.7<.7?' ':''].filter(Boolean).join(',');if(state.owner===0&&botClock>1){botClock=0;act({type:'key',key:'e'});}}else if(mode==='drift'||mode==='mtb'){u.keys='w,'+(p.x>375?'a':p.x<345?'d':'')+',shift';if(botClock>1.4){botClock=0;act({type:'key',key:' '});}}else if(mode==='golf'){if(state.turn===1&&botClock>1){botClock=0;let [x,y]=state.holes[state.hole];act({type:'click',x,y});}}else if(mode==='tetris'&&botClock>.35){botClock=0;act({type:'key',key:' '});}return u;}
 function turnBuild(amount){aim.x=((aim.x+amount)%720+720)%720;}
 function frame(t){
  if(!active)return;
  raf=requestAnimationFrame(frame);
  const dt=last?Math.min(.035,Math.max(0,(t-last)/1000)):0;
  last=t;
  if(!canvas||!state)return;
  if(mode==='build'&&state.version!==5){
   net.textContent='Incompatible Build Battle room. Create a fresh room.';
   return;
  }
  if(mode==='build'){
   turnBuild((+localKeys.has('arrowright')-+localKeys.has('arrowleft'))*dt*210);
   E.tiltBuild(buildView,(+localKeys.has('arrowdown')-+localKeys.has('arrowup'))*dt*.85);
   buildView.dt=dt;
   buildView.guest=!offline&&seat===1;
  }
  if(mode==='hoops'&&state.version!==4){
   net.textContent='Incompatible Hoops room. Both players need V3.1; create a fresh room.';
   return;
  }
  const ready=offline||room?.joined&&!room.closed&&Date.now()-remoteAt<5000;
  if(mode==='hoops')readGamepad();
  if(offline||seat===0&&ready){E.step(state,[collect(),offline&&!options.drill?cpu(dt):remote],dt);acknowledge();}
  if(offline==='checkers' && state.done && state.winner===0 && !recordedWin){
   recordedWin=true;
   submit('checkers',best('checkers')+1);
  }
  const held=mode==='hoops'&&shotStart!==null?Math.min(1.5,(performance.now()-shotStart)/1000):0;
  E.draw(ctx,state,seat,held,mode==='build'?aim.x*Math.PI/360:undefined,buildView);
  if(mode==='hoops'&&(state.owner!==seat||state.ball||state.done||state.delay>0))shotStart=null;
  const [a,b]=E.score(state);
  scoreEl.textContent=state.drill?`${state.drill.makes} made · ${state.drill.attempts}/${state.drill.limit} shots`:`${room?.players?.[0] || 'P1'} ${a}  •  ${b} ${room?.players?.[1] || 'P2'}  |  ${state.done?'Finished':Math.floor(state.time)+'s'}`;
  net.textContent=offline?(options.drill?'Offline practice':mode==='hoops'?'Offline · Bot opponent':'Offline · You are P1'):room?.closed?'Room closed':!room?.joined?'Waiting for your friend…':seat===0&&!ready?'Waiting for opponent connection…':seat===1&&Number(room.hostAge)>5?'Host disconnected — waiting…':`You are ${room?.players?.[seat] || 'P'+(seat+1)} · Private match`;
 }
 function hoopPress(k) {
   if(k===' ') {
     if(shotStart===null&&state?.owner===seat&&!state.ball&&!state.done&&state.delay<=0)shotStart=performance.now();
   } else if(['e','q','j','f'].includes(k))add({type:'key',key:k});
 }
 function hoopRelease(k) {
   if(k!==' '||shotStart===null||localKeys.has(' ')||padKeys.has(' ')||[...touchKeys.values()].includes(' '))return;
   const held=(performance.now()-shotStart)/1000;
   shotStart=null;
   add({type:'hoops-shot',held:Math.min(1.5,held)});
 }
 function readGamepad() {
   const pad=Array.from(navigator.getGamepads?.()||[]).find(p=>p?.mapping==='standard');
   const x=arcadeControllerNav.axis(pad,0),y=arcadeControllerNav.axis(pad,1);
   const next=new Set();
   if(x<0||pad?.buttons[14]?.pressed)next.add('a');
   if(x>0||pad?.buttons[15]?.pressed)next.add('d');
   if(y<0||pad?.buttons[12]?.pressed)next.add('w');
   if(y>0||pad?.buttons[13]?.pressed)next.add('s');
   for(const [index,k] of [[0,' '],[1,'e'],[2,'q'],[3,'j'],[5,'f'],[7,'shift']]) {
     if(pad?.buttons[index]?.pressed)next.add(k);
   }
   const before=padKeys;
   padKeys=next;
   for(const k of next)if(!before.has(k))hoopPress(k);
   if(before.has(' ')&&!next.has(' '))hoopRelease(' ');
 }
 function key(e,down){
  if(!canvas||/INPUT|SELECT|TEXTAREA|BUTTON/.test(e.target.tagName)||e.ctrlKey||e.metaKey||e.altKey)return;
  const k=e.key.toLowerCase();
  if(!['w','a','s','d','arrowup','arrowdown','arrowleft','arrowright',' ','shift','e','q','j','f','r','t','g','1','2','3','4','5'].includes(k))return;
  e.preventDefault();
  if(down){
   localKeys.add(k);
   if(mode==='hoops'){
    if(!e.repeat)hoopPress(k);
   }else if(mode==='build'){
    if(!e.repeat&&[' ','e','q','f','r','t','g','1','2','3'].includes(k))add({type:'key',key:k});
   }else if(!e.repeat||mode==='tetris')add({type:'key',key:k});
   return;
  }
  localKeys.delete(k);
  if(mode==='hoops')hoopRelease(k);
 }
 const kd=e=>key(e,true),ku=e=>key(e,false),blur=()=>{localKeys.clear();touchKeys.clear();padKeys.clear();shotStart=null;drag=null;};
 function pointer(e){
  const control=e.target.closest('[data-street-key]');
  if(mode==='hoops' && control && e.type==='pointerdown') {
   e.preventDefault();control.setPointerCapture(e.pointerId);touchKeys.set(e.pointerId,control.dataset.streetKey);
   hoopPress(control.dataset.streetKey);return;
  }
  if(touchKeys.has(e.pointerId) && ['pointerup','pointercancel','lostpointercapture'].includes(e.type)){
   const k=touchKeys.get(e.pointerId);touchKeys.delete(e.pointerId);
   if(e.type==='pointerup')hoopRelease(k);
   else if(k===' ')shotStart=null;
   return;
  }
  if(!canvas||e.target!==canvas)return;
  if(mode==='build'){
   if(e.type==='pointerdown'&&e.button===0&&!drag){
    e.preventDefault();
    canvas.focus();
    drag={id:e.pointerId,x:e.clientX,y:e.clientY};
    canvas.setPointerCapture?.(e.pointerId);
   }else if(drag?.id===e.pointerId){
    if(e.type==='pointermove'){
     const scale=720/(canvas.clientWidth||720);
     turnBuild((e.clientX-drag.x)*scale*.82);
     E.tiltBuild(buildView,(e.clientY-drag.y)*scale*.003);
     drag.x=e.clientX;
     drag.y=e.clientY;
    }else drag=null;
   }
   return;
  }
  if(e.type==='lostpointercapture')return;
  const r=canvas.getBoundingClientRect();
  aim={x:(e.clientX-r.left)/r.width*720,y:(e.clientY-r.top)/r.height*440};
  if(e.type==='pointerdown'){e.preventDefault();canvas.focus();canvas.setPointerCapture?.(e.pointerId);localKeys.add('mouse');add({type:'click',...aim});}
  else if(e.type==='pointerup'||e.type==='pointercancel')localKeys.delete('mouse');
 }
 async function click(e){let b=e.target.closest('[data-live]');if(!b)return;let a=b.dataset.live;if(a==='webgl'){
  if(cleanup)cleanup();
  document.body.dataset.view='buildbattle';titleEl.textContent='🧱 Build Battle 3D';
  cleanup=mountWebGL(app,'online');return;
 }if(a==='lobby'&&options.room){show('multiplayer',options.room);return;}if(a==='browser'){show('multiplayer');return;}if(a==='practice'){seat=0;room=null;start(el.querySelector('#live-mode').value,true);}if(a==='restart'){seat=0;start(mode,true);}if(a==='copy'){try{await navigator.clipboard.writeText(room.code);say('Room code copied.');}catch(_){say('Select and copy the room code.');}}if(a==='leave'){if(offline&&options.home){options.home();return;}if(room&&!room.closed){if(inFlight){say('Try again once sync finishes.');return;}if(!confirm('Close this room for both players?'))return;inFlight=true;try{await rpc('leave',{room_code:room.code});}catch(err){say(err.message);return;}finally{inFlight=false;}}if(lobbyCode){show('multiplayer');return;}room=null;offline=null;state=null;canvas=null;localKeys.clear();shotStart=null;say('');lobby();}}
 const pointerEvents=['pointerdown','pointermove','pointerup','pointercancel','lostpointercapture'];
 document.addEventListener('keydown',kd);document.addEventListener('keyup',ku);window.addEventListener('blur',blur);el.addEventListener('click',click);for(const event of pointerEvents)el.addEventListener(event,pointer);if(offline)start(offline,true);else{lobby();if(lobbyCode)connect('get',{room_code:lobbyCode});}raf=requestAnimationFrame(frame);let lastSync=0;timer=setInterval(()=>{const now=Date.now();if(now-lastSync>=(mode==='hoops'||mode==='build'?245:490)){lastSync=now;sync();}},250);return()=>{active=false;clearInterval(timer);cancelAnimationFrame(raf);document.removeEventListener('keydown',kd);document.removeEventListener('keyup',ku);window.removeEventListener('blur',blur);el.removeEventListener('click',click);for(const event of pointerEvents)el.removeEventListener(event,pointer);};}

function mountWebGL(el, initialMode, roomCode){
 let active=true, stop=null;
 el.innerHTML='<p class="hint" role="status">Loading Alpine Arena…</p>';
 import('./build-webgl/practice.js?v=10').then(({mountPractice})=>{
  if(active)stop=mountPractice(el,E,initialMode,roomCode);
 }).catch(error=>{
  if(!active)return;
  console.error('Build Battle WebGL could not start',error);
  el.innerHTML='<p class="hint" role="status">The WebGL arena could not load. Serve the Pocket Arcade folder over HTTP and try again.</p>';
 });
 return ()=>{active=false;stop?.();};
}
const nav=document.querySelector('.v5-nav');
if(nav && !nav.querySelector('[data-nav="live"]')){
 const button=document.createElement('button');
 button.type='button';
 button.dataset.nav='live';
 button.textContent='Live Arena';
 button.onclick=()=>show('live');
 nav.insertBefore(button,nav.querySelector('[data-nav="settings"]'));
}
if(typeof registerGame==='function'){registerGame({id:'checkers',name:'Checkers',icon:'🔴',desc:'Classic draughts vs CPU',order:94,fmt:v=>v+' wins',fn:el=>mount(el,'checkers')});registerGame({id:'buildbattle',name:'Build Battle 3D',icon:'🧱',desc:'Build freely or paint-tag a CPU rival',order:95,fmt:v=>v+' wins',fn:mountWebGL});if(document.body.dataset.view==='menu'&&typeof show==='function')show('menu');}
return {mount, mountMatch(el, room) {
 if(room.engine==='webgl') return mountWebGL(el,'online',room.code);
 if(['rocket-arena','obstacle-royale'].includes(room.game)) {
  let active=true, stop;
  const game=GAMES.find(entry=>entry.id===room.game);
  el.innerHTML='<p role="status">Loading match…</p>';
  Promise.resolve(game.load ? game.load() : game).then(implementation=>{
   if(active)stop=implementation.fn(el,room.game==='rocket-arena'?{rocketRoom:room}:{obstacleRoom:room});
  }).catch(()=>{
   if(active)el.innerHTML='<p role="status">The game could not load. Return to the room and try again.</p>';
  });
  return ()=>{active=false;stop?.();};
 }
 return mount(el,null,room.code,{visibility:room.visibility,room});
}};
})();
