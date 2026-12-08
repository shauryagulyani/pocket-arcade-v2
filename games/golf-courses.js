function playGolfCourses(root, options) {
  const custom = options?.customGolf;
  const online = options?.onlineGolf;
  const verified = online?.verified;
  let submitting = false;
  const saved = store.d.saves.golfCourses ||= {bests:{},color:'pearl'};
  const colors = {pearl:'#fcfaff',sunrise:'#ffb46c',mint:'#80f5c7',lilac:'#c2a5ff'};
  const controller = {confirm:false,back:false,left:false,right:false};
  const abort = new AbortController();
  const events = {signal:abort.signal};
  const scale = 50;
  const width = 18 * scale, height = 12 * scale;
  const fixedStep = 1/120;
  let course, hole, round, ball, shotStart, strokes, time, angle, power, zoom;
  let result = '', message = '', rolling = false, paused = false;
  let shotFrames = [], latestReplay = null, replay = null, samples = 0;
  let frame = 0, last = 0, accumulator = 0, viewport = {x:0,y:0,z:1};
  let verifiedInputs = [], tick = 0;


  root.innerHTML = `<section class="golf-courses">
    <div class="golf-head"><div><p data-course-environment></p><h2 data-course-name>Mini Golf Courses</h2></div>
      <button class="btn" data-golf="courses">${custom?'Back to editor':online?'Back to scorecard':'Courses'}</button></div>
    <div data-golf-menu></div>
    <div data-golf-play hidden>
      <div class="golf-stats"><p data-golf-hole></p><p data-golf-strokes></p></div>
      <div class="golf-board">
        <canvas width="${width}" height="${height}" tabindex="0" aria-label="Mini golf course. Use arrow keys to aim and set shot power. Press Space to putt."></canvas>
        <div class="golf-overlay" data-golf-overlay hidden></div>
      </div>
      <div class="golf-controls">
        <label>Power <input type="range" min="5" max="100" value="50" data-golf-power><output data-power-value>50%</output></label>
        <div class="golf-actions"><button class="btn big" data-golf="putt">Putt</button><button class="btn" data-golf="pause">Pause</button>
          <button class="btn" data-golf="zoom">Zoom in</button>
          <button class="btn" data-golf="replay" data-replay-open hidden>Watch shot</button></div>
      </div>
      <div class="replay-controls" data-replay-controls hidden>
        <label>Replay timeline <input type="range" data-replay-timeline min="0" max="1" value="0"></label>
        <div class="golf-actions">
          <button class="btn" data-golf="replay-toggle">Pause replay</button>
          <button class="btn" data-golf="replay-restart">Restart replay</button>
          <label>Speed <select data-replay-speed><option value=".5">½×</option><option value="1" selected>1×</option><option value="2">2×</option></select></label>
          <button class="btn" data-golf="replay-save" ${custom||online?'hidden':''}>Save replay</button>
          <button class="btn" data-golf="replay-delete" hidden>Delete saved replay</button>
          <button class="btn" data-golf="replay-exit">Exit replay</button>
        </div>
      </div>
      <p class="v5-status" role="status" data-golf-status></p>
      <details><summary>Controls and settings</summary>
        <p>Click or tap the course to aim. Use the power slider and Putt button to shoot. On keyboard, use the arrows to aim and adjust power, Space to putt and Escape to pause. On a gamepad, use the left stick to aim, the D-pad to adjust power, A or Cross to putt and the back button to pause.</p>
        <label>Ball colour <select data-golf-ball>${Object.keys(colors).map(color=>`<option value="${color}">${color[0].toUpperCase()+color.slice(1)}</option>`).join('')}</select></label>
      </details>
    </div>
  </section>`;

  const select = selector => root.querySelector(selector);
  const menu = select('[data-golf-menu]');
  const play = select('[data-golf-play]');
  const overlayPanel = select('[data-golf-overlay]');
  const canvas = select('canvas');
  const ctx = canvas.getContext('2d');
  const powerControl = select('[data-golf-power]');
  const puttControl = select('[data-golf=putt]');
  const ballColor = select('[data-golf-ball]');
  const replayControls = select('[data-replay-controls]');
  const replayTimeline = select('[data-replay-timeline]');
  ballColor.value = Object.hasOwn(colors,saved.color) ? saved.color : 'pearl';

  function stop() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    last = 0;
    accumulator = 0;
  }

  function courses() {
    if (custom) { show('creative'); return; }
    if (online) { online.back(); return; }
    stop();
    replay = null;
    course = null;
    play.hidden = true;
    menu.hidden = false;
    select('[data-course-name]').textContent = 'Choose a course';
    select('[data-course-environment]').textContent = 'MINI GOLF COURSES';
    menu.innerHTML = `<p><button class="btn" data-golf="online">Play online with friends</button></p><div class="golf-course-grid">${golfCourses.map((entry,id)=>`<article class="golf-course-card" data-biome="${entry.environment}">
      <div class="golf-course-art" aria-hidden="true"></div>
      <div class="golf-course-copy"><small>${entry.environment} · 6 holes</small><h3>${entry.name}</h3>
      <p>Par ${entry.holes.reduce((sum,level)=>sum+level.par,0)}${saved.bests[id] ? ' · Best ' + Number(saved.bests[id]) + ' strokes' : ''}</p>
      <button class="btn big" data-golf="start" data-course="${id}">Play ${entry.name}</button></div>
    </article>`).join('')}</div>`;
  }

  function setPower(value) {
    power = Math.max(5,Math.min(100,value));
    powerControl.value = power;
    select('[data-power-value]').textContent = power + '%';
  }

  function choose(id) {
    course = custom ? {
      ...golfCourses.find(entry=>entry.environment===custom.environment), name:custom.name, holes:[arcadeGolfMaps.holeFor(custom)]
    } : golfCourses[id];
    round = {id,index:online?.hole ?? 0,scores:[]};
    zoom = 1;
    select('[data-golf=zoom]').textContent = 'Zoom in';
    menu.hidden = true;
    play.hidden = false;
    select('[data-course-name]').textContent = course.name;
    select('[data-course-environment]').textContent = course.environment.toUpperCase();
    resetHole();
  }

  function resetHole() {
    hole = course.holes[round.index];
    ball = {x:hole.tee[0],y:hole.tee[1],vx:0,vy:0};
    strokes = 0;
    time = 0;
    verifiedInputs = [];
    tick = 0;
    result = '';
    message = '';
    replay = null;
    latestReplay = null;
    shotFrames = [];
    rolling = paused = false;
    angle = Math.atan2(hole.cup[1]-ball.y,hole.cup[0]-ball.x);
    setPower(50);
    update();
    canvas.focus({preventScroll:true});
    startLoop();
  }

  function update() {
    select('[data-golf-hole]').textContent = `Hole ${round.index+1}/${course.holes.length} · ${hole.name} · Par ${hole.par}`;
    select('[data-golf-strokes]').textContent = `${strokes} stroke${strokes===1?'':'s'}`;
    select('[data-golf-status]').textContent = message;
    puttControl.disabled = rolling || paused || !!result || !!replay;
    powerControl.disabled = puttControl.disabled;
    const savedReplay = !online && saved.replay?.version===1 && saved.replay.course===round.id &&
      saved.replay.hole===round.index && !custom;
    select('[data-golf=pause]').disabled = !!result || !!replay;
    const watch = select('[data-replay-open]');
    watch.hidden = !!result || !!replay || rolling || (!latestReplay && !savedReplay);
    watch.textContent = latestReplay ? 'Watch shot' : 'Saved replay';
    replayControls.hidden = !replay;
    select('[data-golf=replay-delete]').hidden = !savedReplay;
    overlayPanel.hidden = !!replay || (!paused && !result);
    if (paused) overlayPanel.innerHTML = `<h3>Paused</h3><button class="btn big" data-golf="pause">Resume</button>
      ${online?'':`<button class="btn" data-golf="reset">Restart hole</button><button class="btn" data-golf="start" data-course="${round.id}">Restart course</button>`}`;
    if (result === 'online') overlayPanel.innerHTML = `<h3>${strokes>=12?'Stroke limit reached':`Holed in ${strokes}`}</h3>
      ${message ? `<p role="status">${arcadeOnline.escape(message)}</p>` : ''}
      <button class="btn big" data-golf="submit-score" ${submitting?'disabled':''}>Post ${Math.min(12,strokes)} ${strokes===1?'stroke':'strokes'}</button>`;
    if (result === 'hole') overlayPanel.innerHTML = `<h3>Holed in ${strokes}</h3><p>${strokes < hole.par ? 'Under par' : strokes === hole.par ? 'Par' : 'Over par'}</p>
      <button class="btn big" data-golf="next">Next hole</button><button class="btn" data-golf="replay">Watch shot</button>`;
    if (result === 'round') {
      const par = course.holes.reduce((sum,level)=>sum+level.par,0);
      const total = round.scores.reduce((sum,score)=>sum+score,0);
      overlayPanel.innerHTML = `<h3>${arcadeOnline.escape(course.name)} complete</h3><p>${total} strokes · Par ${par}</p>
        <ol class="golf-scorecard">${round.scores.map((score,i)=>`<li>Hole ${i+1}<b>${score}</b></li>`).join('')}</ol>
        <button class="btn big" data-golf="start" data-course="${round.id}">Play again</button><button class="btn" data-golf="replay">Watch shot</button><button class="btn" data-golf="courses">${custom?'Back to editor':'Choose course'}</button>`;
    }
  }

  function shoot() {
    if (!course || rolling || paused || result || replay) return;
    shotStart = {x:ball.x,y:ball.y};
    if (verified) {
      if (tick > 864000) {
        message = 'This turn took too long. Return to the scorecard and start it again.';
        update();
        return;
      }
      const quantized = Math.round(Math.atan2(Math.sin(angle),Math.cos(angle))*1000000);
      verifiedInputs.push([tick,quantized,power]);
      ball = golfPhysics.launch(ball.x,ball.y,quantized/1000000,power);
    } else {
      ball = golfPhysics.launch(ball.x,ball.y,angle,power);
    }
    shotFrames = [[ball.x,ball.y,time]];
    samples = 0;
    rolling = true;
    strokes++;
    message = '';
    update();
    sfx.paddle();
  }

  function finishShot(outcome) {
    rolling = false;
    shotFrames.push([ball.x,ball.y,time]);
    latestReplay = {version:1,course:round.id,hole:round.index,frames:shotFrames};
    if (outcome === 'water') {
      ball = {...shotStart,vx:0,vy:0};
      strokes++;
      message = 'Water hazard. One penalty stroke.';
    }
    if (outcome === 'hole') {
      round.scores.push(strokes);
      result = online ? 'online' : round.index === course.holes.length-1 ? 'round' : 'hole';
      sfx.match();
      if (result === 'round' && !custom) {
        const total = round.scores.reduce((sum,score)=>sum+score,0);
        if (!saved.bests[round.id] || total < saved.bests[round.id]) {
          saved.bests[round.id] = total;
          const prior = store.d.best['golf-courses'];
          store.d.best['golf-courses'] = prior ? Math.min(prior,total) : total;
          store.save();
        }
      }
    }
    if (online && strokes>=12) result='online';
    update();
    if (result) overlayPanel.querySelector('button').focus({preventScroll:true});
  }

  function rect(box,color) {
    ctx.fillStyle = color;
    ctx.fillRect(...box.slice(0,4));
  }

  function drawPreview() {
    if (rolling || result || paused) return;
    const preview = golfPhysics.launch(ball.x,ball.y,angle,power);
    let impact;
    ctx.fillStyle = '#f3fdffcf';
    for (let step=1; step<=100; step++) {
      impact = golfPhysics.step(preview,hole,fixedStep,time+step*fixedStep);
      if (step%7===0) {
        ctx.beginPath();
        ctx.arc(preview.x,preview.y,.036,0,Math.PI*2);
        ctx.fill();
      }
      if (impact!=='moving') break;
    }
    if (impact === 'water') {
      ctx.strokeStyle = '#ffb9ad';
      ctx.lineWidth = .045;
      ctx.beginPath();
      ctx.arc(preview.x,preview.y,.21,0,Math.PI*2);
      ctx.stroke();
    }
  }

  function startReplay() {
    const record = latestReplay || saved.replay;
    if (!record || rolling) return;
    replay = {position:0,playing:true,record};
    replayTimeline.max = record.frames.length-1;
    replayTimeline.value = '0';
    select('[data-golf=replay-toggle]').textContent = 'Pause replay';
    update();
    select('[data-golf=replay-toggle]').focus();
  }

  function draw() {
    const point = replay?.record.frames[Math.min(replay.record.frames.length-1,Math.floor(replay.position))];
    const viewBall = point ? {x:point[0],y:point[1]} : ball;
    const viewTime = point ? point[2] : time;
    const [background,rail,turf,accent,sand] = course.colors;
    const centerX = zoom === 1 ? 9 : Math.max(9/zoom,Math.min(18-9/zoom,viewBall.x));
    const centerY = zoom === 1 ? 6 : Math.max(6/zoom,Math.min(12-6/zoom,viewBall.y));
    viewport = {x:9-centerX*zoom,y:6-centerY*zoom,z:zoom};
    ctx.setTransform(scale,0,0,scale,0,0);
    rect([0,0,18,12],background);
    ctx.translate(viewport.x,viewport.y);
    ctx.scale(zoom,zoom);
    rect([.76,.76,16.48,10.48],rail);
    rect([1,1,16,10],turf);
    for (let y=1;y<11;y+=2) rect([1,y,16,1],'#fff1');
    ctx.strokeStyle = '#ffffff30';
    ctx.lineWidth = .024;
    ctx.strokeRect(1.18,1.18,15.64,9.64);
    for (const area of hole.sand || []) {
      rect(area,sand);
      const [x,y,w,h] = area;
      for (let i=0;i<Math.floor(w*h*3);i++) {
        rect([x+(i*.618)%1*w,y+(i*.37)%1*h,.045,.03],'#402a3a31');
      }
    }
    for (const area of hole.water || []) {
      const [x,y,w,h] = area;
      rect(area,'#125274');
      for (let d=.5;d<h;d+=.6) rect([x+.12,y+d,w-.24,.036],'#78ccea62');
    }
    for (const bridge of hole.bridges || []) {
      const deck = golfPhysics.bridgeAt(bridge,viewTime);
      rect(deck,'#b78c55');
      for (let d=.25;d<deck[3];d+=.25) rect([deck[0],deck[1]+d,deck[2],.026],'#48352488');
    }
    for (const [x,y,w,h,dx,dy] of hole.ramps || []) {
      rect([x,y,w,h],'#fff2');
      ctx.fillStyle = accent;
      ctx.font = '.38px system-ui';
      ctx.textAlign = 'center';
      ctx.fillText(dx>0?'→':dx<0?'←':dy>0?'↓':'↑',x+w/2,y+h/2);
    }
    for (const [x,y,w,h] of hole.walls) {
      rect([x+.08,y+.1,w,h],'#0c152184');
      rect([x,y,w,h],rail);
      rect([x+.07,y+.07,w-.14,.07],accent);
    }
    for (const [x,y,length,rotation] of hole.spinners || []) {
      ctx.save();
      ctx.translate(x,y);
      ctx.rotate(viewTime*rotation);
      rect([-length,-.11,length*2,.22],accent);
      rect([-.16,-.16,.32,.32],rail);
      ctx.restore();
    }
    const [cupX,cupY] = hole.cup;
    ctx.beginPath();
    ctx.arc(cupX,cupY,.25,0,Math.PI*2);
    ctx.fillStyle = '#071c26';
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.lineWidth = .026;
    ctx.stroke();
    rect([cupX,cupY-.84,.035,.8],'#e6efff');
    ctx.fillStyle = accent;
    ctx.beginPath(); ctx.moveTo(cupX,cupY-.84); ctx.lineTo(cupX+.55,cupY-.69); ctx.lineTo(cupX,cupY-.54); ctx.fill();
    if (!replay) drawPreview();
    if (!result || replay) {
      ctx.beginPath();
      ctx.arc(viewBall.x+.04,viewBall.y+.05,golfPhysics.radius,0,Math.PI*2);
      ctx.fillStyle = '#1420369b'; ctx.fill();
      ctx.beginPath();
      ctx.arc(viewBall.x,viewBall.y,golfPhysics.radius,0,Math.PI*2);
      ctx.fillStyle = colors[ballColor.value] || colors.pearl; ctx.fill();
      ctx.beginPath();
      ctx.arc(viewBall.x-.04,viewBall.y-.045,.035,0,Math.PI*2);
      ctx.fillStyle = '#fff'; ctx.fill();
    }
  }

  function advance() {
    if (result === 'hole') {
      round.index++;
      resetHole();
    } else if (result === 'round') choose(round.id);
    else shoot();
  }

  function pause() {
    if (!course || result || replay) return;
    paused = !paused;
    update();
    (paused ? overlayPanel.querySelector('button') : canvas).focus({preventScroll:true});
  }

  function inputFromPad(dt) {
    const pad = [...(navigator.getGamepads?.() || [])].find(Boolean);
    if (!pad || !pad.mapping) return;
    const buttons = pad.buttons;
    const x = pad.axes[0] || 0, y = pad.axes[1] || 0;
    if (!paused && !rolling && !result && !replay) {
      if (Math.hypot(x,y) > arcadeControllerNav.deadzone(.26)) angle = Math.atan2(y,x);
      if (buttons[12]?.pressed && !controller.left) setPower(power+5);
      if (buttons[13]?.pressed && !controller.right) setPower(power-5);
    }
    if (buttons[0]?.pressed && !controller.confirm && dt && !paused && !replay) advance();
    if (buttons[1]?.pressed && !controller.back) {
      if (replay) select('[data-golf=replay-exit]').click(); else pause();
    }
    Object.assign(controller,{confirm:buttons[0]?.pressed,back:buttons[1]?.pressed,left:buttons[12]?.pressed,right:buttons[13]?.pressed});
  }

  function loop(now) {
    frame = 0;
    const elapsed = last ? Math.min((now-last)/1000,.05) : 0;
    last = now;
    inputFromPad(elapsed);
    if (replay?.playing) {
      replay.position = Math.min(replay.record.frames.length-1,replay.position+elapsed*30*Number(select('[data-replay-speed]').value));
      replayTimeline.value = String(Math.floor(replay.position));
      if (replay.position>=replay.record.frames.length-1) {
        replay.playing = false;
        select('[data-golf=replay-toggle]').textContent = 'Play replay';
      }
    }
    if (!paused && !result && !replay) {
      accumulator += elapsed;
      while (accumulator >= fixedStep && !result) {
        if (verified) time = ++tick * fixedStep;
        else time += fixedStep;
        if (rolling) {
          const outcome = golfPhysics.step(ball,hole,fixedStep,time);
          if (++samples%4===0 && shotFrames.length<1500) shotFrames.push([ball.x,ball.y,time]);
          if (outcome !== 'moving') finishShot(outcome);
          else if (verified && tick - verifiedInputs.at(-1)[0] >= 3600) finishShot('stop');
        }
        accumulator -= fixedStep;
      }
    }
    draw();
    if (!frame) frame = requestAnimationFrame(loop);
  }

  function startLoop() {
    if (!document.hidden && !frame) frame = requestAnimationFrame(loop);
  }

  function aim(event) {
    if (rolling || paused || result || replay) return;
    const bounds = canvas.getBoundingClientRect();
    const x = ((event.clientX-bounds.left)*18/bounds.width-viewport.x)/viewport.z;
    const y = ((event.clientY-bounds.top)*12/bounds.height-viewport.y)/viewport.z;
    angle = Math.atan2(y-ball.y,x-ball.x);
  }

  canvas.addEventListener('pointerdown',aim,events);
  canvas.addEventListener('pointermove',event=>{ if (event.buttons || event.pointerType==='mouse') aim(event); },events);
  powerControl.addEventListener('input',()=>setPower(Number(powerControl.value)),events);
  replayTimeline.addEventListener('input',()=>{ if (replay) replay.position = Number(replayTimeline.value); },events);
  ballColor.addEventListener('change',()=>{ saved.color = ballColor.value; store.save(); },events);
  root.addEventListener('click',event=>{
    const button = event.target.closest('[data-golf]');
    if (!button) return;
    const action = button.dataset.golf;
    if (action === 'online') show('golf-online');
    if (action === 'submit-score' && online && !submitting) {
      submitting = true;
      update();
      online.submit(Math.min(12,strokes),verifiedInputs).then(()=>{
        if(!abort.signal.aborted)online.back();
      }).catch(error=>{
        if(!abort.signal.aborted){submitting=false;message=error.message;update();}
      });
    }
    if (action === 'start') choose(Number(button.dataset.course));
    if (action === 'courses') courses();
    if (action === 'putt') shoot();
    if (action === 'pause') pause();
    if (action === 'reset') resetHole();
    if (action === 'next') advance();
    if (action === 'replay') startReplay();
    if (action === 'replay-exit') {
      replay = null;
      update();
      (result ? overlayPanel.querySelector('button') : canvas).focus();
    }
    if (action === 'replay-toggle') {
      if (replay.position>=replay.record.frames.length-1) replay.position=0;
      replay.playing = !replay.playing;
      button.textContent = replay.playing ? 'Pause replay' : 'Play replay';
    }
    if (action === 'replay-restart') {
      replay.position = 0;
      replayTimeline.value = '0';
    }
    if (action === 'replay-save' && !custom) {
      saved.replay = replay.record;
      store.save();
      message = 'Replay saved on this device.';
      update();
    }
    if (action === 'replay-delete') {
      delete saved.replay;
      store.save();
      message = 'Saved replay deleted.';
      update();
    }
    if (action === 'zoom') { zoom = zoom === 1 ? 1.55 : 1; button.textContent = zoom === 1 ? 'Zoom in' : 'Zoom out'; }
  },events);
  document.addEventListener('keydown',event=>{
    if (!course || replay || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === 'Escape') { event.preventDefault(); pause(); return; }
    if (paused || event.target.closest('input,select,button,summary')) return;
    if (event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) advance();
    } else if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(event.key) && !rolling && !result) {
      event.preventDefault();
      if (event.key === 'ArrowLeft') angle -= .045;
      if (event.key === 'ArrowRight') angle += .045;
      if (event.key === 'ArrowUp') setPower(power+2);
      if (event.key === 'ArrowDown') setPower(power-2);
    }
  },events);
  document.addEventListener('visibilitychange',()=>document.hidden ? stop() : course && startLoop(),events);
  if (custom) choose(0); else if (online) choose(online.course); else courses();
  return () => { stop(); abort.abort(); };
}

registerGame({id:'golf-courses',name:'Mini Golf Courses',icon:'⛳',desc:'18 holes · 3 courses',order:3,localOnly:true,
  fmt:value=>value+' strokes',fn:playGolfCourses});
