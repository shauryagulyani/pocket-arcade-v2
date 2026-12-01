// =====================================================================
//  HOOPS — 1-on-1 basketball vs the CPU (first to 11)
// =====================================================================
function hoops(el) {
  const W = 360, H = 300, FLOOR = 262, BALLFLOOR = 257, G = 0.38, RIMY = 128;
  const RIML = 40, RIMR = W - 40, WIN = 11, R = 7;
  const SPEED = [1.9, 2.3, 2.7], STEAL = [0.25, 0.4, 0.55], ERR = [1.5, 1.1, 0.85];
  const keys = {left: false, right: false};
  const crowd = Array.from({length: 90}, () => [Math.random() * W, 14 + Math.random() * 150, Math.random() * 360]);
  let C = colors(), raf = 0, last = 0;
  let state = 'menu', lvl = 1, p, c, ball, ps = 0, cs = 0, pause = 0, nextIn = 'p', msgs = [], shake = 0, over = false, dph = 0;
  let ctx = null, $ps = null, $cs = null, $w = null;

  const mk = (x, face, col) => ({x, y: FLOOR, vx: 0, vy: 0, air: false, face, anim: 0, cool: 0, col, autoDunk: false, planShot: false});
  function inbound(who) {
    p = mk(110, 1, C.accent); c = mk(250, -1, C.bad);
    ball = {x: 0, y: 0, vx: 0, vy: 0, holder: who, noPick: 0, shotBy: null, shotDist: 0, dunk: false, scored: false, prevY: 0, rimCool: 0};
    dph = 0;
  }
  function hud() { if ($ps) { $ps.textContent = ps; $cs.textContent = cs; $w.textContent = best('hoops'); } }
  function newGame() { ps = 0; cs = 0; over = false; msgs = []; shake = 0; pause = 0; inbound('p'); hud(); }

  // ---------- menu ----------
  function stopLoop() { cancelAnimationFrame(raf); }
  function menu() {
    stopLoop(); state = 'menu';
    el.innerHTML = `
      <div class="hud"><span>🏀 Hoops</span><span>Wins <b>${best('hoops')}</b></span></div>
      <div class="panel">
        <p class="blurb">1-on-1 to ${WIN}. Jump, shoot, dunk, steal and block against the CPU.</p>
        <h4>Choose difficulty</h4>
        <div class="diffs">
          <button class="btn big" data-a="start" data-d="0">Rookie</button>
          <button class="btn big" data-a="start" data-d="1">Pro</button>
          <button class="btn big" data-a="start" data-d="2">All-Star</button>
        </div>
        <p class="hint left">← → move · ↑ / W jump<br>
        Space: shoot (best at the top of a jump), dunk when high near the rim, steal on defense<br>
        Tip: press Space on the ground close to the rim for an automatic jump-and-dunk.<br>
        Shots from beyond the line on the floor are worth 3.</p>
      </div>`;
  }
  function onClick(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.dataset.a === 'start') start(+b.dataset.d);
    else if (b.dataset.a === 'menu') menu();
  }
  function start(d) {
    stopLoop(); lvl = d; C = colors();
    el.innerHTML = `
      <div class="hud"><span>You <b id="ps">0</b> – <b id="cs">0</b> CPU</span><span>Wins <b id="w">0</b></span>
      <button class="btn small" data-a="menu">Menu</button></div>
      <canvas width="${W}" height="${H}"></canvas>
      <p class="hint">← → move · ↑ jump · Space shoot / dunk / steal</p>`;
    ctx = el.querySelector('canvas').getContext('2d');
    $ps = el.querySelector('#ps'); $cs = el.querySelector('#cs'); $w = el.querySelector('#w');
    state = 'play'; newGame(); last = performance.now();
    raf = requestAnimationFrame(frame);
  }

  // ---------- actions ----------
  const hand = pl => ({x: pl.x + pl.face * 11, y: pl.y - (pl.air ? 50 : 32)});
  const rimOf = who => who === 'p' ? RIMR : RIML;
  function jump(pl, v) { if (!pl.air) { pl.vy = -v; pl.air = true; } }
  function shoot(pl, who) {
    const h = hand(pl), tx = rimOf(who), dist = Math.abs(tx - pl.x), def = who === 'p' ? c : p;
    let err = 3 + dist * 0.05;
    if (!pl.air) err *= 1.9; else err *= 0.35 + Math.min(1, Math.abs(pl.vy) / 6) * 0.9;
    if (Math.abs(def.x - pl.x) < 48) err *= def.air ? 2.2 : 1.5;
    if (who === 'c') err *= ERR[lvl];
    const T = clamp(28 + dist * 0.16, 28, 55);
    const aim = tx + (Math.random() * 2 - 1) * err;
    ball.holder = null; ball.x = h.x; ball.y = h.y;
    ball.vx = (aim - h.x) / T;
    ball.vy = (RIMY - 4 - h.y - 0.5 * G * T * T) / T;
    ball.shotBy = who; ball.shotDist = dist; ball.dunk = false; ball.scored = false; ball.noPick = 350;
    sfx.pop();
  }
  function dunk(pl, who) {
    ball.holder = null; ball.x = rimOf(who); ball.y = RIMY - 18; ball.prevY = ball.y;
    ball.vx = 0; ball.vy = 3.5; ball.shotBy = who; ball.shotDist = 0; ball.dunk = true; ball.scored = false; ball.noPick = 500;
  }
  function trySteal(pl, who, prob) {
    if (pl.cool > 0) return;
    pl.cool = 700;
    const op = who === 'p' ? c : p, opId = who === 'p' ? 'c' : 'p';
    if (ball.holder !== opId) return;
    if (Math.abs(op.x - pl.x) < 36 && Math.abs(op.y - pl.y) < 34) {
      if (Math.random() < prob) {
        ball.holder = who; ball.noPick = 0; sfx.pop();
        msgs.push({t: 900, text: 'STEAL!', who});
      } else sfx.flip();
    }
  }
  function act() {
    if (over || pause > 0) return;
    if (ball.holder === 'p') {
      const d = Math.abs(RIMR - p.x);
      if (p.air) { if (d < 46 && p.y < RIMY + 72) dunk(p, 'p'); else shoot(p, 'p'); }
      else if (d < 85) { jump(p, 8.6); p.autoDunk = true; }
      else shoot(p, 'p');
    } else if (ball.holder === 'c') trySteal(p, 'p', 0.55);
  }
  function autoDunk(pl, who, k) {
    if (!pl.autoDunk) return;
    if (ball.holder !== who || !pl.air) { pl.autoDunk = false; return; }
    const rx = rimOf(who), d = Math.abs(rx - pl.x);
    if (d > 14) pl.x += Math.sign(rx - pl.x) * 1.8 * k;
    if (d < 46 && pl.y < RIMY + 72) { dunk(pl, who); pl.autoDunk = false; }
    else if (pl.vy > 2) pl.autoDunk = false;
  }
  function made(who) {
    const pts = ball.dunk ? 2 : (ball.shotDist > 112 ? 3 : 2);
    ball.scored = true;
    if (who === 'p') ps += pts; else cs += pts;
    msgs.push({t: 1100, text: ball.dunk ? 'SLAM DUNK!' : pts === 3 ? 'THREE!' : 'BUCKET!', who});
    if (ball.dunk) { shake = 0.35; sfx.hit(); }
    if (who === 'p') sfx.match(); else sfx.flip();
    nextIn = who === 'p' ? 'c' : 'p';
    pause = 1100; hud();
    if (ps >= WIN || cs >= WIN) {
      over = true;
      if (ps > cs) { arcadeWallet.complete('hoops'); store.d.best.hoops = best('hoops') + 1; arcadeRanks.increment('hoops',1,store.d.best.hoops); store.save(); hud(); setTimeout(sfx.win, 300); }
      else setTimeout(sfx.over, 300);
    }
  }

  // ---------- CPU ----------
  function cpuAI() {
    const sp = SPEED[lvl];
    let want = 0;
    if (ball.holder === 'c') {
      const d = Math.abs(c.x - RIML);
      if (d > 62) want = -1; else if (d < 40) want = 1;
      if (!c.air) {
        const pressure = Math.abs(p.x - c.x) < 50;
        if (d < 80 && Math.random() < 0.025 + 0.012 * lvl) { jump(c, 8.6); c.autoDunk = true; }
        else if (d >= 80 && d < 160 && Math.random() < 0.01 + 0.005 * lvl + (pressure ? 0.015 : 0)) { jump(c, 8.2); c.planShot = true; }
      } else if (c.planShot && c.vy > -2) { shoot(c, 'c'); c.planShot = false; }
    } else if (ball.holder === 'p') {
      const tx = p.x + 40;
      if (Math.abs(tx - c.x) > 10) want = Math.sign(tx - c.x);
      if (Math.abs(c.x - p.x) < 36 && c.cool <= 0 && Math.random() < 0.06 + 0.03 * lvl) trySteal(c, 'c', STEAL[lvl]);
      if (p.air && !c.air && Math.abs(c.x - p.x) < 70 && Math.random() < 0.05 + 0.03 * lvl) jump(c, 8.2);
    } else {
      if (Math.abs(ball.x - c.x) > 6) want = Math.sign(ball.x - c.x);
      if (!c.air && ball.y < FLOOR - 60 && Math.abs(ball.x - c.x) < 45 && Math.random() < 0.1) jump(c, 8.2);
    }
    c.vx = want * sp * (ball.holder === 'p' ? 0.92 : 1);
  }

  // ---------- physics ----------
  function phys(pl, k) {
    pl.x = clamp(pl.x + pl.vx * k, 12, W - 12);
    if (pl.air) {
      pl.vy += G * k; pl.y += pl.vy * k;
      if (pl.y >= FLOOR) { pl.y = FLOOR; pl.vy = 0; pl.air = false; pl.autoDunk = false; pl.planShot = false; }
    }
    if (pl.vx > 0.1) pl.face = 1; else if (pl.vx < -0.1) pl.face = -1;
    pl.anim += Math.abs(pl.vx) * k * 0.25;
  }
  function ballUpdate(k, dt, live) {
    if (ball.holder) {
      const h = ball.holder === 'p' ? p : c;
      ball.x = h.x + h.face * 10;
      if (h.air) ball.y = h.y - 48;
      else { dph += dt * 0.012 * (Math.abs(h.vx) > 0.1 ? 1.4 : 1); ball.y = h.y - 8 - Math.abs(Math.sin(dph)) * 24; }
      ball.vx = 0; ball.vy = 0; ball.prevY = ball.y;
      return;
    }
    ball.prevY = ball.y;
    ball.vy += G * k; ball.x += ball.vx * k; ball.y += ball.vy * k;
    if (ball.y > BALLFLOOR) {
      ball.y = BALLFLOOR;
      if (Math.abs(ball.vy) > 2.5) sfx.move();
      ball.vy = -ball.vy * 0.62; ball.vx *= 0.88; ball.shotBy = null;
      if (Math.abs(ball.vy) < 1.2) ball.vy = 0;
    }
    if (ball.x < R) { ball.x = R; ball.vx = Math.abs(ball.vx) * 0.6; }
    if (ball.x > W - R) { ball.x = W - R; ball.vx = -Math.abs(ball.vx) * 0.6; }
    // backboards
    if (ball.x + R > W - 10 && ball.y > 70 && ball.y < 146) { ball.x = W - 10 - R; ball.vx = -Math.abs(ball.vx) * 0.6; }
    if (ball.x - R < 10 && ball.y > 70 && ball.y < 146) { ball.x = 10 + R; ball.vx = Math.abs(ball.vx) * 0.6; }
    if (!live) return;
    // rim edges
    if (ball.rimCool <= 0 && !ball.dunk) {
      for (const rx of [RIML, RIMR]) for (const e of [rx - 14, rx + 14]) {
        if (Math.hypot(ball.x - e, ball.y - RIMY) < 6.5) {
          const dir = ball.x > e ? 1 : -1;
          ball.vx = dir * (0.8 + Math.random() * 1.4) + ball.vx * 0.25;
          ball.vy = -Math.abs(ball.vy) * 0.5 - 0.5;
          ball.rimCool = 150; sfx.flip();
        }
      }
    }
    // scoring
    if (!ball.scored && ball.prevY < RIMY && ball.y >= RIMY && ball.vy > 0) {
      if (Math.abs(ball.x - RIMR) < 9) made('p');
      else if (Math.abs(ball.x - RIML) < 9) made('c');
    }
    // blocks
    if (ball.shotBy && !ball.dunk && !ball.scored) {
      const d = ball.shotBy === 'p' ? c : p;
      if (d.air && Math.hypot(ball.x - d.x, ball.y - (d.y - 50)) < 20) {
        const blocker = ball.shotBy === 'p' ? 'c' : 'p';
        ball.vx = (d.x < ball.x ? 1 : -1) * 3; ball.vy = -3; ball.shotBy = null; ball.noPick = 200;
        msgs.push({t: 900, text: 'BLOCKED!', who: blocker}); sfx.hit();
      }
    }
    // pick up loose ball
    if (ball.noPick <= 0 && !ball.scored) {
      const dp = Math.hypot(ball.x - p.x, ball.y - (p.y - 22)), dc = Math.hypot(ball.x - c.x, ball.y - (c.y - 22));
      if (Math.min(dp, dc) < 24) { ball.holder = dp <= dc ? 'p' : 'c'; ball.shotBy = null; ball.dunk = false; sfx.flip(); }
    }
  }
  function update(dt) {
    const k = dt / 16.667;
    ball.noPick -= dt; ball.rimCool -= dt;
    shake = Math.max(0, shake - dt / 1000);
    msgs.forEach(m => { m.t -= dt; }); msgs = msgs.filter(m => m.t > 0);
    if (over) { ballUpdate(k, dt, false); return; }
    if (pause > 0) {
      pause -= dt; p.vx = 0; c.vx = 0; phys(p, k); phys(c, k); ballUpdate(k, dt, false);
      if (pause <= 0) inbound(nextIn);
      return;
    }
    p.cool -= dt; c.cool -= dt;
    p.vx = ((keys.right ? 1 : 0) - (keys.left ? 1 : 0)) * 2.6;
    cpuAI();
    autoDunk(p, 'p', k); autoDunk(c, 'c', k);
    phys(p, k); phys(c, k);
    ballUpdate(k, dt, true);
  }

  // ---------- drawing ----------
  function person(pl) {
    const x = pl.x, y = pl.y, f = pl.face;
    ctx.fillStyle = 'rgba(0,0,0,.28)';
    ctx.beginPath(); ctx.ellipse(x, FLOOR + 5, 12 * (1 - (FLOOR - y) / 260), 3, 0, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#1a1a24'; ctx.lineWidth = 4; ctx.lineCap = 'round';
    const sw = pl.air ? 0 : Math.sin(pl.anim) * 6;
    ctx.beginPath();
    if (pl.air) { ctx.moveTo(x, y - 18); ctx.lineTo(x - 5, y - 2); ctx.moveTo(x, y - 18); ctx.lineTo(x + 6 * f, y - 6); }
    else { ctx.moveTo(x, y - 18); ctx.lineTo(x + sw, y); ctx.moveTo(x, y - 18); ctx.lineTo(x - sw, y); }
    ctx.stroke();
    ctx.fillStyle = pl.col; ctx.fillRect(x - 8, y - 36, 16, 20);
    ctx.fillStyle = '#f1c27d'; ctx.beginPath(); ctx.arc(x, y - 43, 6.5, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#f1c27d'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.moveTo(x, y - 32);
    const holding = (ball.holder === 'p' && pl === p) || (ball.holder === 'c' && pl === c);
    if (holding) { ctx.lineTo(ball.x, ball.y); }
    else if (pl.air) { ctx.lineTo(x + 7 * f, y - 56); }
    else { ctx.lineTo(x + 9 * f, y - 20 + sw * 0.4); }
    ctx.stroke();
  }
  function hoopDraw(rx, side) {
    const bx = side > 0 ? W - 10 : 10;
    ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.fillRect(bx - 2, 70, 4, 76);
    ctx.fillStyle = '#555'; ctx.fillRect(side > 0 ? W - 6 : 2, 142, 4, FLOOR - 142);
    ctx.strokeStyle = '#888'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(bx, 134); ctx.lineTo(rx + side * 14, RIMY); ctx.stroke();
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < 5; i++) { ctx.moveTo(rx - 14 + i * 7, RIMY); ctx.lineTo(rx - 9 + i * 4.5, RIMY + 22); }
    ctx.moveTo(rx - 12, RIMY + 10); ctx.lineTo(rx + 12, RIMY + 10);
    ctx.stroke();
    ctx.strokeStyle = '#ff6a2a'; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(rx - 14, RIMY); ctx.lineTo(rx + 14, RIMY); ctx.stroke();
  }
  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * 8 * shake * 3, (Math.random() - 0.5) * 6 * shake * 3);
    const wall = ctx.createLinearGradient(0, 0, 0, FLOOR);
    wall.addColorStop(0, '#1a1840'); wall.addColorStop(1, '#34306b');
    ctx.fillStyle = wall; ctx.fillRect(-10, -10, W + 20, FLOOR + 10);
    crowd.forEach(([x, y, hue]) => { ctx.fillStyle = 'hsl(' + hue + ',55%,55%)'; ctx.fillRect(x, y, 5, 7); });
    const fl = ctx.createLinearGradient(0, FLOOR, 0, H);
    fl.addColorStop(0, '#d09a5b'); fl.addColorStop(1, '#a8672d');
    ctx.fillStyle = fl; ctx.fillRect(-10, FLOOR, W + 20, H - FLOOR + 10);
    ctx.fillStyle = 'rgba(255,255,255,.12)';
    ctx.fillRect(0, FLOOR + 6, 90, H - FLOOR - 10); ctx.fillRect(W - 90, FLOOR + 6, 90, H - FLOOR - 10);
    ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, FLOOR); ctx.lineTo(W, FLOOR);
    ctx.moveTo(W / 2, FLOOR); ctx.lineTo(W / 2, H);
    ctx.moveTo(RIML + 112, FLOOR); ctx.lineTo(RIML + 112, H);
    ctx.moveTo(RIMR - 112, FLOOR); ctx.lineTo(RIMR - 112, H);
    ctx.stroke();
    hoopDraw(RIML, -1); hoopDraw(RIMR, 1);
    person(c); person(p);
    // ball
    ctx.fillStyle = '#e8742a'; ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3a1a08'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2);
    ctx.moveTo(ball.x - R, ball.y); ctx.lineTo(ball.x + R, ball.y);
    ctx.moveTo(ball.x, ball.y - R); ctx.lineTo(ball.x, ball.y + R); ctx.stroke();
    // popups
    msgs.forEach(m => {
      ctx.globalAlpha = Math.min(1, m.t / 400);
      ctx.fillStyle = m.who === 'p' ? C.good : C.bad; ctx.textAlign = 'center';
      ctx.font = 'bold 26px system-ui'; ctx.fillText(m.text, W / 2, 60 - (1100 - Math.min(m.t, 1100)) * 0.01);
      ctx.globalAlpha = 1;
    });
    ctx.restore();
    if (over) overlay(ctx, W, H, ps > cs ? 'You win!' : 'CPU wins', ps + ' – ' + cs + ' · Space to play again');
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.max(0, Math.min(t - last, 50)); last = t;
    if (state === 'play') update(dt);
    draw();
  }

  // ---------- input ----------
  const kd = e => {
    if (e.ctrlKey || e.metaKey || e.altKey || state === 'menu') return;
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a') { keys.left = true; e.preventDefault(); }
    else if (k === 'ArrowRight' || k === 'd') { keys.right = true; e.preventDefault(); }
    else if (k === 'ArrowUp' || k === 'w') { e.preventDefault(); if (!over && !(pause > 0)) jump(p, 8.2); }
    else if (k === ' ' || k === 'j' || k === 'k') { e.preventDefault(); if (over) newGame(); else act(); }
  };
  const ku = e => {
    const k = e.key;
    if (k === 'ArrowLeft' || k === 'a') keys.left = false;
    else if (k === 'ArrowRight' || k === 'd') keys.right = false;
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

registerGame({id:'hoops', name:'Hoops', icon:'🏀', desc:'1-on-1 vs CPU', order:2, fmt:v => v + ' wins', fn: hoops});
