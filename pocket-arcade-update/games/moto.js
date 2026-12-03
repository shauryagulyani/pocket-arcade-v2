// =====================================================================
//  MOTO RUSH — fictional obstacle course (Endless + 10 levels)
// =====================================================================
function moto(el) {
  const W = 360, H = 440, HY = 170, HALF = 330, Z0 = 8, ZMAX = 140;
  const LANES = [-0.75, -0.25, 0.25, 0.75];
  const CAR_HALF = 0.18, BIKE_HALF = 0.06;
  const CAR_COLORS = ['#e63946', '#f4a261', '#2a9d8f', '#457b9d', '#e9c46a', '#9b5de5', '#f1faee', '#ff7aa2'];
  const MOUNT = [22, 12, 34, 18, 40, 14, 28, 10, 36, 20, 8, 30];
  const keys = {left: false, right: false, up: false, down: false};
  let C = colors(), raf = 0, last = 0, engine = null;
  let paint='#59e3ce', weather='sunset';
  let state = 'menu', mode = 'endless', level = 1, g = null, ctx = null, $s = null, $b = null;

  const diff = n => ({
    every: Math.max(9, 34 - n * 2.4),
    curvAmp: Math.min(1, 0.3 + n * 0.07),
    vmin: 45,
    vmax: Math.min(120, 75 + n * 4),
  });
  const nowLevel = () => mode === 'levels' ? level : Math.min(12, 1 + Math.floor(g.pos / 800));

  // ---------- engine sound ----------
  function startEngine() {
    stopEngine();
    try {
      const a = audio(); if (!a) return;
      const o = a.createOscillator(), f = a.createBiquadFilter(), gn = a.createGain();
      o.type = 'triangle'; f.type = 'lowpass'; f.frequency.value = 420; gn.gain.value = 0.03;
      o.connect(f); f.connect(gn); gn.connect(a.destination); o.start();
      engine = {o, gn};
    } catch (e) { engine = null; }
  }
  function stopEngine() { if (engine) { try { engine.o.stop(); } catch (e) {} engine = null; } }
  function stopLoop() { cancelAnimationFrame(raf); stopEngine(); }

  // ---------- menu ----------
  function menu() {
    stopLoop(); state = 'menu';
    const unlocked = store.d.saves.motoLevel || 1;
    el.innerHTML = `
      <div class="hud"><span>🏍️ Moto Rush</span><span>Best <b>${best('moto')}</b></span></div>
      <div class="panel">
        <p class="blurb">Ride a fictional closed course and avoid colourful barriers.</p>
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0"><label>Bike trim <select id="m-paint"><option value="#59e3ce">Mint</option><option value="#ff6b6b">Red</option><option value="#9f8aff">Violet</option></select></label><label>Course look <select id="m-weather"><option value="sunset">Sunset</option><option value="night">Night</option><option value="rain">Rain</option></select></label></div><button class="btn big" data-a="endless">♾️ Endless mode</button>
        <h4>Levels</h4>
        <div class="lvls">${Array.from({length: 10}, (_, i) =>
          `<button class="lvl" data-a="level" data-l="${i + 1}" ${i + 1 > unlocked ? 'disabled' : ''}>${i + 1}</button>`).join('')}</div>
        <p class="hint left">← → steer · ↑ / W accelerate · ↓ / S brake<br>
        Levels: reach the distance goal with 3 lives. Beat a level to unlock the next.<br>
        Endless: one crash ends the run, barriers become more frequent the further you go.</p>
      </div>`;
  }
  function onClick(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    const a = b.dataset.a; if(el.querySelector('#m-paint'))paint=el.querySelector('#m-paint').value; if(el.querySelector('#m-weather'))weather=el.querySelector('#m-weather').value;
    if (a === 'endless') start('endless', 1);
    else if (a === 'level') start('levels', +b.dataset.l);
    else if (a === 'menu') menu();
  }

  // ---------- run ----------
  function start(m, lvl) {
    stopLoop();
    mode = m; level = lvl || 1;
    el.innerHTML = `
      <div class="hud"><span>Score <b id="s">0</b></span><span>Best <b id="b">${best('moto')}</b></span>
      <button class="btn small" data-a="menu">Menu</button></div>
      <canvas width="${W}" height="${H}"></canvas>
      <p class="hint">← → steer · ↑ boost · ↓ brake · avoid barriers</p>`;
    ctx = el.querySelector('canvas').getContext('2d');
    $s = el.querySelector('#s'); $b = el.querySelector('#b');
    C = colors();
    g = {pos: 0, v: 0, px: 0, sv: 0, cars: [], bonus: 0, combo: 0, comboT: 0, lives: m === 'levels' ? 3 : 1,
         inv: 0, shake: 0, flash: 0, curv: 0, curvTarget: 0, curvTimer: 1, spawnAcc: 0, bgx: 0,
         tag: '', tagT: 0, score: 0, goal: 600 + level * 350};
    state = 'play'; last = performance.now();
    startEngine();
    raf = requestAnimationFrame(frame);
  }
  function spawn(d) {
    const i = Math.floor(Math.random() * 4);
    const near = g.cars.filter(c => Math.abs(c.z - ZMAX) < 30);
    if (near.length >= 2 || near.some(c => c.lane === LANES[i])) return;
    const sp = d.vmax - i * (d.vmax - d.vmin) / 3 + (Math.random() * 10 - 5);
    g.cars.push({lane: LANES[i], z: ZMAX, v: 0, col: CAR_COLORS[Math.floor(Math.random() * CAR_COLORS.length)], passed: false, dead: false});
  }
  function closePass() {
    g.combo = g.comboT > 0 ? g.combo + 1 : 1; g.comboT = 2.5;
    g.bonus += 25 * g.combo;
    g.tag = g.combo > 1 ? 'CLOSE CALL x' + g.combo : 'CLOSE CALL!'; g.tagT = 1.1;
    sfx.score();
  }
  function crash() {
    sfx.hit(); g.shake = 0.5; g.flash = 0.45; g.combo = 0;
    g.lives--;
    if (g.lives <= 0) {
      state = 'over'; stopEngine(); setTimeout(sfx.over, 200);
      if (mode === 'endless' && submit('moto', g.score)) $b.textContent = g.score;
    } else { g.inv = 2; g.v = Math.min(g.v, 40); }
  }
  function levelClear() {
    state = 'levelDone'; arcadeWallet.complete('moto'); stopEngine(); sfx.win();
    const next = Math.min(10, level + 1);
    if ((store.d.saves.motoLevel || 1) < next) { store.d.saves.motoLevel = next; store.save(); }
  }
  function update(dt) {
    const d = diff(nowLevel());
    const target = keys.up ? 240 : keys.down ? 25 : 105;
    const acc = target > g.v ? (keys.up ? 80 : 40) : (keys.down ? 140 : 30);
    g.v += clamp(target - g.v, -acc * dt, acc * dt);
    const ms = g.v / 3.6;
    g.pos += ms * dt;

    const want = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
    g.sv += (want * 1.7 - g.sv) * Math.min(1, dt * 9);
    g.px += g.sv * dt * (0.55 + 0.45 * Math.min(1, g.v / 120));
    g.curvTimer -= dt;
    if (g.curvTimer <= 0) { g.curvTarget = (Math.random() * 2 - 1) * d.curvAmp; g.curvTimer = 2 + Math.random() * 4; }
    g.curv += (g.curvTarget - g.curv) * Math.min(1, dt * 0.6);
    g.px -= g.curv * g.v * dt * 0.0011;
    g.px = clamp(g.px, -0.93, 0.93);
    g.bgx += g.curv * g.v * dt * 0.15;

    g.spawnAcc += ms * dt;
    if (g.spawnAcc >= d.every) { g.spawnAcc = 0; spawn(d); }
    for (const c of g.cars) c.z -= (g.v - c.v) / 3.6 * dt;

    const lim = CAR_HALF + BIKE_HALF;
    for (const c of g.cars) {
      const dx = Math.abs(c.lane - g.px);
      if (!c.dead && g.inv <= 0 && c.z < 4 && c.z > -4 && dx < lim) { c.dead = true; crash(); if (state !== 'play') break; }
      if (!c.passed && c.z < -4) {
        c.passed = true;
        
      }
    }
    g.cars = g.cars.filter(c => !c.dead && c.z > -8 && c.z < ZMAX + 80);

    g.comboT -= dt; if (g.comboT <= 0) g.combo = 0;
    g.tagT -= dt; g.inv -= dt; g.shake -= dt; g.flash -= dt;
    const previousScore=g.score;g.score = Math.floor(g.pos) + g.bonus; if(mode==='endless'&&Math.floor(g.score/500)>Math.floor(previousScore/500))arcadeWallet.complete('moto',40*(Math.floor(g.score/500)-Math.floor(previousScore/500)));
    $s.textContent = g.score;
    if (engine) { try { engine.o.frequency.value = 48 + g.v * 0.65; engine.gn.gain.value = store.d.settings.sound===false?0:0.018+g.v*.00005; } catch (e) {} }
    if (state === 'play' && mode === 'levels' && g.pos >= g.goal) levelClear();
  }

  // ---------- drawing ----------
  function drawCar(c) {
    const t = Z0 / (c.z + Z0); if (t > 1.5 || t < 0.04) return;
    const half = t * HALF, y = HY + t * (H - HY), shift = g.curv * (1-t)*(1-t)*110;
    const x = W/2 + shift - g.px*half + c.lane*half, w = CAR_HALF*2*half, h=w*.55;
    ctx.fillStyle=c.col; ctx.fillRect(x-w/2,y-h,w,h);
    ctx.fillStyle='#fff'; ctx.fillRect(x-w/2,y-h*.7,w,h*.18);
  }
  function drawPost(zr, side) {
    const t = Z0 / (zr + Z0);
    if (t > 1.5 || t < 0.04) return;
    const half = t * HALF, y = HY + t * (H - HY);
    const shift = g.curv * (1 - t) * (1 - t) * 110;
    const x = W / 2 + shift - g.px * half + side * 1.28 * half;
    const pw = Math.max(1, half * 0.035), ph = half * 0.6;
    ctx.fillStyle = '#d8d8e0'; ctx.fillRect(x - pw / 2, y - ph, pw, ph);
    ctx.fillStyle = '#ffd24a'; ctx.fillRect(x - pw, y - ph, pw * 2, Math.max(2, pw * 1.5));
  }
  function cockpit() {
    const lean = g.sv * 0.08;
    ctx.save();
    if (g.inv > 0 && Math.floor(g.inv * 10) % 2) ctx.globalAlpha = 0.45;
    ctx.translate(W / 2, H); ctx.rotate(lean);
    ctx.strokeStyle = '#0b0b10'; ctx.lineWidth = 12; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-190, -26); ctx.lineTo(-118, -54); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(190, -26); ctx.lineTo(118, -54); ctx.stroke();
    ctx.fillStyle = '#2a2a33';
    ctx.beginPath(); ctx.arc(-168, -33, 14, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(168, -33, 14, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#14141c';
    ctx.beginPath(); ctx.moveTo(-150, 0); ctx.lineTo(-120, -50); ctx.quadraticCurveTo(0, -78, 120, -50); ctx.lineTo(150, 0); ctx.closePath(); ctx.fill();
    ctx.strokeStyle = paint; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(-120, -50); ctx.quadraticCurveTo(0, -78, 120, -50); ctx.stroke();
    ctx.fillStyle = '#1b1b26';
    ctx.beginPath(); ctx.ellipse(-130, -84, 22, 13, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(130, -84, 22, 13, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#35466b';
    ctx.beginPath(); ctx.ellipse(-130, -84, 16, 8, -0.2, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.ellipse(130, -84, 16, 8, 0.2, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#2d2d3d'; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.arc(0, -22, 30, Math.PI * 0.8, Math.PI * 2.2); ctx.stroke();
    ctx.strokeStyle = '#ff5c4a'; ctx.lineWidth = 2.5;
    const a = Math.PI * 0.8 + (g.v / 240) * Math.PI * 1.4;
    ctx.beginPath(); ctx.moveTo(0, -22); ctx.lineTo(Math.cos(a) * 26, -22 + Math.sin(a) * 26); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 12px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(Math.round(g.v), 0, -4);
    ctx.fillStyle = '#ff5c7c'; ctx.font = '14px system-ui'; ctx.textAlign = 'left';
    ctx.fillText('♥'.repeat(Math.max(0, g.lives)), -92, -26);
    ctx.restore();
  }
  function draw() {
    ctx.save();
    if (g.shake > 0) ctx.translate((Math.random() - .5) * 14 * g.shake, (Math.random() - .5) * 14 * g.shake);
    const sky = ctx.createLinearGradient(0, 0, 0, HY);
    const palette=weather==='night'?['#070c22','#172545','#4c6484']:weather==='rain'?['#1a2938','#536577','#8ca0b0']:['#150d3a','#7a2e6e','#ff9a5c']; sky.addColorStop(0,palette[0]);sky.addColorStop(.65,palette[1]);sky.addColorStop(1,palette[2]);
    ctx.fillStyle = sky; ctx.fillRect(-20, -20, W + 40, HY + 22);
    ctx.fillStyle = weather==='night'?'#d7e8ff':weather==='rain'?'#9caab6':'#ffd27a'; ctx.beginPath(); ctx.arc(250, HY, 30, Math.PI, 0); ctx.fill();
    const off = ((g.bgx % 720) + 720) % 720;
    ctx.fillStyle = '#3a1f5e';
    for (let rep = -1; rep <= 1; rep++) {
      const bx = rep * 720 - off;
      ctx.beginPath(); ctx.moveTo(bx, HY);
      MOUNT.forEach((m, i) => { ctx.lineTo(bx + i * 60 + 30, HY - m - 14); ctx.lineTo(bx + i * 60 + 60, HY - 4); });
      ctx.lineTo(bx + 720, HY); ctx.closePath(); ctx.fill();
    }
    // road
    ctx.fillStyle = '#4a4a52'; ctx.fillRect(-20, HY, W + 40, 6);
    for (let y = HY + 6; y < H + 2; y += 2) {
      const t = (y - HY) / (H - HY), zrel = Z0 / t - Z0;
      const half = t * HALF, shift = g.curv * (1 - t) * (1 - t) * 110;
      const cx = W / 2 + shift - g.px * half;
      const s = Math.floor((g.pos + zrel) / 7) & 1;
      ctx.fillStyle = s ? '#1f6b34' : '#247a3c'; ctx.fillRect(-20, y, W + 40, 2);
      const rw = half * 0.075;
      ctx.fillStyle = s ? '#e0e0e0' : '#d43b3b'; ctx.fillRect(cx - half - rw, y, half * 2 + rw * 2, 2);
      ctx.fillStyle = s ? '#44444c' : '#4d4d56'; ctx.fillRect(cx - half, y, half * 2, 2);
      if ((Math.floor((g.pos + zrel) / 4) & 1) && zrel < 200) {
        const lw = Math.max(1, half * 0.012);
        for (const lx of [-0.5, 0, 0.5]) ctx.fillRect(cx + lx * half - lw / 2, y, lw, 2);
      }
    }
    // roadside posts + cars, far to near
    const items = [];
    const first = Math.ceil(g.pos / 18) * 18 - g.pos;
    for (let zr = first; zr < ZMAX; zr += 18) items.push({z: zr, post: true});
    for (const c of g.cars) if (c.z > -4 && c.z < ZMAX + 40) items.push({z: c.z, car: c});
    items.sort((a, b) => b.z - a.z);
    for (const it of items) {
      if (it.post) { drawPost(it.z, -1); drawPost(it.z, 1); } else drawCar(it.car);
    }
    if(weather==='rain'){ctx.strokeStyle='#cfedff55';ctx.lineWidth=1;for(let i=0;i<42;i++){let x=(i*79+g.pos*2)%W,y=(i*41+g.pos*6)%H;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x-6,y+15);ctx.stroke();}}
    cockpit();
    // in-canvas HUD
    ctx.font = 'bold 13px system-ui'; ctx.fillStyle = '#fff'; ctx.textAlign = 'left';
    ctx.fillText(mode === 'levels' ? 'LEVEL ' + level : 'ENDLESS · LV ' + nowLevel(), 10, 20);
    ctx.textAlign = 'right'; ctx.fillText(Math.floor(g.pos) + ' m', W - 10, 20);
    if (mode === 'levels') {
      ctx.fillStyle = 'rgba(255,255,255,.25)'; ctx.fillRect(10, 28, W - 20, 5);
      ctx.fillStyle = C.good; ctx.fillRect(10, 28, (W - 20) * Math.min(1, g.pos / g.goal), 5);
    }
    if (g.tagT > 0) {
      ctx.globalAlpha = Math.min(1, g.tagT * 2); ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd24a'; ctx.font = 'bold 22px system-ui'; ctx.fillText(g.tag, W / 2, 120);
      ctx.globalAlpha = 1;
    }
    if (g.flash > 0) { ctx.fillStyle = 'rgba(255,0,0,' + (g.flash * 0.9) + ')'; ctx.fillRect(-20, -20, W + 40, H + 40); }
    ctx.restore();
    if (state === 'over') overlay(ctx, W, H, 'Crashed!', mode === 'endless' ? 'Score ' + g.score + ' · Space to retry' : 'Out of lives · Space to retry');
    if (state === 'levelDone') overlay(ctx, W, H, 'Level ' + level + ' clear!', level < 10 ? 'Space for next level' : 'All levels beaten! Space for menu');
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min((t - last) / 1000, 0.05)); last = t;
    if (state === 'play') update(dt);
    draw();
  }

  // ---------- input ----------
  const kd = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || state === 'menu') return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a') { keys.left = true; e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd') { keys.right = true; e.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'w') { keys.up = true; e.preventDefault(); }
    else if (k === 'ArrowDown' || k === 's') { keys.down = true; e.preventDefault(); }
    else if (k === ' ') {
      e.preventDefault();
      if (state === 'over') start(mode, level);
      else if (state === 'levelDone') { if (level < 10) start('levels', level + 1); else menu(); }
    }
  };
  const ku = e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd') keys.right = false;
    else if (k === 'ArrowUp' || k === 'w') keys.up = false;
    else if (k === 'ArrowDown' || k === 's') keys.down = false;
  };
  document.addEventListener('keydown', kd);
  document.addEventListener('keyup', ku);
  el.addEventListener('click', onClick);
  menu();
  return () => {
    stopLoop();
    document.removeEventListener('keydown', kd);
    document.removeEventListener('keyup', ku);
    el.removeEventListener('click', onClick);
  };
}

registerGame({id:'moto', name:'Moto Rush', icon:'🏍️', desc:'Closed course', order:1, fmt:v => v + ' pts', fn: moto});
