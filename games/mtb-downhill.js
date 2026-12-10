function mtbDownhill(root) {
  const rules=mtbDownhillCore;
  const colours={pearl:0xf8ead7,teal:0x5ce9bf,coral:0xff835f,violet:0xc49efa};
  const decals={stripe:'Reflective stripe',diamond:'Trail diamond',plain:'Plain'};
  const wheels={alloy:0x919da4,graphite:0x404751,gold:0xd6a851};
  const grips={black:0x22262d,clay:0xbc5d42,mint:0x65cca5};
  const jerseys={navy:0x305078,pine:0x387857,ochre:0xbd7535};
  const modes={time:'Time trial',style:'Stunt run',free:'Free ride'};
  const views={chase:'Third person',chest:'Chest camera',first:'First person'};
  const tracks=[rules.pinewood,...rules.trails];
  const save=store.d.saves.mtbDownhill ||= {records:{},bike:'trail',colour:'teal',decal:'stripe',ghost:true};
  save.records ||= {};
  if(!Object.hasOwn(rules.bikes,save.bike)) save.bike='trail';
  for(const [key,values] of Object.entries({colour:colours,decal:decals,wheels,grips,jersey:jerseys,view:views})) {
    if(!Object.hasOwn(values,save[key])) save[key]=Object.keys(values)[0];
  }
  const appearance=()=>({colour:colours[save.colour],decal:save.decal,wheels:wheels[save.wheels],
    grips:grips[save.grips],jersey:jerseys[save.jersey]});
  const bindings=arcadeGameBindings.resolve('mtb-downhill');
  const abort=new AbortController(), events={signal:abort.signal};
  const keys=new Set(), held=new Map();
  const fixed=1/120;
  const history=rules.rewindBuffer(), previous=rules.create(), pose=rules.create();
  let renderer, graphics, resize, track=tracks[0], bike=rules.bikes[save.bike];
  let run=rules.create(), phase='loading', mode='time', frame=0, last=0, elapsed=0, dirty=true;
  let samples=[], sampleTime=0, best, buttons=[], previousLanded=0, previousGate=0, previousPenalty=0;
  let hopQueued=false, trickQueued=false, wasRewinding=false, historyTick=0, lastHit=0, wasAirborne=false;
  let pad=null, padId=null, hudAt=0, noise=null, autoScale=1, sampleFrames=0, sampleDuration=0;
  const auto=()=>!store.d.settings.graphicsPreset || store.d.settings.graphicsPreset==='auto';
  const lowDetail=()=>store.d.settings.graphicsPreset==='low' || auto() && navigator.hardwareConcurrency<=4;
  const stored=()=>save.records[track.id]?.[save.bike];
  const styleBest=()=>save.style?.[track.id]?.[save.bike] || 0;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const fov=()=>Number.isFinite(save.fov)?clamp(save.fov,54,100):72;
  const sensitivity=()=>Number.isFinite(save.sensitivity)?clamp(save.sensitivity,.55,1.5):1;
  const reduced=()=>save.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.innerHTML=`<section class="speed-trials mtb-downhill">
    <div class="speed-heading"><h2 class="mtb-location" data-mtb-location></h2><button class="btn" data-mtb="camera" aria-label="Change camera">Third person</button></div>
    <div class="speed-hud">
      <div><small>Time</small><strong data-mtb-time>0:00.00</strong></div>
      <div><small>Speed</small><strong data-mtb-speed>0 km/h</strong></div>
      <div><small>Checkpoint</small><strong data-mtb-gate>0 / 4</strong></div>
      <div><small>Style</small><strong data-mtb-style>0</strong></div>
    </div>
    <div class="speed-viewport"><canvas tabindex="0" aria-label="MTB Downhill mountain bike trail"></canvas><div class="speed-overlay"></div></div>
    <div class="speed-actions">
      <button class="btn" data-mtb="pause" disabled>Pause</button><button class="btn" data-mtb="respawn" disabled>Respawn +2.5s</button>
      <button class="btn" data-mtb-hold="rewind" hidden>Hold to rewind</button>
      <button class="btn" data-mtb="garage" disabled>Trail selection</button>
    </div>
    <div class="speed-touch mtb-touch" aria-label="Touch riding controls">
      <button class="btn" data-mtb-hold="left" aria-label="Steer left">←</button><button class="btn" data-mtb-hold="right" aria-label="Steer right">→</button>
      <button class="btn" data-mtb-hold="brake">Brake</button><button class="btn" data-mtb-hold="drive">Pedal</button>
      <button class="btn" data-mtb-hold="hop">Hop</button><button class="btn" data-mtb-hold="trick">Trick</button>
    </div>
    <p class="v5-status" role="status" data-mtb-status></p>
    <details><summary>Ride settings and controls</summary>
      <label>Field of view <input type="range" min="54" max="100" data-mtb-fov><output data-mtb-fov-value></output></label>
      <label>Steering sensitivity <input type="range" min="55" max="150" step="5" data-mtb-steering><output data-mtb-steering-value></output></label>
      <label><input type="checkbox" data-mtb-reduced> Reduce camera shake</label>
      <label><input type="checkbox" data-mtb-haptics> Controller vibration</label>
      <p>Brake before tight bends. Hop over rocks, then tap trick while rising. Hold a direction for a 360; release it for a front flip.
      Clean landings within six seconds build a combo on Pinewood Valley. Free ride lets you rewind the last four seconds.</p>
      <p>Use the D-pad to select garage options. Remap these actions in Arcade Settings.</p><ul class="mtb-bindings"></ul>
    </details>
  </section>`;
  const $=selector=>root.querySelector(selector);
  const canvas=$('canvas'), viewport=$('.speed-viewport'), overlay=$('.speed-overlay');
  const status=$('[data-mtb-status]');
  const hud=['time','speed','gate','style'].map(id=>$('[data-mtb-'+id+']'));
  const say=text=>{ status.textContent=text; };
  const options=(values,selected)=>Object.entries(values).map(([id,label])=>
    `<option value="${id}" ${id===selected?'selected':''}>${label}</option>`).join('');
  const named=values=>Object.fromEntries(Object.keys(values).map(id=>[id,id[0].toUpperCase()+id.slice(1)]));
  const field=(label,id,values,selected)=>`<label>${label}<select data-mtb-${id}>${options(values,selected)}</select></label>`;
  for(const [id,binding] of Object.entries(bindings)) {
    const item=document.createElement('li');
    item.textContent=binding.name+' — '+binding.codes.map(code=>code.replace(/^Key/,'')).join(' / ')
      +' · '+arcadeGameBindings.buttonLabel(binding.button)+(id==='left'||id==='right'?' or left stick':'');
    $('.mtb-bindings').append(item);
  }
  function settingsValues() {
    $('[data-mtb-fov]').value=fov();
    $('[data-mtb-fov-value]').value=fov()+'°';
    $('[data-mtb-steering]').value=Math.round(sensitivity()*100);
    $('[data-mtb-steering-value]').value=Math.round(sensitivity()*100)+'%';
    $('[data-mtb-reduced]').checked=reduced();
    $('[data-mtb-haptics]').checked=save.haptics!==false;
  }
  settingsValues();
  $('[data-mtb=camera]').textContent=views[save.view];
  refreshHUD();

  function refreshHUD() {
    hud[0].textContent=mode==='free'?'Free ride':rules.timeText(run.time);
    hud[1].textContent=Math.round(run.speed*3.6)+' km/h';
    hud[2].textContent=run.checkpoint+' / '+rules.segments;
    hud[3].textContent=run.tricks;
    const segment=rules.sector(track,run.s);
    const location=segment ? segment.name+' · '+segment.surface : track.name;
    if($('[data-mtb-location]').textContent!==location) $('[data-mtb-location]').textContent=location;
  }

  function draw() {
    const active=phase==='ride';
    overlay.hidden=active;
    $('[data-mtb=pause]').disabled=!active;
    $('[data-mtb=respawn]').disabled=!active;
    $('[data-mtb=respawn]').textContent=mode==='time'?'Respawn +2.5s':'Respawn';
    $('[data-mtb-hold=rewind]').hidden=!active||mode!=='free';
    $('[data-mtb=garage]').disabled=!['ride','pause','finish'].includes(phase);
    $('.mtb-touch').classList.toggle('race-active',active);
    if(phase==='loading') overlay.innerHTML='<p>Loading trail…</p>';
    if(phase==='error') overlay.innerHTML='<section class="speed-card"><p>MTB Rider 3D needs WebGL 2.</p><button class="btn" data-mtb="classic">Play MTB Rider Classic</button></section>';
    if(phase==='garage') {
      const available=track===rules.pinewood ? modes : {time:modes.time};
      overlay.innerHTML=`<section class="speed-card"><h3>${track.name}</h3>
        <p>${track.area} · ${track.rating} · ${track.length} m</p><div class="mtb-garage-fields">
        ${field('Trail','trail',Object.fromEntries(tracks.map(item=>[item.id,item.name])),track.id)}
        ${field('Mode','mode',available,mode)}
        ${field('Bike','bike',Object.fromEntries(Object.entries(rules.bikes).map(([id,item])=>[id,item.name])),save.bike)}
        ${field('Frame','colour',named(colours),save.colour)}</div>
        <details ${overlay.querySelector('.mtb-custom')?.open?'open':''} class="mtb-custom"><summary>Bike and rider cosmetics</summary><div class="mtb-garage-fields">
          ${field('Wheels','wheels',named(wheels),save.wheels)}${field('Grips','grips',named(grips),save.grips)}
          ${field('Jersey','jersey',named(jerseys),save.jersey)}${field('Decal','decal',decals,save.decal)}
        </div></details>
        ${mode==='time'?`<p>Personal best ${stored()?.time ? rules.timeText(stored().time) : '—'} · Gold ${rules.timeText(track.gold)}</p>
        <label class="speed-ghost"><input type="checkbox" data-mtb-ghost ${save.ghost?'checked':''}> Show personal-best ghost</label>`
        :mode==='style'?`<p>Personal best ${styleBest()} style points</p>`:'<p>Practice each section with checkpoint recovery and rewind.</p>'}
        <button class="btn big" data-mtb="start">Start ${modes[mode].toLowerCase()}</button></section>`;
    }
    if(phase==='pause') overlay.innerHTML='<section class="speed-card"><h3>Paused</h3><button class="btn big" data-mtb="resume">Resume</button> <button class="btn" data-mtb="start">Restart trail</button></section>';
    if(phase==='finish') {
      const medal=mode!=='time'?'':run.time<=track.gold?'Gold':run.time<=track.gold*1.3?'Silver':run.time<=track.gold*1.7?'Bronze':'';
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
    arcadePerformance.sizeRenderer(renderer,w,h,autoScale);
    graphics.resize(w,h);dirty=true;
  }
  function rebuild(THREE) {
    graphics?.dispose();
    graphics=mtbDownhillRender.build(THREE,renderer,track,appearance(),lowDetail());
    run=rules.create();
    Object.assign(previous,run);
    renderSize();refreshHUD();
  }
  function clear() { keys.clear();held.clear();hopQueued=trickQueued=false; }

  function startSound() {
    if(noise) return;
    const context=audio();
    if(!context) return;
    const source=context.createBufferSource(), filter=context.createBiquadFilter(), gain=context.createGain();
    const length=context.sampleRate*2;
    source.buffer=context.createBuffer(1,length,context.sampleRate);
    const wave=source.buffer.getChannelData(0);
    for(let i=1;i<length;i++) wave[i]=wave[i-1]*.77+(Math.random()*2-1)*.23;
    source.loop=true;
    filter.type='lowpass';
    gain.gain.value=0;
    source.connect(filter).connect(gain).connect(context.destination);
    source.start();
    noise={source,filter,gain,context};
  }
  function rideSound(active) {
    if(!noise) return;
    const now=noise.context.currentTime;
    const gravel=rules.sector(track,run.s)?.surface==='Loose gravel';
    noise.filter.frequency.setTargetAtTime((gravel?510:295)+run.speed*32,now,.09);
    const level=active && !run.hop && !wasRewinding ? Math.min(.24,run.speed*(gravel?.011:.007)) : 0;
    noise.gain.gain.setTargetAtTime(level,now,.1);
  }
  function pulse(duration,strength) {
    if(save.haptics===false) return;
    pad?.vibrationActuator?.playEffect?.('dual-rumble',{duration,strongMagnitude:strength,
      weakMagnitude:strength*.6})?.catch(()=>{});
  }
  function act(action) {
    if(action==='classic') { show('mtbrider');return; }
    if(action==='camera') {
      const order=Object.keys(views);
      save.view=order[(order.indexOf(save.view)+1)%order.length];
      $('[data-mtb=camera]').textContent=views[save.view];
      $('[data-mtb=camera]').setAttribute('aria-label','Change camera. Current view: '+views[save.view]);
      store.save();dirty=true;
      if(phase==='ride') canvas.focus({preventScroll:true});
      return;
    }
    if(!graphics) return;
    if(action==='start') {
      run=rules.create();best=stored();samples=[[0,0,0,0]];
      sampleTime=previousLanded=previousGate=previousPenalty=0;
      lastHit=historyTick=0;wasRewinding=wasAirborne=false;history.clear();
      Object.assign(previous,run);
      startSound();
      elapsed=0;phase='ride';clear();say('');draw();canvas.focus({preventScroll:true});
    }
    if(action==='pause' && phase==='ride') {
      phase='pause';clear();draw();overlay.querySelector('[data-mtb=resume]').focus({preventScroll:true});
    }
    if(action==='resume' && phase==='pause') { phase='ride';draw();canvas.focus({preventScroll:true}); }
    if(action==='garage') {
      phase='garage';run=rules.create();Object.assign(previous,run);
      clear();say('');refreshHUD();draw();$('[data-mtb-trail]').focus({preventScroll:true});
    }
    if(action==='respawn' && phase==='ride') { rules.resetAtGate(run,track);Object.assign(previous,run);dirty=true; }
  }
  function finish() {
    phase='finish';clear();
    if(mode==='time' && track===rules.pinewood) arcadeRanks.record('mtb-downhill',Math.round(run.time*1000));
    if(mode==='time' && (!best?.time || run.time<best.time)) {
      const round=n=>Math.round(n*1000)/1000;
      const records=save.records[track.id] ||= {};
      records[save.bike]={version:rules.version,time:round(run.time),frames:samples.length<2400 ?
        [...samples,[round(run.time),run.s,round(run.offset),round(run.hop)]] : []};
      store.save();say('New personal best.');
      sfx.win();
    }
    if(mode==='style' && run.tricks>styleBest()) {
      const records=(save.style ||= {});
      (records[track.id] ||= {})[save.bike]=run.tricks;
      store.save();say('New stunt record.');sfx.win();
    }
    refreshHUD();
    draw();overlay.querySelector('[data-mtb=start]').focus({preventScroll:true});
  }

  function input() {
    pad=Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
    const value=index=>pad?.buttons[index]?.value || 0;
    if(pad?.id!==padId) {
      if(padId && !pad && phase==='ride') { act('pause');say('Controller disconnected.'); }
      padId=pad?.id;
      buttons=Array.from(pad?.buttons || [],button=>button.value>.55);
    }
    const edge=index=>value(index)>.55 && !buttons[index];
    const edgeAction=action=>edge(bindings[action].button);
    const before=phase;
    if(edgeAction('pause')) act(phase==='pause'?'resume':'pause');
    else if(edgeAction('camera')) act('camera');
    else if(phase==='ride' && edgeAction('respawn')) act('respawn');
    else if(['garage','pause','finish','error'].includes(phase)) {
      const move=[[12,'up'],[13,'down'],[14,'left'],[15,'right']].find(([index])=>edge(index));
      if(move) arcadeControllerNav.move(move[1],overlay);
      else if(edgeAction('start')) {
        const target=document.activeElement;
        if(overlay.contains(target) && target.matches('button,summary,input[type=checkbox]')) target.click();
        else if(phase==='pause') act('resume');
        else if(phase!=='error' && !overlay.contains(target)) act('start');
      }
    }
    buttons=Array.from(pad?.buttons || [],button=>button.value>.55);
    const hold=action=>[...held.values()].includes(action);
    const drive=id=>bindings[id].codes.some(code=>keys.has(code)) || hold(id) ? 1 : value(bindings[id].button);
    const left=drive('left')>.5,right=drive('right')>.5;
    return {
      steer:left||right?Number(right)-Number(left):clamp(arcadeControllerNav.axis(pad,0)*sensitivity(),-1,1),
      drive:drive('drive'),brake:drive('brake'),
      hop:before==='ride' && (hopQueued || drive('hop')>.55),
      trick:before==='ride' && (trickQueued || drive('trick')>.55),
      rewind:mode==='free'&&drive('rewind')>.55
    };
  }
  function tick(now) {
    frame=0;
    if(document.hidden) return;
    const raw=last?(now-last)/1000:0;
    const delta=Math.min(.25,raw);
    last=now;
    const action=input();
    const riding=phase==='ride';
    if(riding) {
      elapsed+=delta;
      if(elapsed>=fixed) hopQueued=trickQueued=false;
      if(wasRewinding!==action.rewind) {
        wasRewinding=action.rewind;
        say(wasRewinding?'Rewinding…':'');
      }
      while(elapsed>=fixed && !run.done) {
        Object.assign(previous,run);
        elapsed-=fixed;
        if(action.rewind) {
          if(++historyTick%3===0) history.back(run);
          continue;
        }
        if(mode==='free' && ++historyTick%4===0) history.save(run);
        rules.step(run,action,track,bike,fixed);
        if(mode==='time' && run.time-sampleTime>=.09 && samples.length<2400) {
          samples.push([run.time,run.s,run.offset,run.hop].map(n=>Math.round(n*1000)/1000));
          sampleTime=run.time;
        }
      }
      if(!action.rewind) {
        if(run.penalty>previousPenalty) {
          dirty=true;say(mode==='time'?'Checkpoint restored. 2.5 seconds added.':'Checkpoint restored.');sfx.hit();pulse(180,.62);
        } else if(run.landed>previousLanded) {
          say(run.lastTrick+' landed'+(run.combo>1?' · '+run.combo+'-trick combo.':'.'));sfx.score();pulse(75,.35);
        } else if(run.collisions>lastHit) { say('Impact.');sfx.hit();pulse(110,.54); }
        else if(run.checkpoint>previousGate) { say('Checkpoint clear.');sfx.score(); }
        else if(wasAirborne && run.hop===0) { tone(92,.085,'triangle',.10);pulse(60,.23); }
        else if(!wasAirborne && run.hop>0) tone(250,.07,'triangle',.06);
      }
      previousPenalty=run.penalty;previousGate=run.checkpoint;previousLanded=run.landed;
      lastHit=run.collisions;wasAirborne=run.hop>0;
      if(run.done) finish();
      if(now>=hudAt) { refreshHUD();hudAt=now+90; }
      if(auto() && raw && (sampleDuration+=raw)>2) {
        const fps=sampleFrames/sampleDuration;
        if(fps<48 && autoScale>.45) {
          autoScale=Math.max(.45,autoScale*(fps<22?.67:.83));
          renderSize();
        }
        sampleDuration=sampleFrames=0;
      } else sampleFrames++;
    }
    if(graphics && (riding || dirty)) {
      const state=riding && !wasRewinding && !run.done ? rules.interpolate(previous,run,elapsed/fixed,pose) : run;
      const ghost=riding && mode==='time' && save.ghost ? rules.ghostAt(best,state.time) : null;
      graphics.render(state,ghost,{view:save.view,fov:fov(),reduced:reduced(),delta,snap:dirty||wasRewinding});
      dirty=false;
    }
    rideSound(phase==='ride');
    frame=requestAnimationFrame(tick);
  }

  const ridingActions=['drive','brake','left','right','hop','trick','rewind'];
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.metaKey || event.altKey) return;
    const matches=id=>bindings[id].codes.includes(event.code);
    if(!event.repeat && matches('pause') && ['ride','pause'].includes(phase)) {
      event.preventDefault();act(phase==='pause'?'resume':'pause');return;
    }
    if(event.target.closest('input,select,textarea,button,summary')) return;
    if(phase==='ride') {
      if(!event.repeat && matches('camera')) { event.preventDefault();act('camera');return; }
      if(!event.repeat && matches('respawn')) { event.preventDefault();act('respawn');return; }
      if(ridingActions.some(matches)) {
        event.preventDefault();keys.add(event.code);
        if(!event.repeat && matches('hop')) hopQueued=true;
        if(!event.repeat && matches('trick')) trickQueued=true;
      }
    } else if(!event.repeat && matches('start') && ['garage','finish'].includes(phase)) {
      event.preventDefault();act('start');
    }
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  window.addEventListener('blur',clear,events);
  document.addEventListener('visibilitychange',()=>{
    clear();
    if(document.hidden) { act('pause');rideSound(false);cancelAnimationFrame(frame);frame=0; }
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
  root.addEventListener('input',event=>{
    const field=event.target;
    if(field.matches('[data-mtb-fov]')) save.fov=Number(field.value);
    else if(field.matches('[data-mtb-steering]')) save.sensitivity=Number(field.value)/100;
    else return;
    settingsValues();dirty=true;
  },events);

  import(new URL('build-webgl/vendor/three/three.module.js',document.baseURI)).then(THREE=>{
    if(abort.signal.aborted) return;
    renderer=new THREE.WebGLRenderer(arcadePerformance.rendererOptions(canvas));
    rebuild(THREE);phase='garage';draw();
    resize=new ResizeObserver(renderSize);resize.observe(viewport);
    root.addEventListener('change',event=>{
      const field=event.target;
      if(field.matches('[data-mtb-trail]')) {
        track=tracks.find(item=>item.id===field.value) || tracks[0];
        if(track!==rules.pinewood) mode='time';
        rebuild(THREE);draw();$('[data-mtb-trail]').focus({preventScroll:true});
      }
      if(field.matches('[data-mtb-mode]')) {
        mode=field.value;draw();refreshHUD();$('[data-mtb-mode]').focus({preventScroll:true});
      }
      if(field.matches('[data-mtb-bike]')) {
        save.bike=field.value;bike=rules.bikes[save.bike];store.save();draw();$('[data-mtb-bike]').focus({preventScroll:true});
      }
      const part=['colour','wheels','grips','jersey','decal'].find(key=>field.hasAttribute('data-mtb-'+key));
      if(part) { save[part]=field.value;store.save();graphics.setAppearance(appearance());dirty=true; }
      if(field.matches('[data-mtb-ghost]')) { save.ghost=field.checked;store.save(); }
      if(field.matches('[data-mtb-reduced]')) { save.reduced=field.checked;store.save();dirty=true; }
      if(field.matches('[data-mtb-haptics]')) { save.haptics=field.checked;store.save(); }
      if(field.matches('[data-mtb-fov],[data-mtb-steering]')) store.save();
    },events);
    if(!document.hidden) frame=requestAnimationFrame(tick);
  }).catch(error=>{ if(!abort.signal.aborted) { console.warn('Could not initialise MTB Rider 3D',error);phase='error';draw(); } });
  draw();
  return ()=>{
    abort.abort();cancelAnimationFrame(frame);resize?.disconnect();
    if(noise) { noise.source.stop();noise.source.disconnect();noise.filter.disconnect();noise.gain.disconnect(); }
    graphics?.dispose();renderer?.dispose();renderer?.forceContextLoss();
  };
}

registerGame({id:'mtb-downhill',name:'MTB Rider 3D',icon:'🚵',desc:'Pinewood Valley · time trials, stunts and free ride',order:4.5,
  localOnly:true,fmt:milliseconds=>mtbDownhillCore.timeText(milliseconds/1000),fn:mtbDownhill});
