function mtbDownhill(root) {
  const rules=mtbDownhillCore;
  const colours={pearl:0xf8ead7,teal:0x5ce9bf,coral:0xff835f,violet:0xc49efa};
  const decals={stripe:'Reflective stripe',diamond:'Trail diamond',plain:'Plain'};
  const save=store.d.saves.mtbDownhill ||= {records:{},bike:'trail',colour:'teal',decal:'stripe',ghost:true};
  save.records ||= {};
  if(!Object.hasOwn(rules.bikes,save.bike)) save.bike='trail';
  const abort=new AbortController(), events={signal:abort.signal};
  const keys=new Set(), held=new Map();
  const fixed=1/120;
  let renderer, graphics, resize, track=rules.trails[0], bike=rules.bikes[save.bike];
  let run=rules.create(), phase='loading', frame=0, last=0, elapsed=0, dirty=true, wide=false;
  let samples=[], sampleTime=0, best, buttons=[], previousLanded=0, previousGate=0, previousPenalty=0;
  let hopQueued=false, trickQueued=false;
  const stored=()=>save.records[track.id]?.[save.bike];
  root.innerHTML=`<section class="speed-trials mtb-downhill">
    <div class="speed-heading"><div><p>DOWNHILL TIME TRIAL</p><h2>MTB Downhill</h2></div><button class="btn" data-mtb="camera">Change camera</button></div>
    <div class="speed-hud">
      <div><small>Time</small><strong data-mtb-time>0:00.00</strong></div>
      <div><small>Speed</small><strong data-mtb-speed>0 km/h</strong></div>
      <div><small>Checkpoint</small><strong data-mtb-gate>0 / 4</strong></div>
      <div><small>Style</small><strong data-mtb-style>0</strong></div>
    </div>
    <div class="speed-viewport"><canvas tabindex="0" aria-label="MTB Downhill mountain bike trail"></canvas><div class="speed-overlay"></div></div>
    <div class="speed-actions">
      <button class="btn" data-mtb="pause" disabled>Pause</button><button class="btn" data-mtb="respawn" disabled>Respawn +2.5s</button>
      <button class="btn" data-mtb="garage" disabled>Trail selection</button>
    </div>
    <div class="speed-touch mtb-touch" aria-label="Touch riding controls">
      <button class="btn" data-mtb-hold="left" aria-label="Steer left">←</button><button class="btn" data-mtb-hold="right" aria-label="Steer right">→</button>
      <button class="btn" data-mtb-hold="brake">Brake</button><button class="btn" data-mtb-hold="drive">Pedal</button>
      <button class="btn" data-mtb-hold="hop">Hop</button><button class="btn" data-mtb-hold="trick">Trick</button>
    </div>
    <p class="v5-status" role="status" data-mtb-status></p>
    <details><summary>Riding controls</summary>
      <p>W or ↑ pedals. S or ↓ brakes. A/D or ←/→ steers. Space hops and X flips as you rise. R respawns and Esc pauses.
      On a standard gamepad, steer with the left stick, pedal with the right trigger, brake with the left trigger,
      hop with A or Cross, and flip with X or Square. Start pauses and Y or Triangle respawns. Brake on sharp bends and hop over rocks.</p>
    </details>
  </section>`;
  const $=selector=>root.querySelector(selector);
  const canvas=$('canvas'), viewport=$('.speed-viewport'), overlay=$('.speed-overlay');
  const status=$('[data-mtb-status]');
  const hud=['time','speed','gate','style'].map(id=>$('[data-mtb-'+id+']'));
  const say=text=>{ status.textContent=text; };

  function refreshHUD() {
    hud[0].textContent=rules.timeText(run.time);
    hud[1].textContent=Math.round(run.speed*3.6)+' km/h';
    hud[2].textContent=run.checkpoint+' / '+rules.segments;
    hud[3].textContent=run.tricks;
  }

  function draw() {
    const active=phase==='ride';
    overlay.hidden=active;
    $('[data-mtb=pause]').disabled=!active;
    $('[data-mtb=respawn]').disabled=!active;
    $('[data-mtb=garage]').disabled=!['ride','pause','finish'].includes(phase);
    $('.mtb-touch').classList.toggle('race-active',active);
    if(phase==='loading') overlay.innerHTML='<p>Loading trail…</p>';
    if(phase==='error') overlay.innerHTML='<p>MTB Downhill needs WebGL to render the trail.</p>';
    if(phase==='garage') {
      overlay.innerHTML=`<section class="speed-card"><h3>Choose a trail</h3>
        <label>Trail <select data-mtb-trail>${rules.trails.map((item,index)=>`<option value="${index}" ${item===track?'selected':''}>${item.name}</option>`).join('')}</select></label>
        <p>${track.area} · ${track.rating} · ${track.length} m</p>
        <label>Bike <select data-mtb-bike>${Object.entries(rules.bikes).map(([id,item])=>`<option value="${id}" ${item===bike?'selected':''}>${item.name}</option>`).join('')}</select></label>
        <label>Frame colour <select data-mtb-colour>${Object.keys(colours).map(id=>`<option value="${id}" ${id===save.colour?'selected':''}>${id[0].toUpperCase()+id.slice(1)}</option>`).join('')}</select></label>
        <label>Decal <select data-mtb-decal>${Object.entries(decals).map(([id,name])=>`<option value="${id}" ${id===save.decal?'selected':''}>${name}</option>`).join('')}</select></label>
        <p>Personal best ${stored()?.time ? rules.timeText(stored().time) : '—'} · Gold ${rules.timeText(track.gold)}</p>
        <label class="speed-ghost"><input type="checkbox" data-mtb-ghost ${save.ghost?'checked':''}> Show personal best ghost</label>
        <button class="btn big" data-mtb="start">Start downhill</button></section>`;
    }
    if(phase==='pause') overlay.innerHTML='<section class="speed-card"><h3>Paused</h3><button class="btn big" data-mtb="resume">Resume</button> <button class="btn" data-mtb="start">Restart trail</button></section>';
    if(phase==='finish') {
      const medal=run.time<=track.gold?'Gold':run.time<=track.gold*1.3?'Silver':run.time<=track.gold*1.7?'Bronze':'';
      overlay.innerHTML=`<section class="speed-card"><h3>${medal ? medal+' medal' : 'Trail complete'}</h3>
        <p class="speed-finish-time">${rules.timeText(run.time)}</p><p>${run.landed} landed · ${run.tricks} style points</p>
        <p>${run.penalty ? run.penalty+' respawns' : 'No respawns'} · ${run.collisions} hits</p>
        <button class="btn big" data-mtb="start">Ride again</button> <button class="btn" data-mtb="garage">Choose trail</button></section>`;
    }
    dirty=true;
  }

  function renderSize() {
    if(!renderer || !graphics) return;
    const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);
    arcadePerformance.sizeRenderer(renderer,w,h);
    graphics.resize(w,h);dirty=true;
  }
  function rebuild(THREE) {
    graphics?.dispose();
    graphics=mtbDownhillRender.build(THREE,renderer,track,colours[save.colour] || colours.teal,save.decal || 'stripe');
    run=rules.create();
    renderSize();refreshHUD();
  }
  function clear() { keys.clear();held.clear();hopQueued=trickQueued=false; }

  function act(action) {
    if(action==='camera') { wide=!wide;dirty=true;if(phase==='ride') canvas.focus({preventScroll:true});return; }
    if(!graphics) return;
    if(action==='start') {
      run=rules.create();best=stored();samples=[[0,0,0,0]];
      sampleTime=previousLanded=previousGate=previousPenalty=0;
      elapsed=0;phase='ride';clear();say('');draw();canvas.focus({preventScroll:true});
    }
    if(action==='pause' && phase==='ride') {
      phase='pause';clear();draw();overlay.querySelector('[data-mtb=resume]').focus({preventScroll:true});
    }
    if(action==='resume' && phase==='pause') { phase='ride';draw();canvas.focus({preventScroll:true}); }
    if(action==='garage') { phase='garage';run=rules.create();clear();say('');refreshHUD();draw(); }
    if(action==='respawn' && phase==='ride') { rules.resetAtGate(run,track);dirty=true; }
  }
  function finish() {
    phase='finish';clear();
    if(!best?.time || run.time<best.time) {
      const round=n=>Math.round(n*1000)/1000;
      const records=save.records[track.id] ||= {};
      records[save.bike]={version:rules.version,time:round(run.time),frames:samples.length<2400 ?
        [...samples,[round(run.time),run.s,round(run.offset),round(run.hop)]] : []};
      store.save();say('New personal best.');
      sfx.win();
    }
    draw();overlay.querySelector('[data-mtb=start]').focus({preventScroll:true});
  }

  function input() {
    const pad=Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
    const value=index=>pad?.buttons[index]?.value || 0;
    const edge=index=>value(index)>.55 && !buttons[index];
    if(edge(9)) act(phase==='pause'?'resume':'pause');
    else if(edge(3)) act('respawn');
    else if(edge(4)) act('camera');
    else if(edge(0) && ['garage','finish'].includes(phase)) act('start');
    buttons=Array.from(pad?.buttons || [],button=>button.value>.55);
    const hold=action=>[...held.values()].includes(action);
    const down=(...list)=>list.some(code=>keys.has(code));
    const left=down('KeyA','ArrowLeft') || hold('left'), right=down('KeyD','ArrowRight') || hold('right');
    return {
      steer:left||right?Number(right)-Number(left):arcadeControllerNav.axis(pad,0),
      drive:down('KeyW','ArrowUp') || hold('drive') ? 1 : value(7),
      brake:down('KeyS','ArrowDown') || hold('brake') ? 1 : value(6),
      hop:hopQueued || down('Space') || hold('hop') || value(0)>.55,
      trick:trickQueued || down('KeyX') || hold('trick') || value(2)>.55
    };
  }
  function tick(now) {
    frame=0;
    if(document.hidden) return;
    const delta=last?Math.min(.09,(now-last)/1000):0;
    last=now;
    const action=input();
    const riding=phase==='ride';
    if(riding) {
      elapsed+=delta;
      if(elapsed>=fixed) hopQueued=trickQueued=false;
      while(elapsed>=fixed && !run.done) {
        rules.step(run,action,track,bike,fixed);elapsed-=fixed;
        if(run.time-sampleTime>=.09 && samples.length<2400) {
          samples.push([run.time,run.s,run.offset,run.hop].map(n=>Math.round(n*1000)/1000));
          sampleTime=run.time;
        }
      }
      if(run.penalty>previousPenalty) { previousPenalty=run.penalty;dirty=true;say('Checkpoint restored. 2.5 seconds added.'); }
      else if(run.checkpoint>previousGate) { previousGate=run.checkpoint;say('Checkpoint clear.');sfx.score(); }
      else if(run.landed>previousLanded) { previousLanded=run.landed;say('Front flip landed.');sfx.score(); }
      if(run.done) finish();
      refreshHUD();
    }
    if(graphics && (riding || dirty)) {
      const ghost=riding && save.ghost ? rules.ghostAt(best,run.time) : null;
      graphics.render(run,ghost,wide,dirty);dirty=false;
    }
    frame=requestAnimationFrame(tick);
  }

  const controls=new Set(['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','KeyW','KeyA','KeyS','KeyD','Space','KeyX']);
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.metaKey || event.altKey) return;
    if(event.code==='Escape') { act(phase==='pause'?'resume':'pause');return; }
    if(event.target.closest('input,select,textarea,button')) return;
    if(event.code==='KeyR' && !event.repeat) act('respawn');
    if(phase==='ride' && controls.has(event.code)) {
      event.preventDefault();keys.add(event.code);
      if(!event.repeat && event.code==='Space') hopQueued=true;
      if(!event.repeat && event.code==='KeyX') trickQueued=true;
    }
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  window.addEventListener('blur',clear,events);
  document.addEventListener('visibilitychange',()=>{
    clear();
    if(document.hidden) { act('pause');cancelAnimationFrame(frame);frame=0; }
    else if(graphics && !frame) { last=0;frame=requestAnimationFrame(tick); }
  },events);
  root.addEventListener('pointerdown',event=>{
    const target=event.target.closest('[data-mtb-hold]');
    if(phase!=='ride' || !target) return;
    event.preventDefault();
    target.setPointerCapture(event.pointerId);
    held.set(event.pointerId,target.dataset.mtbHold);
    if(target.dataset.mtbHold==='hop') hopQueued=true;
    if(target.dataset.mtbHold==='trick') trickQueued=true;
  },events);
  for(const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event=>held.delete(event.pointerId),events);
  root.addEventListener('click',event=>{
    const action=event.target.closest('[data-mtb]')?.dataset.mtb;
    if(action) act(action);
  },events);

  import(new URL('build-webgl/vendor/three/three.module.js',document.baseURI)).then(THREE=>{
    if(abort.signal.aborted) return;
    renderer=new THREE.WebGLRenderer(arcadePerformance.rendererOptions(canvas));
    rebuild(THREE);phase='garage';draw();
    resize=new ResizeObserver(renderSize);resize.observe(viewport);
    root.addEventListener('change',event=>{
      const field=event.target;
      if(field.matches('[data-mtb-trail]')) { track=rules.trails[Number(field.value)];rebuild(THREE);draw();$('[data-mtb-trail]').focus(); }
      if(field.matches('[data-mtb-bike]')) { save.bike=field.value;bike=rules.bikes[save.bike];store.save();draw();$('[data-mtb-bike]').focus(); }
      if(field.matches('[data-mtb-colour]')) { save.colour=field.value;store.save();graphics.setColour(colours[save.colour]);dirty=true; }
      if(field.matches('[data-mtb-decal]')) { save.decal=field.value;store.save();graphics.setDecal(save.decal);dirty=true; }
      if(field.matches('[data-mtb-ghost]')) { save.ghost=field.checked;store.save(); }
    },events);
    if(!document.hidden) frame=requestAnimationFrame(tick);
  }).catch(()=>{ if(!abort.signal.aborted) { phase='error';draw(); } });
  draw();
  return ()=>{ abort.abort();cancelAnimationFrame(frame);resize?.disconnect();graphics?.dispose();renderer?.dispose();renderer?.forceContextLoss(); };
}

registerGame({id:'mtb-downhill',name:'MTB Downhill',icon:'🚵',desc:'3D downhill riding · four trails',order:4.5,
  localOnly:true,fmt:mtbDownhillCore.timeText,fn:mtbDownhill});
