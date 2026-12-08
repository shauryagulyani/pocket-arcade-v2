function speedTrials(root) {
  const {tracks,timeText,create,step,respawn,medals,ghostAt,replayAt,version,checkpointsPerLap} = speedTrialsCore;
  const colours = {mint:0x45e5c6,ember:0xff6d47,ice:0x8abaff,orchid:0xd58afa};
  const save = store.d.saves.speedTrials ||= {tracks:{},color:'mint',ghost:true};
  save.tracks ||= {};
  const abort = new AbortController();
  const events = {signal:abort.signal};
  const keys = new Set(), held = new Map();
  const controls = arcadeGameBindings.resolve('speed-trials');
  const matchesKey = (action,code) => controls[action].codes.includes(code);
  const cameraBumper = controls.camera.button===4 && !Object.values(controls).some(action=>action.button===5);
  const controlHelp = Object.values(controls).map(action=>`${action.name} ${action.codes.map(arcadeGameBindings.keyLabel).join(' / ')} or ${arcadeGameBindings.buttonLabel(action.button)}`);
  let renderer, resize, graphics, track, race = create(), trackIndex = 0, phase = 'garage';
  const recordFor = track => {
    const record = save.tracks[track.id];
    return record?.version===version && record.track===track.id ? record : null;
  };
  let previousGhost, frames = [], sampleTime = 0, nextFrame = 0, lastFrame = 0, elapsed = 0, wide = false;
  let lastCheckpoint = 0, lastPenalty = 0, ghostEnabled = save.ghost!==false, padButtons = [];
  let isDirty = true, countdown = 0, failure = '';
  let latest, playback, ghostList, sharedGhost, sharedId, ghostName='', ghostBusy=false;
  const esc=arcadeOnline.escape;
  const dt = 1/120;

  root.innerHTML = `<section class="speed-trials">
    <div class="speed-heading"><div><p>TIME TRIAL</p><h2>Speed Trials</h2></div>
      <button class="btn" data-speed="camera">Change camera</button></div>
    <div class="speed-hud">
      <div><small>Time</small><strong data-speed-time>0:00.000</strong></div>
      <div><small data-speed-rate-label>Speed</small><strong data-speed-gauge>0 km/h</strong></div>
      <div><small>Progress</small><strong data-speed-gate>Lap 1</strong></div>
    </div>
    <div class="speed-viewport"><canvas tabindex="0" aria-label="Three-dimensional racing track"></canvas>
      <div class="speed-overlay"></div></div>
    <div class="speed-actions">
      <button class="btn" data-speed="pause">Pause</button>
      <button class="btn" data-speed="respawn">Respawn +3s</button>
      <button class="btn" data-speed="garage">Track selection</button>
    </div>
    <section class="speed-replay" aria-label="Replay controls" hidden>
      <label>Timeline <input type="range" min="0" max="1" value="0" step="0.001" data-speed-timeline></label>
      <label>Playback speed <select data-speed-rate><option value="0.5">0.5×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label>
      <div class="speed-actions"><button class="btn" data-speed="replay-toggle">Pause replay</button>
        <button class="btn" data-speed="replay-restart">Restart replay</button>
        <button class="btn" data-speed="replay-exit">Close replay</button></div>
    </section>
    <div class="speed-touch" aria-label="Touch race controls">
      <button class="btn" data-speed-hold="left" aria-label="Steer left">←</button>
      <button class="btn" data-speed-hold="right" aria-label="Steer right">→</button>
      <button class="btn" data-speed-hold="brake">Brake</button>
      <button class="btn" data-speed-hold="gas">Accelerate</button>
    </div>
    <p class="v5-status" role="status" data-speed-message></p>
    <details data-friend-ghosts hidden><summary>Friends’ ghosts</summary>
      <p data-ghost-status role="status"></p><div data-ghost-content></div></details>
    <details><summary>Driving controls</summary>
      <p>Use the left stick to steer on a gamepad, or hold the touch controls on mobile. Change keys and gamepad buttons in Settings.</p>
      <ul>${controlHelp.map(text=>`<li>${text}</li>`).join('')}</ul>
    </details>
  </section>`;
  const query = selector => root.querySelector(selector);
  const canvas = query('canvas'), viewport = query('.speed-viewport');
  const overlay = query('.speed-overlay'), liveMessage = query('[data-speed-message]');
  const replayControls = query('.speed-replay'), timeline = query('[data-speed-timeline]');
  const replayToggle = query('[data-speed=replay-toggle]');
  const say = text=>{ liveMessage.textContent = text; };
  const ghostPanel=query('[data-friend-ghosts]'), ghostContent=query('[data-ghost-content]');
  const ghostStatus=query('[data-ghost-status]');
  const ghostRpc=(action,id,fields={})=>arcadeOnline.rankRpc('arcade_v81_speed_ghosts',{action,track_id:id,...fields},abort.signal);

  function drawGhosts() {
    ghostPanel.hidden=phase!=='garage';
    if(!ghostPanel.open || !track || phase!=='garage')return;
    if(!arcadeOnline.hasSession()){
      ghostContent.innerHTML='<button class="btn" data-ghost-action="connect">Connect an account</button>';
      return;
    }
    const friend=ghostContent.querySelector('select')?.value;
    ghostContent.innerHTML=`<button class="btn" data-ghost-action="refresh" ${ghostBusy?'disabled':''}>Refresh shared ghosts</button>
      ${sharedGhost?`<p>Racing against ${esc(ghostName)}.</p><button class="btn" data-ghost-action="clear">Use my ghost</button>`:''}
      ${ghostList?`
        ${replayAt(recordFor(track),0)&&ghostList.friends.length?`<form data-ghost-send>
          <label>Friend <select name="friend" required><option value="">Choose a friend</option>
            ${ghostList.friends.map(player=>`<option value="${esc(player.id)}" ${player.id===friend?'selected':''}>${esc(player.name)}</option>`).join('')}
          </select></label><button class="btn" ${ghostBusy?'disabled':''}>Share personal best</button>
        </form>`:'<p>Save a personal best and add a friend to share it.</p>'}
        ${ghostList.shares.length?`<ul class="online-golf-scores">${ghostList.shares.map(entry=>`<li>
          <strong>${entry.sent?'Sent to':'Shared by'} ${esc(entry.username)}</strong><span>${timeText(entry.seconds)}</span>
          ${!entry.sent?`<button class="btn" data-ghost-action="load" data-id="${esc(entry.id)}" ${ghostBusy?'disabled':''}>Select ghost</button>`:''}
          <button class="btn" data-ghost-action="remove" data-id="${esc(entry.id)}" ${ghostBusy?'disabled':''}>${entry.sent?'Stop sharing':'Remove'}</button></li>`).join('')}</ul>`:
        '<p>No shares for this circuit.</p>'}`:''}`;
  }

  async function useGhosts(action,reference) {
    if(ghostBusy || !track || abort.signal.aborted)return;
    const current=track.id;
    ghostBusy=true;ghostStatus.textContent='Working…';drawGhosts();
    try {
      let notice='';
      if(action==='share') {
        const recording=recordFor(track);
        if(!replayAt(recording,0))throw Error('Save a complete personal best first.');
        await ghostRpc('share',current,{reference,recording});
        notice='Personal best shared.';
      }
      if(action==='remove'){
        await ghostRpc('remove',current,{reference});
        if(reference===sharedId){sharedGhost=null;sharedId=null;ghostName='';}
        notice='Share removed.';
      }
      if(action==='load'){
        const recording=await ghostRpc('load',current,{reference});
        if(recording.track!==current || !replayAt(recording,0))throw Error('This ghost uses another track version.');
        if(track.id!==current || abort.signal.aborted)return;
        sharedGhost=recording;sharedId=reference;
        ghostName=ghostList.shares.find(entry=>entry.id===reference)?.username || 'friend';
        ghostEnabled=true;save.ghost=true;store.save();
        notice='Friend’s ghost selected.';
      } else {
        const next=await ghostRpc('list',current);
        if(track.id!==current || abort.signal.aborted)return;
        ghostList=next;
        if(sharedId && !next.shares.some(entry=>entry.id===sharedId)){sharedGhost=null;sharedId=null;ghostName='';}
      }
      if(track.id===current)ghostStatus.textContent=notice;
    } catch(error) {
      if(track.id===current && !abort.signal.aborted)ghostStatus.textContent=error.message;
    } finally {
      ghostBusy=false;
      if(!abort.signal.aborted){
        if(track.id!==current && ghostPanel.open && phase==='garage')useGhosts('list');
        else draw();
      }
    }
  }

  ghostPanel.addEventListener('toggle',()=>{
    if(ghostPanel.open && phase==='garage' && arcadeOnline.hasSession())useGhosts('list');
  },events);
  ghostPanel.addEventListener('submit',event=>{
    if(!event.target.matches('[data-ghost-send]'))return;
    event.preventDefault();
    useGhosts('share',new FormData(event.target).get('friend'));
  },events);
  ghostPanel.addEventListener('click',event=>{
    const button=event.target.closest('[data-ghost-action]');
    if(!button)return;
    const action=button.dataset.ghostAction;
    if(action==='connect'){show('online');return;}
    if(action==='clear'){sharedGhost=null;sharedId=null;ghostName='';draw();return;}
    useGhosts(action,button.dataset.id);
  },events);

  function setupTrack(index,THREE) {
    if(index!==trackIndex){ghostList=null;sharedGhost=null;sharedId=null;ghostName='';ghostStatus.textContent='';}
    trackIndex = index;
    graphics?.dispose();
    track = speedTrialsRender.trackGeometry(THREE,tracks[index]);
    graphics = speedTrialsRender.build(THREE,renderer,track,colours[save.color] || colours.mint);
    race = create();
    previousGhost = recordFor(track);
    resizeCanvas();
    isDirty = true;
  }

  function resizeCanvas() {
    if (!renderer || !graphics) return;
    const width = Math.max(1,viewport.clientWidth), height = Math.max(1,viewport.clientHeight);
    arcadePerformance.sizeRenderer(renderer,width,height);
    graphics.resize(width,height);
    isDirty = true;
  }

  function drawHUD(state = race) {
    if (!track) return;
    query('[data-speed-time]').textContent = timeText(state.time);
    query('[data-speed-gauge]').textContent = playback ? `${playback.rate}×` : Math.round(state.speed*3.6)+' km/h';
    const lap = Math.min(track.laps,1+Math.floor(state.checkpoint/checkpointsPerLap));
    query('[data-speed-gate]').textContent = `Lap ${lap}/${track.laps} · Gate ${state.done?checkpointsPerLap:state.checkpoint%checkpointsPerLap}/${checkpointsPerLap}`;
  }

  function draw() {
    const active = phase==='race';
    overlay.hidden = active || phase==='replay';
    replayControls.hidden = !playback;
    drawGhosts();
    query('[data-speed-rate-label]').textContent = playback ? 'Playback' : 'Speed';
    query('[data-speed=pause]').disabled = !active;
    query('[data-speed=respawn]').disabled = !active;
    query('[data-speed=garage]').disabled = phase==='garage';
    query('.speed-touch').classList.toggle('race-active',active);
    if (!track) {
      overlay.innerHTML = failure ? '<p>Speed Trials needs WebGL to render the 3D tracks.</p>' : '<p>Loading 3D tracks…</p>';
      return;
    }
    if (phase==='garage') {
      const thresholds = medals(track).map(([name,time])=>`<span>${name} <b>${timeText(time)}</b></span>`).join('');
      overlay.innerHTML = `<section class="speed-card"><h3>Choose a track</h3>
        <label>Track <select data-speed-track>${tracks.map((entry,i)=>`<option value="${i}" ${i===trackIndex?'selected':''}>${entry.name}</option>`).join('')}</select></label>
        <p>${track.rating} · ${track.laps} lap${track.laps===1?'':'s'} · ${Math.round(track.length)} m per lap</p>
        <div class="speed-medals">${thresholds}</div>
        <p>Personal best ${previousGhost?.time ? timeText(previousGhost.time) : '—'}</p>
        <label>Car colour <select data-speed-colour>${Object.keys(colours).map(id=>`<option value="${id}" ${id===save.color?'selected':''}>${id[0].toUpperCase()+id.slice(1)}</option>`).join('')}</select></label>
        <label class="speed-ghost"><input type="checkbox" data-speed-ghost ${ghostEnabled?'checked':''}> Show ${sharedGhost?esc(ghostName)+'’s':'personal best'} ghost</label>
        ${replayAt(previousGhost,0) ? '<button class="btn" data-speed="replay-best">Watch personal best</button>' : ''}
        <button class="btn big" data-speed="start">Start time trial</button></section>`;
    } else if (phase==='countdown') {
      overlay.innerHTML = `<div class="speed-countdown" aria-live="polite">${Math.max(1,Math.ceil(countdown))}</div>`;
    } else if (phase==='paused') {
      overlay.innerHTML = `<section class="speed-card"><h3>Paused</h3><button class="btn big" data-speed="resume">Resume</button>
        <button class="btn" data-speed="start">Restart race</button></section>`;
    } else if (phase==='result') {
      const medal = medals(track).find(([,target])=>race.time<=target)?.[0];
      overlay.innerHTML = `<section class="speed-card"><h3>${medal ? medal+' medal' : 'Trial complete'}</h3>
        <p class="speed-finish-time">${timeText(race.time)}</p>
        <p>${track.name} · ${race.penalty ? race.penalty+'s respawn penalty' : 'Clean run'}</p>
        <button class="btn big" data-speed="start">Race again</button>
        ${replayAt(latest,0) ? '<button class="btn" data-speed="replay-latest">Watch replay</button>' : ''}
        <button class="btn" data-speed="garage">Choose track</button></section>`;
    }
    isDirty = true;
  }

  function start() {
    if (!graphics) return;
    race = create();
    frames = [[0,0,0]];
    sampleTime = 0;
    lastCheckpoint = lastPenalty = 0;
    previousGhost = recordFor(track);
    held.clear(); keys.clear();
    phase = 'countdown'; countdown = 2.65;
    say('');
    draw();
    canvas.focus({preventScroll:true});
  }

  function finish() {
    phase = 'result';
    const old = recordFor(track);
    const oldTime = old?.time;
    const duration = Math.round(race.time*1000)/1000;
    latest = {version,track:track.id,time:duration,splits:race.splits.map(time=>Math.round(time*1000)/1000),
      frames:frames.length<3000 ? [...frames,[duration,race.distance,Math.round(race.offset*100)/100]] : []};
    if (!oldTime || race.time<oldTime) {
      save.tracks[track.id] = latest;
      store.save();
      say('New personal best.');
      sfx.win();
    } else say('Personal best '+timeText(oldTime)+'.');
    held.clear(); keys.clear();
    draw();
    overlay.querySelector('[data-speed=start]')?.focus({preventScroll:true});
  }

  function watch(record, action) {
    if (!replayAt(record,0)) return;
    playback = {record,back:phase,action,time:0,rate:Number(query('[data-speed-rate]').value),playing:true};
    phase = 'replay';
    timeline.max = record.time;
    timeline.value = '0';
    replayToggle.textContent = 'Pause replay';
    say(action==='replay-best'?'Personal best replay.':'Latest race replay.');
    draw();
    replayToggle.focus({preventScroll:true});
  }

  function togglePlayback() {
    if (playback.time>=playback.record.time) playback.time = 0;
    playback.playing = !playback.playing;
    replayToggle.textContent = playback.playing ? 'Pause replay' : 'Play replay';
    isDirty = true;
  }

  function closePlayback() {
    const action = playback.action;
    phase = playback.back;
    playback = null;
    say('');
    draw();
    overlay.querySelector(`[data-speed=${action}]`)?.focus({preventScroll:true});
  }

  function press(action) {
    if (playback && action!=='camera') {
      if (action==='replay-toggle') togglePlayback();
      if (action==='replay-restart') { playback.time=0; isDirty=true; }
      if (action==='replay-exit') closePlayback();
      if (action==='garage') { closePlayback(); press('garage'); }
      return;
    }
    if (action==='pause' && phase==='race') {
      phase='paused'; keys.clear(); held.clear(); draw();
      overlay.querySelector('[data-speed=resume]')?.focus({preventScroll:true});
    } else if (action==='resume' && phase==='paused') {
      phase='race'; draw(); canvas.focus({preventScroll:true});
    } else if (action==='start') start();
    else if (action==='replay-best' && phase==='garage') watch(previousGhost,action);
    else if (action==='replay-latest' && phase==='result') watch(latest,action);
    else if (action==='respawn' && phase==='race') {
      respawn(race,track);
      say('Respawned at the last gate. Three seconds added.');
    } else if (action==='camera') { wide=!wide; isDirty=true; }
    else if (action==='garage' && track) {
      phase='garage'; race=create(); previousGhost=recordFor(track); held.clear(); keys.clear(); say(''); draw();
      overlay.querySelector('[data-speed-track]')?.focus({preventScroll:true});
    }
  }

  function padInput() {
    const pad = Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
    const value = index => pad?.buttons[index]?.value || 0;
    const edge = action => value(controls[action].button)>.55 && !padButtons[controls[action].button];
    if (edge('pause')) press(playback?'replay-toggle':phase==='paused'?'resume':'pause');
    if (edge('respawn')) press('respawn');
    if (edge('start') && ['garage','result','paused'].includes(phase)) press(phase==='paused'?'resume':'start');
    if (edge('camera') || (cameraBumper && value(5)>.55 && !padButtons[5])) press('camera');
    if (phase==='garage' && track && (edge('left')||edge('right'))) {
      const next = (trackIndex+(edge('left')?-1:1)+tracks.length)%tracks.length;
      const select = query('[data-speed-track]');
      if (select) { select.value=next; select.dispatchEvent(new Event('change',{bubbles:true})); }
    }
    padButtons = Array.from(pad?.buttons || [],button=>button.value>.55);
    const direction = Number(value(controls.right.button)>.55)-Number(value(controls.left.button)>.55);
    return {x:direction || arcadeControllerNav.axis(pad,0,.17),throttle:value(controls.drive.button),brake:value(controls.brake.button)};
  }

  function drive(pad) {
    const hold = name => [...held.values()].includes(name);
    const pressed = action => controls[action].codes.some(code=>keys.has(code));
    const left = pressed('left') || hold('left');
    const right = pressed('right') || hold('right');
    const throttle = pressed('drive') || hold('gas') ? 1 : pad.throttle;
    const brake = pressed('brake') || hold('brake') ? 1 : pad.brake;
    step(race,{steer:left||right?Number(right)-Number(left):pad.x,throttle,brake},track,dt);
    if (race.time-sampleTime>=.07 && frames.length<3000) {
      frames.push([Math.round(race.time*1000)/1000,Math.round(race.distance*100)/100,Math.round(race.offset*100)/100]);
      sampleTime=race.time;
    }
    if (race.checkpoint>lastCheckpoint) {
      const split = (sharedGhost || previousGhost)?.splits?.[race.checkpoint-1];
      if (Number.isFinite(split)) {
        const delta = race.time-split;
        say(`Gate ${race.checkpoint} · ${delta>0?'+':'−'}${Math.abs(delta).toFixed(2)}s vs ${sharedGhost?ghostName:'your best'}`);
      } else say('Checkpoint clear.');
      lastCheckpoint=race.checkpoint;
      sfx.score();
    }
    if (race.penalty>lastPenalty) {
      lastPenalty=race.penalty;
      say('Respawned at the last gate. Three seconds added.');
    }
    if (race.done) finish();
  }

  function tick(now) {
    const delta = lastFrame ? Math.min(.1,(now-lastFrame)/1000) : 0;
    lastFrame=now;
    const pad = padInput();
    if (phase==='countdown') {
      const number = Math.ceil(countdown);
      countdown -= delta;
      if (countdown<=0) { phase='race'; draw(); }
      else if (Math.ceil(countdown)!==number) draw();
    }
    if (phase==='race') {
      elapsed += delta;
      while (elapsed>=dt && phase==='race') { drive(pad); elapsed-=dt; }
      drawHUD();
    } else elapsed=0;
    if (playback && (playback.playing || isDirty)) {
      if (playback.playing) playback.time=Math.min(playback.time+delta*playback.rate,playback.record.time);
      if (playback.time>=playback.record.time && playback.playing) {
        playback.playing=false;
        replayToggle.textContent='Play replay';
      }
      const pose = replayAt(playback.record,playback.time);
      const checkpoint = Math.floor((pose.distance+1e-6)/track.length*checkpointsPerLap);
      const state = {...pose,time:playback.time,checkpoint,sideSpeed:0,done:playback.time>=playback.record.time};
      graphics.render(state,null,wide,isDirty);
      timeline.value = playback.time;
      drawHUD(state);
      isDirty = false;
    } else if (!playback && graphics && (phase==='race' || isDirty)) {
      const position = ghostEnabled && phase==='race' ? ghostAt(sharedGhost || previousGhost,race.time) : null;
      graphics.render(race,position,wide,isDirty);
      isDirty=false;
      drawHUD();
    }
    nextFrame=requestAnimationFrame(tick);
  }

  const driveKeys = new Set(['drive','brake','left','right'].flatMap(action=>controls[action].codes));
  document.addEventListener('keydown',event=>{
    if (!graphics || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.target.closest('input,select,textarea') && event.code!=='Escape') return;
    if (matchesKey('pause',event.code) && !event.repeat) {
      if (!['race','paused'].includes(phase) && !playback) return;
      event.preventDefault();press(playback?'replay-exit':phase==='paused'?'resume':'pause');return;
    }
    if (['race','countdown'].includes(phase) && driveKeys.has(event.code)) {
      event.preventDefault(); keys.add(event.code);
    }
    if (event.repeat) return;
    if (matchesKey('respawn',event.code) && phase==='race') {event.preventDefault();press('respawn');}
    if (matchesKey('camera',event.code)) {event.preventDefault();press('camera');}
    if (matchesKey('start',event.code) && ['garage','result'].includes(phase) && !event.target.closest('button,summary')) {
      event.preventDefault(); press('start');
    }
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  document.addEventListener('visibilitychange',()=>{
    keys.clear(); held.clear();
    if (document.hidden) {
      if (playback?.playing) togglePlayback();
      press('pause'); cancelAnimationFrame(nextFrame); nextFrame=0;
    }
    else if (graphics && !nextFrame) { lastFrame=0; nextFrame=requestAnimationFrame(tick); }
  },events);
  root.addEventListener('pointerdown',event=>{
    const target = event.target.closest('[data-speed-hold]');
    if (phase!=='race' || !target) return;
    event.preventDefault();
    target.setPointerCapture(event.pointerId);
    held.set(event.pointerId,target.dataset.speedHold);
  },events);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event=>held.delete(event.pointerId),events);
  root.addEventListener('click',event=>{
    const action = event.target.closest('[data-speed]')?.dataset.speed;
    if (action) press(action);
  },events);
  timeline.addEventListener('input',()=>{
    if (!playback) return;
    if (playback.playing) togglePlayback();
    playback.time = Number(timeline.value);
    isDirty = true;
  },events);
  query('[data-speed-rate]').addEventListener('change',event=>{
    if (!playback) return;
    playback.rate = Number(event.target.value);
    isDirty = true;
  },events);

  import(new URL('build-webgl/vendor/three/three.module.js',document.baseURI)).then(THREE=>{
    if (abort.signal.aborted) return;
    renderer = new THREE.WebGLRenderer(arcadePerformance.rendererOptions(canvas));
    setupTrack(0,THREE);
    resize = new ResizeObserver(resizeCanvas);
    resize.observe(viewport);
    root.addEventListener('change',event=>{
      if (event.target.matches('[data-speed-track]')) {
        setupTrack(Number(event.target.value),THREE);
        draw();
        if(ghostPanel.open && arcadeOnline.hasSession())useGhosts('list');
        query('[data-speed-track]')?.focus({preventScroll:true});
      }
      if (event.target.matches('[data-speed-colour]')) {
        save.color=event.target.value;
        graphics.setColor(colours[save.color]);
        isDirty=true;
        store.save();
      }
      if (event.target.matches('[data-speed-ghost]')) { ghostEnabled=save.ghost=event.target.checked; store.save(); }
    },events);
    draw();
    if (!document.hidden) nextFrame=requestAnimationFrame(tick);
  }).catch(()=>{
    if (!abort.signal.aborted) { failure='WebGL unavailable'; draw(); }
  });
  draw();
  return () => {
    abort.abort();
    cancelAnimationFrame(nextFrame);
    resize?.disconnect();
    graphics?.dispose();
    renderer?.dispose();
    renderer?.forceContextLoss();
  };
}

registerGame({id:'speed-trials',name:'Speed Trials',icon:'🏁',desc:'3D track racing · 5 circuits',order:1.5,
  localOnly:true,fmt:speedTrialsCore.timeText,fn:speedTrials});
