// =====================================================================
//  PIRATE TOKEN GRIND — open chests, chase the rare drops
//  Odds are per chest opened (from the treasure chest odds list).
// =====================================================================
addStyle('pirate', `
  .pg-result { min-height:24px; margin:6px 0; font-size:14px; font-weight:700; }
  .pg-open { display:flex; gap:6px; align-items:stretch; }
  .pg-open .btn.big { flex:1; width:auto; margin:0; padding:10px 8px; }
  .pg-hrs { border:2px solid transparent; border-radius:999px; padding:6px 12px; background:var(--panel2);
    color:var(--text); cursor:pointer; font-size:13px; margin:8px 0; }
  .pg-hrs.on { border-color:var(--accent); background:var(--accent); color:var(--onaccent); }
  .pg-loot { text-align:left; }
  .pg-row { display:flex; align-items:center; gap:8px; padding:4px 8px; margin-bottom:3px; border-radius:8px;
    background:var(--panel); border-left:4px solid var(--c, var(--accent)); font-size:12px; }
  .pg-row .li { width:20px; text-align:center; }
  .pg-row .ln { flex:1; }
  .pg-row .lo { opacity:.65; }
  .pg-row b { min-width:34px; text-align:right; color:var(--c, var(--accent)); }
  .pg-row.secret { animation:secretPulse 2.4s ease-in-out infinite; }
  @keyframes secretPulse { 0%,100% { opacity:.45; } 50% { opacity:1; } }
  .pg-log { list-style:none; margin:8px 0 0; padding:0; font-size:12px; opacity:.75; text-align:left; }
  .pg-log li { padding:1px 4px; }
/* Hidden planet */
.scare { position:fixed; inset:0; z-index:9999; background:radial-gradient(circle at 50% 45%, #2a0000 0%, #000 70%);
  display:flex; align-items:center; justify-content:center; text-align:center; cursor:pointer; overflow:hidden;
  animation:none; }
.scare::after { content:''; position:absolute; inset:0; pointer-events:none;
  background:repeating-linear-gradient(0deg, rgba(0,0,0,.35) 0 2px, transparent 2px 4px); }
.scare-inner { animation:shake .12s infinite; }
.scare-icons { display:flex; gap:18px; justify-content:center; align-items:center; margin-bottom:14px;
  filter:drop-shadow(0 0 14px #f00); }
.scare-key { font-size:76px; animation:throb 1.2s ease-in-out infinite; }
.scare-jup { border-radius:50%; animation:throb 1.6s ease-in-out infinite reverse; }
.scare-title { position:relative; margin:0; font:900 54px/1 Impact, "Arial Black", sans-serif; letter-spacing:4px;
  color:#c00000; text-shadow:3px 0 rgba(0,255,255,.3), -3px 0 rgba(255,0,0,.4), 0 0 25px #f00; animation:glitch 1.1s infinite; }
.scare-sub { margin:16px 0 0; font:italic 20px Georgia, serif; color:#8b0000; letter-spacing:6px; animation:flick 2s infinite; }
.scare-x { display:block; margin-top:40px; color:#444; font-size:11px; }
@keyframes shake { 0% { transform:translate(0,0); } 25% { transform:translate(-2px,1px); } 50% { transform:translate(2px,-1px); }
  75% { transform:translate(-1px,-2px); } 100% { transform:translate(1px,2px); } }
@keyframes flick { 0%,100% { opacity:1; } 7% { opacity:.4; } 9% { opacity:1; } 47% { opacity:.85; } 50% { opacity:.2; } 52% { opacity:1; } }
@keyframes throb { 0%,100% { transform:scale(1); } 50% { transform:scale(1.18); } }
@keyframes glitch { 0%,100% { transform:translate(0); } 20% { transform:translate(-4px,2px) skewX(6deg); }
  40% { transform:translate(4px,-2px); } 60% { transform:translate(-2px,0) skewX(-8deg); } 80% { transform:translate(3px,1px); } }
@keyframes scareIn { from { opacity:0; transform:scale(1.5); } to { opacity:1; transform:scale(1); } }
@media all {
  .scare, .scare-inner, .scare-title, .scare-sub, .scare-key, .scare-jup { animation:none; }
}
`);

function pirate(el) {
  const LOOT = [
    {id: 'gold',    name: 'Weekly Gold Outfit',          icon: '👑',  odds: 1562500, boost: 7.5, col: '#ffd24a'},
    {id: 'access',  name: 'Pirate Shop Access',          icon: '🏴‍☠️', odds: 137500,  boost: 1.5, col: '#b86bff'},
    {id: 'vehicle', name: 'Weekly Vehicle & Decal',      icon: '🚙',  odds: 7813,    boost: 10,  col: '#4dc3ff'},
    {id: 'pickaxe', name: 'Weekly Pickaxe or Backbling', icon: '⛏️',  odds: 568,     boost: 1,   col: '#5cffb0'},
    {id: 'jam',     name: 'Weekly Jam Track',            icon: '🎵',  odds: 391,     boost: 1,   col: '#ff7aa2'},
    {id: 'loading', name: 'Weekly Loading Screen',       icon: '🖼️',  odds: 272,     boost: 1,   col: '#7fe0d0'},
    {id: 'gizmo',   name: 'Gizmo (any)',                 icon: '🔧',  odds: 127,     boost: 1,   col: '#9fb0d8'},
  ];
  const SECRET_ODDS = 666;
  const S = Object.assign({opens: 0, since: 0, counts: {}, hours: false, kies: 0}, store.d.saves.pirate);
  S.counts = S.counts || {};
  store.d.saves.pirate = S;

  el.innerHTML = `
    <div class="hud"><span>Chests <b id="n">0</b></span><span>Since access <b id="since">0</b></span>
      <button class="btn small" data-a="reset" id="reset">Reset</button></div>
    <canvas id="chest" width="360" height="130"></canvas>
    <div class="pg-result" id="res">Open a chest to start grinding!</div>
    <div class="pg-open">
      <button class="btn big" data-a="open">Open chest</button>
      <button class="btn small" data-a="bulk" data-n="10">x10</button>
      <button class="btn small" data-a="bulk" data-n="100">x100</button>
      <button class="btn small" data-a="bulk" data-n="1000">x1000</button>
    </div>
    <button class="pg-hrs" data-a="hours" id="hrs">⏰ Treasure Hours: off</button>
    <div class="pg-loot">${LOOT.map(l => `
      <div class="pg-row" style="--c:${l.col}"><span class="li">${l.icon}</span><span class="ln">${l.name}</span>
      <span class="lo" id="o-${l.id}"></span><b id="k-${l.id}">0</b></div>`).join('')}
      <div class="pg-row secret" id="lsecret" hidden style="--c:#c00000"><span class="li">🔑</span><span class="ln">???</span>
      <span class="lo">♃</span><b id="k-kies">0</b></div>
    </div>
    <ul class="pg-log" id="log"></ul>
    <p class="hint">Space / Enter opens a chest · each treasure is rolled separately on every chest</p>`;

  const cv = el.querySelector('#chest'), ctx = cv.getContext('2d');
  const $n = el.querySelector('#n'), $since = el.querySelector('#since'), $res = el.querySelector('#res');
  const $hrs = el.querySelector('#hrs'), $log = el.querySelector('#log'), $reset = el.querySelector('#reset');
  const $secret = el.querySelector('#lsecret'), $kies = el.querySelector('#k-kies');
  let anim = null, raf = 0, armed = false, typed = '', scareEl = null, logLines = [];

  const mult = l => S.hours ? l.boost : 1;
  const oddsText = l => '1:' + Math.round(l.odds / mult(l)).toLocaleString();
  function persist() { store.d.best.pirate = S.opens; store.save(); }

  function ui() {
    $n.textContent = S.opens.toLocaleString();
    $since.textContent = S.since.toLocaleString();
    LOOT.forEach(l => {
      el.querySelector('#o-' + l.id).textContent = oddsText(l);
      el.querySelector('#k-' + l.id).textContent = (S.counts[l.id] || 0).toLocaleString();
    });
    $hrs.textContent = '⏰ Treasure Hours: ' + (S.hours ? 'ON' : 'off');
    $hrs.classList.toggle('on', S.hours);
    $secret.hidden = !S.kies; $kies.textContent = S.kies;
  }

  // ---------- rolling ----------
  function openN(n) {
    const tally = {}; let secret = false;
    for (let i = 0; i < n; i++) {
      S.opens++; S.since++;
      for (const l of LOOT) {
        if (Math.random() < mult(l) / l.odds) {
          S.counts[l.id] = (S.counts[l.id] || 0) + 1; tally[l.id] = (tally[l.id] || 0) + 1;
          if (l.id === 'access') S.since = 0;
        }
      }
      if (Math.random() < 1 / SECRET_ODDS) { secret = true; S.kies++; }
    }
    persist(); arcadeRanks.increment('pirate',n,S.opens); ui();
    const hits = LOOT.filter(l => tally[l.id]);
    const top = hits[0] || null;
    const parts = hits.map(l => (tally[l.id] > 1 ? tally[l.id] + '× ' : '') + l.name);
    if (n === 1) $res.textContent = top ? top.icon + ' ' + parts.join(' + ') + '!' : '📦 Just regular loot…';
    else $res.textContent = 'Opened ' + n.toLocaleString() + ': ' + (parts.length ? parts.join(', ') : 'nothing special');
    $res.style.color = top ? top.col : '';
    addLog((n === 1 ? '#' + S.opens.toLocaleString() + ' ' : 'x' + n + ' → ') + (top ? top.icon + ' ' + parts.join(', ') : 'regular loot'));
    anim = {start: performance.now(), dur: 520, col: top ? top.col : '#666666', icon: top ? top.icon : '📦'};
    kick();
    if (top && (top.id === 'gold' || top.id === 'access' || top.id === 'vehicle')) sfx.win();
    else if (top && (top.id === 'pickaxe' || top.id === 'jam' || top.id === 'loading')) sfx.match();
    else if (top) sfx.score(); else sfx.flip();
    if (secret) setTimeout(scare, 450);
  }
  function addLog(s) {
    logLines.unshift(s); logLines = logLines.slice(0, 4);
    $log.innerHTML = logLines.map(x => '<li>' + x + '</li>').join('');
  }

  // ---------- chest drawing ----------
  function drawChest(t) {
    const p = anim ? clamp((t - anim.start) / anim.dur, 0, 1) : 0;
    const o = anim ? Math.min(1, p / 0.45) : 0, e = 1 - (1 - o) * (1 - o);
    ctx.clearRect(0, 0, 360, 130);
    if (anim && p > 0) {
      const gr = ctx.createRadialGradient(180, 78, 5, 180, 78, 40 + 150 * p);
      gr.addColorStop(0, anim.col); gr.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.globalAlpha = 0.8; ctx.fillStyle = gr; ctx.fillRect(0, 0, 360, 130); ctx.globalAlpha = 1;
    }
    ctx.fillStyle = 'rgba(0,0,0,.35)'; ctx.beginPath(); ctx.ellipse(180, 122, 90, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#7a4a1f'; ctx.fillRect(110, 72, 140, 48);
    ctx.strokeStyle = '#5a3412'; ctx.lineWidth = 2;
    ctx.beginPath(); for (const y of [84, 96, 108]) { ctx.moveTo(110, y); ctx.lineTo(250, y); } ctx.stroke();
    ctx.fillStyle = '#e6b422'; ctx.fillRect(122, 72, 10, 48); ctx.fillRect(228, 72, 10, 48); ctx.fillRect(110, 72, 140, 5);
    ctx.fillStyle = '#ffd24a'; ctx.fillRect(170, 76, 20, 20);
    ctx.fillStyle = '#4a2a0a'; ctx.fillRect(178, 82, 4, 9);
    if (anim && p > 0.25) {
      const q = (p - 0.25) / 0.75;
      ctx.globalAlpha = Math.min(1, q * 3); ctx.font = '40px serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#fff'; ctx.fillText(anim.icon, 180, 70 - q * 38); ctx.globalAlpha = 1;
    }
    ctx.save(); ctx.translate(110, 72); ctx.rotate(-e * 1.15);
    ctx.fillStyle = '#8c5624';
    ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -20); ctx.quadraticCurveTo(70, -44, 140, -20); ctx.lineTo(140, 0); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#e6b422'; ctx.fillRect(12, -24, 10, 24); ctx.fillRect(118, -24, 10, 24);
    ctx.restore();
  }
  function loop(t) {
    drawChest(t);
    if (anim && t - anim.start < anim.dur + 80) raf = requestAnimationFrame(loop); else raf = 0;
  }
  function kick() { if (!raf) raf = requestAnimationFrame(loop); }

  // ---------- the hidden thing ----------
  function drawJupiter(c) {
    const g = c.getContext('2d'), r = 40, cx = 45, cy = 45;
    g.save(); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.clip();
    g.fillStyle = '#d9a066'; g.fillRect(0, 0, 90, 90);
    ['#b9814f', '#ecd0a6', '#a8683a', '#e6bf8e', '#9a5a32', '#ecd0a6'].forEach((col, i) => {
      g.fillStyle = col; g.fillRect(0, 8 + i * 13, 90, 6 + (i % 3) * 2);
    });
    g.fillStyle = '#b5452a'; g.beginPath(); g.ellipse(58, 58, 11, 6, 0, 0, Math.PI * 2); g.fill();
    const sh = g.createRadialGradient(cx - 14, cy - 14, 6, cx, cy, r);
    sh.addColorStop(0, 'rgba(255,255,255,.15)'); sh.addColorStop(1, 'rgba(0,0,0,.75)');
    g.fillStyle = sh; g.fillRect(0, 0, 90, 90); g.restore();
  }
  function scareSound() {
    const a = audio(); if (!a) return;
    try {
      const t = a.currentTime;
      const mkTone = (type, f0, f1, dur, vol, delay) => {
        const o = a.createOscillator(), g = a.createGain(), s = t + delay;
        o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(f1, s + dur);
        g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.06); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
        o.connect(g); g.connect(a.destination); o.start(s); o.stop(s + dur + 0.05);
      };
      mkTone('sawtooth', 55, 40, 3.5, 0.08, 0); mkTone('sawtooth', 58.5, 38, 3.5, 0.08, 0);
      mkTone('square', 880, 120, 1.2, 0.04, 0.1); mkTone('triangle', 1760, 300, 0.8, 0.03, 0.5);
    } catch (e) {}
  }
  function scare() {
    if (scareEl) return;
    scareEl = document.createElement('div');
    scareEl.className = 'scare';
    scareEl.innerHTML = `<div class="scare-inner">
      <div class="scare-icons"><span class="scare-key">🔑</span><canvas class="scare-jup" width="90" height="90"></canvas></div>
      <h1 class="scare-title" data-text="COSMIC DISCOVERY">COSMIC DISCOVERY</h1>
      <p class="scare-sub">You found Jupiter!</p>
      <small class="scare-x">click to look away</small></div>`;
    document.body.appendChild(scareEl);
    drawJupiter(scareEl.querySelector('canvas'));
    scareEl.addEventListener('click', closeScare);

  }
  function closeScare() { if (scareEl) { scareEl.remove(); scareEl = null; } }

  // ---------- input ----------
  function onClick(e) {
    const b = e.target.closest('[data-a]'); if (!b) return;
    if (b.blur) b.blur();
    const a = b.dataset.a;
    if (a === 'open') openN(1);
    else if (a === 'bulk') openN(+b.dataset.n);
    else if (a === 'hours') { S.hours = !S.hours; persist(); ui(); }
    else if (a === 'reset') {
      if (!armed) { armed = true; $reset.textContent = 'Sure?'; setTimeout(() => { armed = false; $reset.textContent = 'Reset'; }, 2500); return; }
      armed = false; $reset.textContent = 'Reset';
      S.opens = 0; S.since = 0; S.counts = {}; S.kies = 0; logLines = []; $log.innerHTML = '';
      $res.textContent = 'Fresh start. Open a chest!'; $res.style.color = ''; anim = null; persist(); ui(); drawChest(0);
    }
  }
  const kd = e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      openN(1); return;
    }
    if (e.key && e.key.length === 1) {
      typed = (typed + e.key.toLowerCase()).slice(-4);
      if (typed === 'star') { typed = ''; scare(); }
    }
  };
  document.addEventListener('keydown', kd);
  el.addEventListener('click', onClick);
  ui(); drawChest(0);
  return () => {
    cancelAnimationFrame(raf);
    closeScare();
    document.removeEventListener('keydown', kd);
    el.removeEventListener('click', onClick);
  };
}

registerGame({id:'pirate', name:'Pirate Token Grind', title:'Pirate Token Grind', icon:'🏴‍☠️', desc:'Chest RNG', label:'Opened', order:3,
  fmt:v => v.toLocaleString() + ' chests', fn: pirate});
