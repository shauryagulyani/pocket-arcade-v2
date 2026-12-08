function obstacleRoyale(root,options) {
  const online=options?.obstacleRoom, seat=online?.seat ?? 0;
  let match=online?obstacleRoyaleCore.duel():null, connection=null, sendTime=0, pending=false, peerAt=0;
  let jumpId='0', wasJump=false, sentInputs=0;
  const inputSession=online?crypto.randomUUID():'';
  const rules=obstacleRoyaleCore;
  const bindings=arcadeGameBindings.resolve('obstacle-royale');
  const movement=new Set(Object.entries(bindings).filter(([id])=>id!=='pause').flatMap(([,binding])=>binding.codes));
  const saves=store.d.saves.obstacleRoyale ||= {best:{},colour:'#75e8d9',wins:0};
  const colours={'#75e8d9':'Mint','#ffc978':'Apricot','#baabff':'Lavender','#f8a5cd':'Berry'};
  const abort=new AbortController(), events={signal:abort.signal};
  const keys=new Set(), held=new Map();
  let series, course=rules.courses[0], entrants=[], clock=0, phase='menu', frame=0, last=0, lag=0, camera=0;
  let padBefore=[], jumpQueued=false, dirty=true, verdict='';
  root.innerHTML=`<section class="royale-game">
    <div class="royale-head"><div><h2>Obstacle Royale</h2><p data-royale-course></p></div><div><strong data-royale-clock>0:00.0</strong><span data-royale-progress></span></div></div>
    <div class="royale-board"><canvas width="900" height="520" tabindex="0" aria-label="Obstacle race"></canvas><div class="royale-overlay"></div></div>
    <div class="royale-toolbar"><button class="btn" data-royale="pause">Pause</button><button class="btn" data-royale="menu">Race setup</button></div>
    <div class="royale-touch" hidden>
      <button class="btn" data-royale-hold="left" aria-label="Move left">←</button><button class="btn" data-royale-hold="right" aria-label="Move right">→</button>
      <button class="btn" data-royale-hold="run">Run</button><button class="btn" data-royale-hold="jump">Jump</button>
    </div>
    <p aria-live="polite" data-royale-status></p>
    <details><summary>Controls</summary><p>Default keyboard controls are W/A/S/D or the arrows, Space to jump, and Esc to pause.
      On a standard controller, use the left stick or right trigger to run, the left stick to steer, A or Cross to jump, and Start to pause. Remap controls in Settings.</p></details>
  </section>`;
  const $=selector=>root.querySelector(selector);
  const canvas=$('canvas'), ctx=canvas.getContext('2d'), overlay=$('.royale-overlay');
  const time=value=>Math.floor(value/60)+':'+(value%60).toFixed(1).padStart(4,'0');
  const say=message=>{const status=$('[data-royale-status]');if(status.textContent!==message)status.textContent=message;};
  const human=()=>online?entrants[seat]:entrants.find(person=>!person.bot);

  function project(x,s,h=0) { return [450+x*55,390-(s-camera)*25-h*35]; }
  function path(points,fill) {
    ctx.beginPath();ctx.moveTo(...points[0]);
    for(const point of points.slice(1))ctx.lineTo(...point);
    ctx.closePath();ctx.fillStyle=fill;ctx.fill();
  }
  function shape(x1,x2,a,b,fill) { path([project(x1,a),project(x2,a),project(x2,b),project(x1,b)],fill); }
  function text(label,x,y,fill='#1a2944',size=15) {ctx.font='800 '+size+'px system-ui';ctx.textAlign='center';ctx.fillStyle=fill;ctx.fillText(label,x,y);}
  function paint() {
    const background=ctx.createLinearGradient(0,0,0,520);
    background.addColorStop(0,course.sky);background.addColorStop(.68,course.water);background.addColorStop(1,course.water);
    ctx.fillStyle=background;ctx.fillRect(0,0,900,520);
    for(let i=0;i<24;i++){
      const x=(i*119)%900,y=((i*51+camera*9)%480)+40;
      ctx.fillStyle=i%4===0?'#ffffff65':'#ffffff2b';ctx.fillRect(x,y,18+i%5*7,2);
    }
    const start=Math.max(-3,Math.floor(camera-6)), end=Math.min(course.length+3,Math.ceil(camera+17));
    for(let s=start;s<end;s+=.25) {
      const bridge=course.pontoons.find(([a,b])=>s+.12>a && s+.12<b);
      if(bridge){
        const x=rules.platformX(bridge,clock);
        shape(x-bridge[2],x+bridge[2],s,s+.26,((s*4)%2)?'#63d9c3':'#8ff7d2');
      } else if(rules.floor(course,0,s+.12,clock)){
        shape(-4.7,4.7,s,s+.26,Math.floor(s/2)%2?course.island:'#254951');
        shape(-4.7,-4.47,s,s+.26,course.trim);shape(4.47,4.7,s,s+.26,course.trim);
        if(Math.floor(s*4)%12===0)shape(-.045,.045,s,s+.24,'#ffffff70');
      }
    }
    for(const s of [...course.checkpoints,course.length]){
      if(s<start || s>end)continue;
      const done=human()?.checkpoint>=s;
      shape(-4.7,4.7,s-.2,s+.2,done?'#adff91':course.trim);
      const [x,y]=project(-4,s);
      text(s===course.length?'FINISH':'CHECKPOINT',x+53,y-7,'#fff',13);
    }
    for(const sweep of course.sweeps){
      const [s,r]=sweep;
      if(s<start-4 || s>end+4)continue;
      const angle=rules.sweepAngle(sweep,clock),x=Math.cos(angle)*r,d=Math.sin(angle)*r;
      ctx.beginPath();ctx.moveTo(...project(-x,s-d,.43));ctx.lineTo(...project(x,s+d,.43));
      ctx.lineWidth=13;ctx.strokeStyle='#351f43';ctx.lineCap='round';ctx.stroke();
      ctx.lineWidth=8;ctx.strokeStyle='#ff8c86';ctx.stroke();
      const [cx,cy]=project(0,s,.45);ctx.fillStyle='#fff4a0';ctx.beginPath();ctx.arc(cx,cy,6,0,Math.PI*2);ctx.fill();
    }
    for(const person of [...entrants].sort((a,b)=>b.s-a.s)){
      if(person.s<start-1 || person.s>end+2 || person.penalty>.38)continue;
      const [x,y]=project(person.x,person.s,person.h);
      const [,shadow]=project(person.x,person.s);
      ctx.beginPath();ctx.ellipse(x,shadow+2,15,6,0,0,Math.PI*2);ctx.fillStyle='#0f1f3663';ctx.fill();
      ctx.beginPath();ctx.roundRect(x-12,y-30,24,30,10);ctx.fillStyle=person.colour;ctx.fill();
      ctx.fillStyle='#23364b';ctx.fillRect(x-6,y-20,12,4);
      ctx.fillStyle='#ffffffc0';ctx.fillRect(x-8,y-26,9,2);
      text(person===human()?'YOU':person.bot?person.name+' · BOT':'FRIEND',x,y-38,person===human()?'#e6ff98':'#fff',person===human()?16:12);
    }
  }

  function setup() {
    phase='menu';series=null;entrants=[];clock=0;camera=0;dirty=true;
    overlay.hidden=false;
    overlay.innerHTML=`<form class="royale-card"><h3>Choose an event</h3>
      <label>Mode <select name="mode"><option value="practice">Solo practice</option><option value="cup">Three-round cup vs bots</option></select></label>
      <label>Course <select name="course">${rules.courses.map((item,index)=>`<option value="${index}" ${item===course?'selected':''}>${item.name}</option>`).join('')}</select></label>
      <label>Runner colour <select name="colour">${Object.entries(colours).map(([value,label])=>`<option value="${value}" ${saves.colour===value?'selected':''}>${label}</option>`).join('')}</select></label>
      <button class="btn big">Start race</button> <button class="btn" type="button" data-royale="online">Private online race</button></form>`;
    hud();
  }

  function hud() {
    $('[data-royale-course]').textContent=course.name+(online?' · Round '+(match.round+1)+'/3 · '+match.wins.join('–'):series?' · Round '+(series.round+1)+'/3':'');
    $('[data-royale-clock]').textContent=time(Math.max(0,clock));
    const runner=human();
    $('[data-royale-progress]').textContent=runner && phase!=='menu' ? `${Math.max(0,Math.floor(runner.s))} / ${course.length} m` : '';
    $('[data-royale=pause]').disabled=!!online || phase!=='race';
    $('[data-royale=menu]').disabled=phase==='menu';
    $('.royale-touch').hidden=phase!=='race' || !human() || human().finish!==null;
  }

  function launch(qualifiers) {
    phase='race';clock=0;lag=0;camera=0;keys.clear();held.clear();jumpQueued=false;
    entrants=rules.runners(qualifiers);
    overlay.hidden=true; say(human()?'Race to the finish. Jump the gaps.':'Spectating. The remaining runners are bots.');
    dirty=true;hud();canvas.focus({preventScroll:true});
  }

  function results() {
    phase='result';keys.clear();held.clear();
    const ranked=rules.rank(entrants), you=human();
    if(you?.finish!==undefined && you.finish!==null){
      const key=course.id;
      if(!saves.best[key] || you.finish<saves.best[key]){saves.best[key]=you.finish;store.save();}
    }
    const advance=series ? rules.qualifiers(entrants,[4,2,1][series.round]) : [];
    const hasNext=series && series.round<2 && advance.length>1;
    verdict=hasNext?(advance.some(r=>!r.bot)?'Qualified':'Eliminated'):series?
      (advance.length ? (advance[0].bot?advance[0].name+' (bot) wins':'You won the cup'):'No finisher'):(you.finish===null?'Time limit reached':'Course complete');
    if(series && !hasNext && advance.length && !advance[0].bot){saves.wins++;store.save();}
    if(series)series.advance=advance.map(({id,name,colour,pace,skill,bot})=>({id,name,colour,pace,skill,bot}));
    overlay.hidden=false;dirty=true;hud();
    overlay.innerHTML=`<section class="royale-card"><h3>${verdict}</h3>
      <ol>${ranked.map(r=>`<li><strong>${r.name}${r.bot?' (bot)':''}</strong> <span>${r.finish===null?'DNF':time(r.finish)} · ${r.falls} falls</span></li>`).join('')}</ol>
      ${hasNext?'<button class="btn big" data-royale="next">Next round</button>':''}
      <button class="btn" data-royale="menu">Race setup</button></section>`;
    overlay.querySelector('button').focus({preventScroll:true});
  }

  function action(name) {
    if(name==='online'){show('multiplayer',{suggested:'live:obstacle-royale'});return;}
    if(online) {
      if(name==='menu')show('multiplayer',online);
      return;
    }
    if(name==='menu'){setup();say('');}
    if(name==='next' && phase==='result' && series?.advance.length>1){
      series.round++;course=rules.courses[(series.first+series.round)%3];launch(series.advance);
    }
    if(name==='pause' && phase==='race'){
      phase='pause';keys.clear();held.clear();jumpQueued=false;
      overlay.hidden=false;overlay.innerHTML='<section class="royale-card"><h3>Paused</h3><button class="btn big" data-royale="resume">Resume</button></section>';
      hud();overlay.querySelector('button').focus({preventScroll:true});
    }
    if(name==='resume' && phase==='pause'){
      phase='race';overlay.hidden=true;hud();canvas.focus({preventScroll:true});
    }
  }

  function padInput(){
    const pad=Array.from(navigator.getGamepads?.()||[]).find(item=>item?.mapping==='standard');
    const button=i=>pad?.buttons[i]?.value || 0;
    if(button(bindings.pause.button)>.55 && !padBefore[bindings.pause.button])action(phase==='pause'?'resume':'pause');
    if(button(0)>.55 && !padBefore[0] && phase==='menu') overlay.querySelector('form')?.requestSubmit();
    else if(button(0)>.55 && !padBefore[0] && phase==='result') overlay.querySelector('button')?.click();
    padBefore=Array.from(pad?.buttons||[],b=>b.value>.55);
    const pressed=name=>bindings[name].codes.some(code=>keys.has(code));
    const use=(name,touch=name)=>pressed(name) || [...held.values()].includes(touch);
    const left=use('left'),right=use('right');
    const drive=use('drive','run')?1:Math.max(0,-arcadeControllerNav.axis(pad,1),button(bindings.drive.button));
    const brake=pressed('brake') || button(bindings.brake.button)>.55;
    return {drive:brake?0:drive,side:left||right?Number(right)-Number(left):arcadeControllerNav.axis(pad,0),
      jump:jumpQueued || use('jump') || button(bindings.jump.button)>.55};
  }
  async function exchange(input,now) {
    if(pending || connection?.closed || now-sendTime<280)return;
    pending=true;sendTime=now;
    const packet={game:'obstacle-royale',version:1,state:match,done:match.done};
    try {
      const response=await arcadeOnline.rankRpc('arcade_live',{
        action:connection?'sync':'get',room_code:online.code,
        ...(connection?{payload:seat===0?packet:{drive:input.drive,side:input.side,jump_id:jumpId}}:{})
      },events.signal);
      if(abort.signal.aborted)return;
      if(!connection || seat===1){
        const incoming=rules.readDuel(response.snapshot);
        if(incoming)match=incoming;
      }
      connection=response;
      peerAt=performance.now()-(Number(seat===0?response.guestAge:response.hostAge)||0)*1000;
    } catch(error) {
      if(!abort.signal.aborted && !/sync too fast/i.test(error.message))say(error.message);
    } finally {pending=false;}
  }
  let onlineView='';
  function onlineTick(input,now,delta) {
    if(input.jump && !wasJump)jumpId=inputSession+'-'+(++sentInputs);
    wasJump=input.jump;
    if(seat===1)jumpQueued=false;
    exchange(input,now);
    const ready=connection?.joined && !connection.closed && now-peerAt<4000;
    if(ready && seat===0 && !match.done){
      lag+=delta;
      const remote=rules.remoteInput(connection.input);
      if(lag>=fixed)jumpQueued=false;
      while(lag>=fixed){
        rules.duelStep(match,input,remote,fixed);
        lag-=fixed;
      }
    } else lag=0;
    entrants=match.runners;
    course=rules.courses[match.round];
    clock=match.clock;
    const locally=entrants[seat];
    camera+=(locally.s-camera)*Math.min(1,delta*18);
    phase=ready && !match.done && match.clock>=0 && !match.breakTime?'race':'waiting';
    const next=connection?.closed?'closed':match.done?'done':!ready?'waiting':
      match.breakTime>0?'round':match.clock<0?'start-'+Math.ceil(-match.clock):'race';
    if(next!==onlineView){
      onlineView=next;
      overlay.hidden=next==='race';
      if(next!=='race') {
        const count=next.startsWith('start-')?next.split('-')[1]:'';
        const winner=match.wins[seat]>match.wins[1-seat]?'You won the series':match.wins[seat]===match.wins[1-seat]?'Series tied':'Friend won the series';
        const label=count || ({waiting:'Waiting for your friend',closed:'Room closed',round:'Round complete',done:winner})[next];
        overlay.innerHTML=`<section class="royale-card"><h3>${label}</h3>
          ${next==='round'||next==='done'?`<p>${match.wins[seat]} wins for you · ${match.wins[1-seat]} for your friend</p>`:''}
          ${next==='closed'||next==='done'?'<button class="btn" data-royale="menu">Room lobby</button>':''}</section>`;
      }
      if(next==='race')canvas.focus({preventScroll:true});
      say(next==='race'?'Private race against your friend.':'');
    }
    hud();paint();
  }

  const fixed=1/90;
  function tick(now){
    frame=0;
    if(document.hidden)return;
    const delta=last?Math.min(.1,(now-last)/1000):0;last=now;
    const input=padInput();
    if(online){onlineTick(input,now,delta);frame=requestAnimationFrame(tick);return;}
    if(phase==='race'){
      lag+=delta;
      if(lag>=fixed)jumpQueued=false;
      while(lag>=fixed){
        clock+=fixed;
        for(const r of entrants)rules.step(course,r,r.bot?rules.botInput(course,r,clock):input,clock,fixed);
        lag-=fixed;
      }
      const focus=human() && human().finish===null ? human() : rules.rank(entrants.filter(r=>r.finish===null))[0] || human() || entrants[0];
      camera+=(focus.s-camera)*Math.min(1,delta*15);
      const needed=series?[4,2,1][series.round]:1;
      const qualified=rules.qualifiers(entrants,needed);
      const finishersReady=qualified.length===needed;
      const cutoff=qualified.at(-1)?.finish+7;
      if(clock>=65 || finishersReady && (!series || !human() || human().finish!==null || clock>=cutoff))results();
      hud();dirty=true;
    }
    if(dirty){paint();dirty=false;}
    frame=requestAnimationFrame(tick);
  }

  root.addEventListener('submit',event=>{
    if(!event.target.matches('.royale-card'))return;
    event.preventDefault();
    const data=new FormData(event.target);
    const index=Number(data.get('course'));
    course=rules.courses[index];saves.colour=data.get('colour');store.save();
    series=data.get('mode')==='cup'?{first:index,round:0}:null;
    launch([{id:0,name:'You',colour:saves.colour},...(series?rules.bots:[])]);
  },events);
  root.addEventListener('change',event=>{
    if(phase==='menu' && event.target.name==='course'){course=rules.courses[Number(event.target.value)];hud();dirty=true;}
  },events);
  root.addEventListener('click',event=>{const value=event.target.closest('[data-royale]')?.dataset.royale;if(value)action(value);},events);
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.altKey || event.metaKey || event.target.closest('select,input,textarea'))return;
    if(bindings.pause.codes.includes(event.code)){
      if(!event.repeat){event.preventDefault();action(phase==='pause'?'resume':'pause');}
      return;
    }
    if(phase!=='race' || event.target.closest('button,summary') || !movement.has(event.code))return;
    event.preventDefault();keys.add(event.code);
    if(bindings.jump.codes.includes(event.code) && !event.repeat)jumpQueued=true;
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  root.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-royale-hold]');
    if(!button || phase!=='race')return;
    event.preventDefault();button.setPointerCapture(event.pointerId);held.set(event.pointerId,button.dataset.royaleHold);
    if(button.dataset.royaleHold==='jump')jumpQueued=true;
  },events);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])root.addEventListener(type,event=>held.delete(event.pointerId),events);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){action('pause');cancelAnimationFrame(frame);frame=0;}
    else if(!frame){last=0;frame=requestAnimationFrame(tick);}
  },events);
  window.addEventListener('blur',()=>{keys.clear();held.clear();jumpQueued=false;},events);
  if(online){
    phase='waiting';entrants=match.runners;
    $('[data-royale=pause]').hidden=true;
    $('[data-royale=menu]').textContent='Room lobby';
    say('Connecting to your friend…');
  }else setup();
  frame=requestAnimationFrame(tick);
  return ()=>{abort.abort();cancelAnimationFrame(frame);};
}
registerGame({id:'obstacle-royale',name:'Obstacle Royale',icon:'🏝️',desc:'Obstacle courses · solo and bot cups',order:6.2,
  localOnly:true,fmt:value=>value.toFixed(1)+'s',fn:obstacleRoyale});
