function snake(el) {
  el.innerHTML = `
    <div class="hud"><span>Score <b id="s">0</b></span><span>Best <b id="b">0</b></span>
    <button class="btn" id="r">Restart</button></div>
    <canvas width="360" height="360"></canvas>
    <p class="hint">Arrow keys / WASD to move · Space restarts</p>`;
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  const N = 18, S = 20, C = colors();
  const $s = el.querySelector('#s'), $b = el.querySelector('#b');
  let body, dir, queued, food, score, timer, dead;

  function setTimer() { clearInterval(timer); timer = setInterval(tick, Math.max(60, 120 - score * 2)); }
  function reset() {
    body = [{x:9,y:9},{x:8,y:9},{x:7,y:9}];
    dir = {x:1,y:0}; queued = dir; score = 0; dead = false;
    placeFood(); $s.textContent = 0; $b.textContent = best('snake');
    setTimer(); draw();
  }
  function placeFood() {
    do { food = {x: Math.floor(Math.random()*N), y: Math.floor(Math.random()*N)}; }
    while (body.some(p => p.x === food.x && p.y === food.y));
  }
  function tick() {
    dir = queued;
    const h = {x: body[0].x + dir.x, y: body[0].y + dir.y};
    if (h.x < 0 || h.y < 0 || h.x >= N || h.y >= N || body.some(p => p.x === h.x && p.y === h.y)) {
      dead = true; clearInterval(timer); sfx.over();
      if (submit('snake', score)) $b.textContent = score;
      return draw();
    }
    body.unshift(h);
    if (h.x === food.x && h.y === food.y) { score++; if(score%5===0)arcadeWallet.complete('snake'); $s.textContent = score; sfx.eat(); placeFood(); setTimer(); }
    else body.pop();
    draw();
  }
  function draw() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 360, 360);
    ctx.fillStyle = C.bad; ctx.fillRect(food.x*S+2, food.y*S+2, S-4, S-4);
    body.forEach((p, i) => { ctx.fillStyle = i ? C.good : C.text; ctx.fillRect(p.x*S+1, p.y*S+1, S-2, S-2); });
    if (dead) overlay(ctx, 360, 360, 'Game over', 'Press Space or Restart');
  }
  const off = onKeys(e => {
    const m = {ArrowUp:[0,-1],w:[0,-1],ArrowDown:[0,1],s:[0,1],ArrowLeft:[-1,0],a:[-1,0],ArrowRight:[1,0],d:[1,0]}[e.key];
    if (e.key === ' ') { e.preventDefault(); if (dead) reset(); return; }
    if (!m) return;
    e.preventDefault();
    if (m[0] !== -dir.x || m[1] !== -dir.y) queued = {x: m[0], y: m[1]};
  });
  wireRestart(el, reset);
  reset();
  return () => { clearInterval(timer); off(); };
}

// =====================================================================
//  TETRIS
// =====================================================================
function tetris(el) {
  el.innerHTML = `
    <div class="hud"><span>Score <b id="s">0</b></span><span>Lines <b id="l">0</b></span><span>Best <b id="b">0</b></span></div>
    <div class="row">
      <canvas id="c" width="210" height="420"></canvas>
      <div class="side">
        <div class="lbl">Next</div><canvas id="n" width="84" height="84"></canvas>
        <div class="lbl">Level <b id="lv">1</b></div>
        <button class="btn" id="r">Restart</button>
        <p class="hint left">← → move<br>↑ rotate<br>↓ soft drop<br>Space hard drop<br>P pause</p>
      </div>
    </div>`;
  const ctx = el.querySelector('#c').getContext('2d');
  const nctx = el.querySelector('#n').getContext('2d');
  const $s = el.querySelector('#s'), $l = el.querySelector('#l'), $b = el.querySelector('#b'), $lv = el.querySelector('#lv');
  const W = 10, H = 20, S = 21, C = colors();
  const SH = {
    I:[[1,1,1,1]], O:[[1,1],[1,1]], T:[[0,1,0],[1,1,1]], S:[[0,1,1],[1,1,0]],
    Z:[[1,1,0],[0,1,1]], J:[[1,0,0],[1,1,1]], L:[[0,0,1],[1,1,1]],
  };
  const COL = {I:'#4de1ff',O:'#ffd84d',T:'#b86bff',S:'#5cffb0',Z:'#ff5c7c',J:'#5c8bff',L:'#ffa24d'};
  let board, cur, nextK, bag, score, lines, level, dead, paused, acc, last, raf;

  const pull = () => { if (!bag.length) bag = Object.keys(SH).sort(() => Math.random() - .5); return bag.pop(); };
  function hit(m, x, y) {
    for (let r = 0; r < m.length; r++) for (let c = 0; c < m[r].length; c++) if (m[r][c]) {
      const bx = x + c, by = y + r;
      if (bx < 0 || bx >= W || by >= H || (by >= 0 && board[by][bx])) return true;
    }
    return false;
  }
  function spawn(k) {
    const m = SH[k].map(r => r.slice());
    cur = {k, m, x: Math.floor((W - m[0].length) / 2), y: 0};
    if (hit(cur.m, cur.x, cur.y)) {
      dead = true; sfx.over();
      submit('tetris', score); $b.textContent = best('tetris');
    }
  }
  function hud() { $s.textContent = score; $l.textContent = lines; $lv.textContent = level; $b.textContent = Math.max(best('tetris'), 0); }
  function lock() {
    cur.m.forEach((row, r) => row.forEach((v, c) => { if (v && cur.y + r >= 0) board[cur.y + r][cur.x + c] = cur.k; }));
    let n = 0;
    for (let r = H - 1; r >= 0;) {
      if (board[r].every(Boolean)) { board.splice(r, 1); board.unshift(Array(W).fill(null)); n++; } else r--;
    }
    if (n) { const prevLevel=level; lines += n; score += [0,100,300,500,800][n] * level; level = 1 + Math.floor(lines / 10); if(level>prevLevel)arcadeWallet.complete('tetris',30*(level-prevLevel)); sfx.line(); }
    else sfx.pop();
    const k = nextK; nextK = pull(); spawn(k); hud(); drawNext();
  }
  function drop() { if (!hit(cur.m, cur.x, cur.y + 1)) cur.y++; else lock(); }
  function hardDrop() {
    let d = 0;
    while (!hit(cur.m, cur.x, cur.y + 1)) { cur.y++; d++; }
    score += 2 * d; lock();
  }
  function rotate() {
    const m = cur.m[0].map((_, i) => cur.m.map(r => r[i]).reverse());
    for (const dx of [0, -1, 1, -2, 2]) {
      if (!hit(m, cur.x + dx, cur.y)) { cur.m = m; cur.x += dx; sfx.flip(); return; }
    }
  }
  function cell(g, x, y, col, s, a) {
    g.globalAlpha = a == null ? 1 : a; g.fillStyle = col;
    g.fillRect(x * s + 1, y * s + 1, s - 2, s - 2); g.globalAlpha = 1;
  }
  function drawNext() {
    nctx.fillStyle = C.bg; nctx.fillRect(0, 0, 84, 84);
    const m = SH[nextK], ox = (4 - m[0].length) / 2, oy = (4 - m.length) / 2;
    m.forEach((row, r) => row.forEach((v, c) => { if (v) cell(nctx, ox + c, oy + r, COL[nextK], S); }));
  }
  function draw() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, 210, 420);
    board.forEach((row, y) => row.forEach((k, x) => { if (k) cell(ctx, x, y, COL[k], S); }));
    if (!dead) {
      let gy = cur.y; while (!hit(cur.m, cur.x, gy + 1)) gy++;
      cur.m.forEach((row, r) => row.forEach((v, c) => { if (v) cell(ctx, cur.x + c, gy + r, COL[cur.k], S, .2); }));
      cur.m.forEach((row, r) => row.forEach((v, c) => { if (v) cell(ctx, cur.x + c, cur.y + r, COL[cur.k], S); }));
    }
    if (dead) overlay(ctx, 210, 420, 'Game over', 'Space to restart');
    else if (paused) overlay(ctx, 210, 420, 'Paused', 'Press P to resume');
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    if (dead || paused) { last = t; draw(); return; }
    acc += t - last; last = t;
    if (acc >= Math.max(90, 800 - (level - 1) * 65)) { acc = 0; drop(); }
    draw();
  }
  function reset() {
    board = Array.from({length: H}, () => Array(W).fill(null));
    score = 0; lines = 0; level = 1; dead = false; paused = false; acc = 0; bag = [];
    last = performance.now(); nextK = pull(); spawn(pull()); hud(); drawNext();
  }
  const off = onKeys(e => {
    const k = e.key;
    if (k === 'p' || k === 'P') { if (!dead) paused = !paused; return; }
    if (k === ' ') { e.preventDefault(); if (dead) reset(); else if (!paused) hardDrop(); return; }
    if (dead || paused) return;
    if (k === 'ArrowLeft' || k === 'a')  { e.preventDefault(); if (!hit(cur.m, cur.x - 1, cur.y)) cur.x--; }
    else if (k === 'ArrowRight' || k === 'd') { e.preventDefault(); if (!hit(cur.m, cur.x + 1, cur.y)) cur.x++; }
    else if (k === 'ArrowUp' || k === 'w') { e.preventDefault(); rotate(); }
    else if (k === 'ArrowDown' || k === 's') { e.preventDefault(); if (!hit(cur.m, cur.x, cur.y + 1)) { cur.y++; score++; acc = 0; hud(); } }
  });
  wireRestart(el, reset);
  reset();
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); off(); };
}

// =====================================================================
//  FLAPPY
// =====================================================================
function flappy(el) {
  el.innerHTML = `
    <div class="hud"><span>Score <b id="s">0</b></span><span>Best <b id="b">0</b></span>
    <button class="btn" id="r">Restart</button></div>
    <canvas width="360" height="440"></canvas>
    <p class="hint">Space / ↑ / click to flap</p>`;
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  const $s = el.querySelector('#s'), $b = el.querySelector('#b');
  const W = 360, H = 440, G = 50, BX = 90, R = 12, GAP = 130, PW = 56, SPACING = 190, C = colors();
  let by, vy, pipes, score, state, deadAt, raf, last;

  function reset() {
    by = 200; vy = 0; pipes = []; score = 0; state = 'ready'; deadAt = 0;
    $s.textContent = 0; $b.textContent = best('flappy'); last = performance.now();
  }
  function flap() {
    if (state === 'dead') { if (performance.now() - deadAt > 500) reset(); return; }
    if (state === 'ready') state = 'play';
    vy = -6.4; sfx.flap();
  }
  function die() {
    state = 'dead'; deadAt = performance.now(); sfx.hit();
    setTimeout(() => sfx.over(), 150);
    if (submit('flappy', score)) $b.textContent = score;
  }
  function update(k) {
    vy += 0.4 * k; by += vy * k;
    pipes.forEach(p => { p.x -= 2.4 * k; });
    if (!pipes.length || pipes[pipes.length - 1].x < W - SPACING)
      pipes.push({x: W, gy: GAP / 2 + 40 + Math.random() * (H - G - GAP - 80), passed: false});
    pipes = pipes.filter(p => p.x > -PW);
    for (const p of pipes) {
      if (!p.passed && p.x + PW < BX - R) { p.passed = true; score++; if(score%5===0)arcadeWallet.complete('flappy'); $s.textContent = score; sfx.score(); }
      if (BX + R > p.x && BX - R < p.x + PW && (by - R < p.gy - GAP / 2 || by + R > p.gy + GAP / 2)) return die();
    }
    if (by + R > H - G || by - R < 0) die();
  }
  function draw(t) {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    pipes.forEach(p => {
      ctx.fillStyle = C.good;
      ctx.fillRect(p.x, 0, PW, p.gy - GAP / 2);
      ctx.fillRect(p.x, p.gy + GAP / 2, PW, H - G - (p.gy + GAP / 2));
      ctx.fillStyle = 'rgba(0,0,0,.25)';
      ctx.fillRect(p.x + PW - 8, 0, 8, p.gy - GAP / 2);
      ctx.fillRect(p.x + PW - 8, p.gy + GAP / 2, 8, H - G - (p.gy + GAP / 2));
    });
    ctx.fillStyle = C.accent; ctx.fillRect(0, H - G, W, G);
    ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.fillRect(0, H - G, W, 6);
    ctx.save(); ctx.translate(BX, by); ctx.rotate(clamp(vy * 0.06, -0.5, 1.1));
    ctx.fillStyle = '#ffd84d'; ctx.beginPath(); ctx.arc(0, 0, R, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#ff8a3d'; ctx.beginPath(); ctx.moveTo(R - 2, -2); ctx.lineTo(R + 8, 2); ctx.lineTo(R - 2, 6); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(4, -4, 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(5, -4, 2, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
    ctx.fillStyle = C.text; ctx.font = 'bold 36px system-ui'; ctx.textAlign = 'center';
    ctx.fillText(score, W / 2, 56);
    if (state === 'ready') { ctx.font = '15px system-ui'; ctx.fillText('Space / click to start', W / 2, 120); }
    if (state === 'dead') overlay(ctx, W, H, 'Game over', 'Space / click to retry');
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const k = clamp((t - last) / 16.667, 0, 3); last = t;
    if (state === 'ready') by = 200 + Math.sin(t / 250) * 6;
    else if (state === 'play') update(k);
    draw(t);
  }
  const off = onKeys(e => {
    if (e.key === ' ' || e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); flap(); }
  });
  cv.addEventListener('mousedown', flap);
  wireRestart(el, reset);
  reset();
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); off(); };
}

// =====================================================================
//  PONG
// =====================================================================
function pong(el) {
  el.innerHTML = `
    <div class="hud"><span>You <b id="ps">0</b> – <b id="as">0</b> CPU</span><span>Wins <b id="w">0</b></span>
    <button class="btn" id="r">New match</button></div>
    <canvas width="360" height="270"></canvas>
    <p class="hint">↑ ↓ / W S or move the mouse · first to 7 wins</p>`;
  const cv = el.querySelector('canvas'), ctx = cv.getContext('2d');
  const $ps = el.querySelector('#ps'), $as = el.querySelector('#as'), $w = el.querySelector('#w');
  const W = 360, H = 270, PH = 56, PW = 8, PX = 14, R = 6, WIN = 7, C = colors();
  let py, ay, ps, as, ball, up, down, wait, over, raf, last, msg;

  function serve(dir) {
    const a = (Math.random() - .5) * .8;
    ball = {x: W / 2, y: H / 2, vx: Math.cos(a) * 4.2 * dir, vy: Math.sin(a) * 4.2};
    wait = 700;
  }
  function hud() { $ps.textContent = ps; $as.textContent = as; $w.textContent = best('pong'); }
  function reset() {
    py = ay = H / 2 - PH / 2; ps = 0; as = 0; over = false; msg = '';
    serve(Math.random() < .5 ? 1 : -1); hud();
  }
  function bounce(p, dir) {
    const rel = clamp((ball.y - (p + PH / 2)) / (PH / 2), -1, 1);
    const sp = Math.min(Math.hypot(ball.vx, ball.vy) * 1.06, 9), ang = rel * 0.85;
    ball.vx = dir * sp * Math.cos(ang); ball.vy = sp * Math.sin(ang); sfx.paddle();
  }
  function point(playerScored) {
    if (playerScored) { ps++; sfx.score(); serve(1); } else { as++; sfx.hit(); serve(-1); }
    if (ps >= WIN) { over = true; msg = 'You win!'; arcadeWallet.complete('pong'); store.d.best.pong = best('pong') + 1; arcadeRanks.increment('pong',1,store.d.best.pong); store.save(); sfx.win(); }
    else if (as >= WIN) { over = true; msg = 'CPU wins'; sfx.over(); }
    hud();
  }
  function update(dt, k) {
    if (up) py -= 5 * k; if (down) py += 5 * k;
    py = clamp(py, 0, H - PH);
    const target = ball.vx > 0 ? ball.y - PH / 2 : H / 2 - PH / 2, diff = target - ay;
    if (Math.abs(diff) > 4) ay += clamp(diff, -3.3 * k, 3.3 * k);
    ay = clamp(ay, 0, H - PH);
    if (wait > 0) { wait -= dt; return; }
    ball.x += ball.vx * k; ball.y += ball.vy * k;
    if (ball.y < R) { ball.y = R; ball.vy = Math.abs(ball.vy); sfx.pop(); }
    if (ball.y > H - R) { ball.y = H - R; ball.vy = -Math.abs(ball.vy); sfx.pop(); }
    if (ball.vx < 0 && ball.x - R <= PX + PW && ball.x + R >= PX && ball.y >= py - R && ball.y <= py + PH + R) {
      ball.x = PX + PW + R; bounce(py, 1);
    }
    const rx = W - PX - PW;
    if (ball.vx > 0 && ball.x + R >= rx && ball.x - R <= rx + PW && ball.y >= ay - R && ball.y <= ay + PH + R) {
      ball.x = rx - R; bounce(ay, -1);
    }
    if (ball.x < -R) point(false);
    else if (ball.x > W + R) point(true);
  }
  function draw() {
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = 'rgba(128,128,128,.35)';
    for (let y = 6; y < H; y += 22) ctx.fillRect(W / 2 - 1, y, 2, 12);
    ctx.fillStyle = C.accent; ctx.fillRect(PX, py, PW, PH);
    ctx.fillStyle = C.bad;    ctx.fillRect(W - PX - PW, ay, PW, PH);
    ctx.fillStyle = C.text;   ctx.beginPath(); ctx.arc(ball.x, ball.y, R, 0, Math.PI * 2); ctx.fill();
    if (over) overlay(ctx, W, H, msg, 'Space or New match to play again');
  }
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(t - last, 50); last = t;
    if (!over) update(dt, dt / 16.667);
    draw();
  }
  const off = onKeys(e => {
    if (e.key === 'ArrowUp' || e.key === 'w') { e.preventDefault(); up = true; }
    else if (e.key === 'ArrowDown' || e.key === 's') { e.preventDefault(); down = true; }
    else if (e.key === ' ') { e.preventDefault(); if (over) reset(); }
  });
  const keyup = e => {
    if (e.key === 'ArrowUp' || e.key === 'w') up = false;
    if (e.key === 'ArrowDown' || e.key === 's') down = false;
  };
  document.addEventListener('keyup', keyup);
  cv.addEventListener('mousemove', e => {
    const r = cv.getBoundingClientRect();
    py = clamp((e.clientY - r.top) * (H / r.height) - PH / 2, 0, H - PH);
  });
  wireRestart(el, reset);
  up = down = false; reset(); last = performance.now();
  raf = requestAnimationFrame(frame);
  return () => { cancelAnimationFrame(raf); off(); document.removeEventListener('keyup', keyup); };
}

// =====================================================================
//  2048  (progress is saved automatically)
// =====================================================================
function g2048(el) {
  el.innerHTML = `
    <div class="hud"><span>Score <b id="s">0</b></span><span>Best <b id="b">0</b></span>
    <button class="btn" id="r">New game</button></div>
    <div class="board"></div>
    <p class="hint">Arrow keys / WASD to slide · your game is saved</p>`;
  const board = el.querySelector('.board');
  const $s = el.querySelector('#s'), $b = el.querySelector('#b');
  let grid, score, rewardedTile=128;

  function addTile() {
    const free = [];
    grid.forEach((r, i) => r.forEach((v, j) => { if (!v) free.push([i, j]); }));
    if (!free.length) return;
    const [i, j] = free[Math.floor(Math.random() * free.length)];
    grid[i][j] = Math.random() < .9 ? 2 : 4;
  }
  function reset() {
    grid = Array.from({length: 4}, () => [0, 0, 0, 0]); score = 0; rewardedTile=128;
    addTile(); addTile(); render();
  }
  function slideLine(line) {
    const a = line.filter(Boolean), out = [];
    for (let i = 0; i < a.length; i++) {
      if (a[i] === a[i + 1]) { out.push(a[i] * 2); score += a[i] * 2; i++; } else out.push(a[i]);
    }
    while (out.length < 4) out.push(0);
    return out;
  }
  function coords(d, i) {
    const k = [0, 1, 2, 3];
    if (d === 'right' || d === 'down') k.reverse();
    return k.map(n => (d === 'left' || d === 'right') ? [i, n] : [n, i]);
  }
  function move(d) {
    let changed = false; const before = score;
    for (let i = 0; i < 4; i++) {
      const cs = coords(d, i), a = cs.map(([r, c]) => grid[r][c]), b = slideLine(a);
      cs.forEach(([r, c], n) => { grid[r][c] = b[n]; });
      if (a.some((v, n) => v !== b[n])) changed = true;
    }
    if (!changed) return;
    addTile(); const max=Math.max(...grid.flat()); while(max>rewardedTile){rewardedTile*=2;arcadeWallet.complete('g2048');} render();
    if (!canMove()) sfx.over(); else if (score > before) sfx.score(); else sfx.move();
  }
  function canMove() {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
      if (!grid[i][j]) return true;
      if (j < 3 && grid[i][j] === grid[i][j + 1]) return true;
      if (i < 3 && grid[i][j] === grid[i + 1][j]) return true;
    }
    return false;
  }
  function render() {
    board.innerHTML = grid.flat().map(v =>
      `<div class="tile${v > 2048 ? ' big' : ''}" data-v="${v}">${v || ''}</div>`).join('');
    submit('g2048', score);
    $s.textContent = score; $b.textContent = best('g2048');
    if (canMove()) store.d.saves.g2048 = {grid, score, rewardedTile}; else { delete store.d.saves.g2048; $s.textContent = score + ' · game over'; }
    store.save();
  }
  const off = onKeys(e => {
    const d = {ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'up',w:'up',ArrowDown:'down',s:'down'}[e.key];
    if (!d) return;
    e.preventDefault(); move(d);
  });
  wireRestart(el, reset);
  const sv = store.d.saves.g2048;
  if (sv && Array.isArray(sv.grid) && sv.grid.length === 4) { grid = sv.grid; score = sv.score || 0; rewardedTile=sv.rewardedTile||Math.max(128,...grid.flat()); render(); } else reset();
  return off;
}

// =====================================================================
//  MEMORY
// =====================================================================
function memory(el) {
  el.innerHTML = `
    <div class="hud"><span>Moves <b id="m">0</b></span><span>Best <b id="b">–</b></span>
    <button class="btn" id="r">Shuffle</button></div>
    <div class="cards"></div>
    <p class="hint">Find all 8 pairs in as few moves as you can</p>`;
  const wrap = el.querySelector('.cards');
  const $m = el.querySelector('#m'), $b = el.querySelector('#b');
  const icons = ['🍎', '🚀', '🐙', '🎸', '🌵', '🦊', '🍕', '⚡'];
  let first, lock, moves, matched, timeout;
  const showBest = () => { $b.textContent = best('memory') || '–'; };

  function reset() {
    clearTimeout(timeout);
    const deck = [...icons, ...icons].sort(() => Math.random() - .5);
    wrap.innerHTML = deck.map((ic, i) => `<button class="card" data-i="${i}" data-ic="${ic}">${ic}</button>`).join('');
    first = null; lock = false; moves = 0; matched = 0; $m.textContent = 0; showBest();
  }
  wrap.addEventListener('click', e => {
    const c = e.target.closest('.card');
    if (!c || lock || c === first || c.classList.contains('done')) return;
    c.classList.add('open'); sfx.flip();
    if (!first) { first = c; return; }
    moves++; $m.textContent = moves;
    if (first.dataset.ic === c.dataset.ic) {
      first.classList.replace('open', 'done'); c.classList.replace('open', 'done');
      first = null; matched++; sfx.match();
      if (matched === 8) { arcadeWallet.complete('memory'); submit('memory', moves, true); showBest(); setTimeout(sfx.win, 250); }
    } else {
      lock = true;
      timeout = setTimeout(() => {
        first.classList.remove('open'); c.classList.remove('open');
        first = null; lock = false;
      }, 700);
    }
  });
  wireRestart(el, reset);
  reset();
  return () => clearTimeout(timeout);
}

// ---------- built-in games (the bigger ones live in games/) ----------
registerGame({id:'snake',  name:'Snake',  icon:'🐍', desc:'Eat & grow',   order:10, fmt:v => v + ' pts',   fn: snake});
registerGame({id:'tetris', name:'Tetris', icon:'🧱', desc:'Stack lines',  order:11, fmt:v => v + ' pts',   fn: tetris});
registerGame({id:'flappy', name:'Flappy', icon:'🐤', desc:'Tap to flap',  order:12, fmt:v => v + ' pipes', fn: flappy});
registerGame({id:'pong',   name:'Pong',   icon:'🏓', desc:'Beat the CPU', order:13, fmt:v => v + ' wins',  fn: pong});
registerGame({id:'g2048',  name:'2048',   icon:'🔢', desc:'Merge tiles',  order:14, fmt:v => v + ' pts',   fn: g2048});
registerGame({id:'memory', name:'Memory', icon:'🃏', desc:'Match pairs',  order:15, fmt:v => v + ' moves', fn: memory});
