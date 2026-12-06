function speedTrials(root) {
  const {tracks,timeText,create,step,respawn,medals,ghostAt,replayAt,version,checkpointsPerLap} = speedTrialsCore;
  const colours = {mint:0x45e5c6,ember:0xff6d47,ice:0x8abaff,orchid:0xd58afa};
  const save = store.d.saves.speedTrials ||= {tracks:{},color:'mint',ghost:true};
  save.tracks ||= {};
  const abort = new AbortController();
  const events = {signal:abort.signal};
  const keys = new Set(), held = new Map();
  let renderer, resize, graphics, track, race = create(), trackIndex = 0, phase = 'garage';
  const recordFor = track => {
    const record = save.tracks[track.id];
    return record?.version===version && record.track===track.id ? record : null;
  };
  let previousGhost, frames = [], sampleTime = 0, nextFrame = 0, lastFrame = 0, elapsed = 0, wide = false;
  let lastCheckpoint = 0, lastPenalty = 0, ghostEnabled = save.ghost!==false, padButtons = [];
  let isDirty = true, countdown = 0, failure = '';
  let latest, playback;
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
    <details><summary>Driving controls</summary>
      <p>Use W or ↑ to accelerate, S or ↓ to brake, and A/D or ←/→ to steer.
        Press R to respawn and Esc to pause. Hold the touch controls on mobile.
        On a standard gamepad, steer with the left stick, accelerate with the right trigger,
        brake with the left trigger, pause with Start and respawn with Y or Triangle.</p>
    </details>
  </section>`;
  const query = selector => root.querySelector(selector);
  const canvas = query('canvas'), viewport = query('.speed-viewport');
  const overlay = query('.speed-overlay'), liveMessage = query('[data-speed-message]');
  const replayControls = query('.speed-replay'), timeline = query('[data-speed-timeline]');
  const replayToggle = query('[data-speed=replay-toggle]');
  const say = text=>{ liveMessage.textContent = text; };

  function setupTrack(index,THREE) {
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
        <label class="speed-ghost"><input type="checkbox" data-speed-ghost ${ghostEnabled?'checked':''}> Show personal best ghost</label>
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
    const edge = index => value(index)>.55 && !padButtons[index];
    if (edge(9)) press(playback?'replay-toggle':phase==='paused'?'resume':'pause');
    if (edge(3)) press('respawn');
    if (edge(0) && ['garage','result','paused'].includes(phase)) press(phase==='paused'?'resume':'start');
    if (edge(4) || edge(5)) press('camera');
    if (phase==='garage' && track && (edge(14)||edge(15))) {
      const next = (trackIndex+(edge(14)?-1:1)+tracks.length)%tracks.length;
      const select = query('[data-speed-track]');
      if (select) { select.value=next; select.dispatchEvent(new Event('change',{bubbles:true})); }
    }
    padButtons = Array.from(pad?.buttons || [],button=>button.value>.55);
    const x = pad?.axes[0] || 0;
    return {x:Math.abs(x)>.17?x:0,throttle:value(7),brake:value(6)};
  }

  function drive(pad) {
    const hold = name => [...held.values()].includes(name);
    const pressed = (...codes) => codes.some(code=>keys.has(code));
    const left = pressed('KeyA','ArrowLeft') || hold('left');
    const right = pressed('KeyD','ArrowRight') || hold('right');
    const throttle = pressed('KeyW','ArrowUp') || hold('gas') ? 1 : pad.throttle;
    const brake = pressed('KeyS','ArrowDown') || hold('brake') ? 1 : pad.brake;
    step(race,{steer:left||right?Number(right)-Number(left):pad.x,throttle,brake},track,dt);
    if (race.time-sampleTime>=.07 && frames.length<3000) {
      frames.push([Math.round(race.time*1000)/1000,Math.round(race.distance*100)/100,Math.round(race.offset*100)/100]);
      sampleTime=race.time;
    }
    if (race.checkpoint>lastCheckpoint) {
      const split = previousGhost?.version===version && previousGhost.splits?.[race.checkpoint-1];
      if (Number.isFinite(split)) {
        const delta = race.time-split;
        say(`Gate ${race.checkpoint} · ${delta>0?'+':'−'}${Math.abs(delta).toFixed(2)}s vs your best`);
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
      const position = ghostEnabled && phase==='race' ? ghostAt(previousGhost,race.time) : null;
      graphics.render(race,position,wide,isDirty);
      isDirty=false;
      drawHUD();
    }
    nextFrame=requestAnimationFrame(tick);
  }

  const driveKeys = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight']);
  document.addEventListener('keydown',event=>{
    if (!graphics || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code==='Escape') { press(playback?'replay-exit':phase==='paused'?'resume':'pause'); return; }
    if (event.target.closest('input,select,textarea')) return;
    if (['race','countdown'].includes(phase) && driveKeys.has(event.code)) {
      event.preventDefault(); keys.add(event.code);
    }
    if (event.code==='KeyR' && !event.repeat) press('respawn');
    if ((event.code==='Space'||event.code==='Enter') && ['garage','result'].includes(phase) && !event.repeat && !event.target.closest('button,summary')) {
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
