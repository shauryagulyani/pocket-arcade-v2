// =====================================================================
//  Pocket Arcade v2
// =====================================================================

// ---------- storage (scores, saves, settings) ----------
const KEY = arcadeOnline.progressKey('arcade:v2');
const store = (() => {
  let d = null;
  try { d = JSON.parse(localStorage.getItem(KEY)); } catch (e) { d = null; }
  d = d || {};
  d.best = d.best || {};
  d.saves = d.saves || {};
  d.settings = Object.assign({ theme: 'purple', accent: '', sound: true }, d.settings);
  // bring over v1 high scores
  const legacy = { snake: 'snakeBest', g2048: 'best2048', memory: 'memoryBest' };
  for (const g in legacy) {
    if (!d.best[g] && +localStorage[legacy[g]]) d.best[g] = +localStorage[legacy[g]];
    localStorage.removeItem(legacy[g]);
  }
  return { d, save() { try { localStorage.setItem(KEY, JSON.stringify(d)); } catch (e) {} } };
})();
store.save();

const best = g => store.d.best[g] || 0;
function submit(g, v, lower = false) {
  if (['chess','checkers','buildbattle'].includes(g)) arcadeRanks.increment(g,1,v); else arcadeRanks.record(g,v);
  const b = store.d.best[g];
  if (!b || (lower ? v < b : v > b)) { store.d.best[g] = v; store.save(); return true; }
  return false;
}

// ---------- themes ----------
const THEMES = {
  purple: { name:'Purple',  '--bg':'#1b1d2a','--panel':'#262a3d','--panel2':'#32364d','--accent':'#7c5cff','--text':'#e8e9f3','--good':'#5cffb0','--bad':'#ff5c7c','--canvas':'#0f1019' },
  ocean:  { name:'Ocean',   '--bg':'#0c1b2a','--panel':'#12293f','--panel2':'#1b3a57','--accent':'#1fb6ff','--text':'#e6f4ff','--good':'#4dffd2','--bad':'#ff6b6b','--canvas':'#07121d' },
  sunset: { name:'Sunset',  '--bg':'#2a1620','--panel':'#3a1f2c','--panel2':'#50293a','--accent':'#ff7a45','--text':'#ffeee6','--good':'#ffd166','--bad':'#ff4d6d','--canvas':'#1d0e15' },
  forest: { name:'Forest',  '--bg':'#14231b','--panel':'#1c3226','--panel2':'#27442f','--accent':'#3ddc84','--text':'#e6f5ea','--good':'#b6ff6b','--bad':'#ff7a59','--canvas':'#0c1711' },
  light:  { name:'Light',   '--bg':'#f1f2f8','--panel':'#ffffff','--panel2':'#e2e4f0','--accent':'#6c4cf0','--text':'#1d2033','--good':'#1fa971','--bad':'#e0405e','--canvas':'#e9ebf7' },
  mono:   { name:'Mono',    '--bg':'#111111','--panel':'#1c1c1c','--panel2':'#2a2a2a','--accent':'#e0e0e0','--text':'#f2f2f2','--good':'#ffffff','--bad':'#888888','--canvas':'#000000' },
};
Object.assign(THEMES, {
 'shop-ocean':{name:'Tidal Current','--bg':'#071a32','--panel':'#102c55','--panel2':'#1e4373','--accent':'#4bc9ff','--text':'#e5f5ff','--good':'#77f5e5','--bad':'#ff7994','--canvas':'#061222'},
 'shop-forest':{name:'Emerald Grove','--bg':'#09251d','--panel':'#124434','--panel2':'#1e5840','--accent':'#64eb9c','--text':'#e9ffed','--good':'#bdfb68','--bad':'#ff8c79','--canvas':'#071c15'},
 'shop-sunset':{name:'Sunset Circuit','--bg':'#2e132b','--panel':'#512342','--panel2':'#70364e','--accent':'#ffac72','--text':'#fff0f2','--good':'#ffe291','--bad':'#ff7896','--canvas':'#240c21'},
 'shop-mono':{name:'Midnight','--bg':'#101522','--panel':'#202a3c','--panel2':'#34405a','--accent':'#a8bbef','--text':'#f0f4ff','--good':'#a5eed3','--bad':'#ff99aa','--canvas':'#090e18'}
});
function lum(hex) {
  const n = parseInt(hex.slice(1), 16);
  const linear = value => {
    const channel = value / 255;
    return channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4;
  };
  return .2126 * linear(n >> 16 & 255) + .7152 * linear(n >> 8 & 255) + .0722 * linear(n & 255);
}
function applyTheme() {
  const s = store.d.settings, t = THEMES[s.theme] || THEMES.purple, st = document.documentElement.style;
  for (const k in t) if (k.startsWith('--')) st.setProperty(k, t[k]);
  const acc = /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : t['--accent'];
  st.setProperty('--accent', acc);
  st.setProperty('--onaccent', lum(acc) > .179 ? '#000000' : '#ffffff');
  st.setProperty('--onbad', lum(t['--bad']) > .179 ? '#000000' : '#ffffff');
}
const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const colors = () => ({ bg: css('--canvas'), good: css('--good'), bad: css('--bad'), text: css('--text'), accent: css('--accent') });

// ---------- sound ----------
let actx = null;
function tone(freq, dur = 0.08, type = 'square', vol = 0.05, delay = 0) {
  if (!store.d.settings.sound) return;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    const t = actx.currentTime + delay, o = actx.createOscillator(), g = actx.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g); g.connect(actx.destination);
    o.start(t); o.stop(t + dur + 0.02);
  } catch (e) {}
}
function audio() {
  if (!store.d.settings.sound) return null;
  try {
    actx = actx || new (window.AudioContext || window.webkitAudioContext)();
    if (actx.state === 'suspended') actx.resume();
    return actx;
  } catch (e) { return null; }
}
const sfx = {
  eat:    () => tone(660, .07),
  move:   () => tone(220, .03, 'triangle', .04),
  flip:   () => tone(400, .04, 'triangle', .05),
  pop:    () => tone(500, .05, 'triangle', .06),
  paddle: () => tone(440, .05, 'square', .05),
  flap:   () => tone(520, .06, 'sine', .07),
  score:  () => tone(880, .08, 'sine', .06),
  match:  () => { tone(700, .08, 'sine', .06); tone(940, .1, 'sine', .06, .07); },
  line:   () => { tone(440, .08); tone(660, .1, 'square', .05, .08); },
  hit:    () => tone(120, .25, 'sawtooth', .07),
  over:   () => { tone(330, .15); tone(247, .15, 'square', .05, .15); tone(165, .3, 'square', .05, .3); },
  win:    () => [523, 659, 784, 1047].forEach((f, i) => tone(f, .12, 'square', .05, i * .1)),
};

// ---------- helpers ----------
function onKeys(handler) {
  const f = e => { if (e.ctrlKey || e.metaKey || e.altKey) return; handler(e); };
  document.addEventListener('keydown', f);
  return () => document.removeEventListener('keydown', f);
}
function overlay(ctx, w, h, title, sub) {
  ctx.fillStyle = 'rgba(0,0,0,.65)'; ctx.fillRect(0, 0, w, h);
  ctx.fillStyle = '#fff'; ctx.textAlign = 'center';
  ctx.font = 'bold 26px system-ui'; ctx.fillText(title, w / 2, h / 2 - 6);
  ctx.font = '14px system-ui'; ctx.fillText(sub, w / 2, h / 2 + 22);
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
function spaceAction(ready, action) {
  const handler = e => {
    if (e.code !== 'Space' && e.key !== ' ') return;
    if (e.ctrlKey || e.metaKey || e.altKey || e.shiftKey || e.target?.closest?.('input,textarea,select,[contenteditable=true]')) return;
    if (!ready()) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (!e.repeat) { document.activeElement?.blur?.(); action(); }
  };
  document.addEventListener('keydown', handler, true);
  return () => document.removeEventListener('keydown', handler, true);
}
function wireRestart(el, fn) {
  const b = el.querySelector('#r');
  b.addEventListener('click', () => { b.blur(); fn(); });
}

// ---------- game registry ----------
// (GAMES + registerGame live in games/registry.js; every game registers itself)

// ---------- shell: menu / settings / game ----------
const app = document.getElementById('app');
const titleEl = document.getElementById('title');
const backBtn = document.getElementById('back');
let cleanup = null;

function show(view, room) {
  if (arcadeOnline.status()?.banned && view !== 'online') view = 'online';
  if (cleanup) { cleanup(); cleanup = null; }
  app.replaceChildren();
  document.body.dataset.view = view;
  const navView = ['online', 'multiplayer', 'multiplayer-match', 'spectator', 'live', 'golf-online', 'clubs', 'tournaments'].includes(view) ? 'friends'
    : view === 'locker' ? 'shop' : ['achievements','career'].includes(view) ? 'ranks' : view;
  document.querySelectorAll('[data-nav]').forEach(button => {
    if (button.dataset.nav === navView) button.setAttribute('aria-current', 'page');
    else button.removeAttribute('aria-current');
  });
  backBtn.parentElement.hidden = view === 'menu';
  document.getElementById('game-report').hidden = !GAMES.some(game => game.id === view);
  if (view === 'menu') { titleEl.textContent = 'Pocket Arcade'; arcadeHome.render(app); }
  else if (view === 'ranks') { titleEl.textContent = 'Scores'; cleanup = arcadeRanks.render(app); }
  else if (view === 'clubs') { titleEl.textContent = 'Private clubs'; const clubCleanup=arcadeClubs.render(app); const boardCleanup=arcadeCompetitive.mountClub(app); cleanup=()=>{clubCleanup?.();boardCleanup();}; }
  else if (view === 'career' || view === 'tournaments') {
    titleEl.textContent = view === 'career' ? 'Player career' : 'Private tournaments';
    cleanup = arcadeCompetitive.render(app,view,room);
  }
  else if (view === 'creative') { titleEl.textContent = 'Creative'; cleanup = arcadeCreative.render(app); }
  else if (view === 'golf-online') { titleEl.textContent = 'Mini Golf Online'; cleanup = arcadeOnlineGolf.render(app,room); }
  else if (view === 'report' || view === 'owner') {
    const owner = view === 'owner' && arcadeOnline.status()?.owner;
    titleEl.textContent = owner ? 'Owner dashboard' : 'Bug reports';
    cleanup = arcadeReports.render(app, owner, room);
    if (owner) {
      arcadeOwnerPlayers.mount(app);
      arcadeOwnerAudit.mount(app);
      const reportsCleanup=cleanup;
      const competitionCleanup=arcadeCompetitive.mountOwner(app);
      cleanup=()=>{reportsCleanup?.();competitionCleanup();};
      arcadeLibrary.mount(app);
      arcadeShopSettings.mount(app);
      arcadeEvents.mount(app);
      arcadeOwnerAnalytics.mount(app);
      arcadeAnnouncements.ownerPanel(app);
      arcadeLegacyWallet.ownerPanel(app);
      arcadeClubs.reportPanel(app);
    }
  }
  else if (view === 'season') { titleEl.textContent = 'Season'; cleanup = arcadeSeason.render(app,room); }
  else if (view === 'achievements') { titleEl.textContent = 'Challenges & achievements'; cleanup = arcadeProgress.render(app); }
  else if (view === 'online') { titleEl.textContent = 'Account settings'; cleanup = arcadeOnline.render(app); }
  else if (view === 'live') { titleEl.textContent = 'Live Arena'; cleanup = arcadeLive.mount(app); }
  else if (view === 'friends' || view === 'multiplayer') { titleEl.textContent = 'Friends'; cleanup = arcadeRooms.render(app, room); }
  else if (view === 'spectator') { titleEl.textContent = 'Spectator mode'; cleanup = arcadeSpectate.watch(app, room.id); }
  else if (view === 'multiplayer-match') {
    titleEl.textContent = 'Multiplayer';
    cleanup = room.engine === 'turn' ? arcadeMultiplayer.mountMatch(app, room.code, room.id, room.game) : arcadeLive.mountMatch(app, room);
  }
  else if (view === 'shop' || view === 'locker') {
    titleEl.textContent = view === 'locker' ? 'Locker' : 'Item Shop';
    cleanup = arcadeWallet.render(app, view === 'locker' ? 'Locker' : 'All');
  }
  else if (view === 'settings') { titleEl.textContent = 'Settings'; renderSettings(); }
  else if (view === 'changelog') { titleEl.textContent = 'Version history'; arcadeHome.changelog(app); }
  else {
    const game = GAMES.find(entry => entry.id === view);
    if (!game || (store.d.settings.hiddenGames || []).includes(view)) { show('menu'); return; }
    const listing = arcadeLibrary.game(view);
    titleEl.textContent = game.icon + ' ' + (listing?.title || game.title || game.name);
    if (listing?.visibility === 'paused') {
      app.innerHTML = '<p role="status">This game is temporarily paused.</p>';
      return;
    }
    arcadeRanks.select(game.id);
    const launch = implementation => {
      cleanup = implementation.fn(app, room);
      if (!room?.customGolf) {
        store.d.last = view;
        arcadeHome.recordPlay(view);
      }
    };
    if (!game.load) launch(game);
    else {
      let pending = true;
      cleanup = () => { pending = false; };
      app.innerHTML = '<p role="status">Loading game…</p>';
      game.load().then(implementation => {
        if (pending) launch(implementation);
      }).catch(error => {
        if (!pending) return;
        console.error('Game could not start', error);
        app.innerHTML = `<p role="status">${navigator.onLine
          ? 'This game could not load. Try again in a moment.'
          : 'This game needs an internet connection to load for the first time.'}</p>
          <button class="btn" data-game-retry>Try again</button>`;
        app.querySelector('[data-game-retry]').onclick = () => show(view);
      });
    }
  }
  window.scrollTo(0, 0);
  arcadeSocial.heartbeat();
}

function renderSettings() {
  const s = store.d.settings;
  const effective = /^#[0-9a-f]{6}$/i.test(s.accent) ? s.accent : (THEMES[s.theme] || THEMES.purple)['--accent'];
  app.innerHTML = `<section class="settings">
    <h3>Theme</h3>
    <div class="pills">${Object.entries(THEMES).filter(([id])=>!id.startsWith('shop-')||arcadeWallet.catalogue.some(i=>i.type==='Theme'&&i.value===id&&arcadeWallet.state().owned.includes(i.id))).map(([id, t]) =>
      `<button class="pill ${s.theme === id ? 'on' : ''}" data-t="${id}"><i style="background:${t['--accent']}"></i>${t.name}</button>`).join('')}</div>
    <h3>Accent colour</h3>
    <div class="line"><input type="color" id="acc" aria-label="Accent colour" value="${effective}">
      <button class="btn small" id="accReset">Use theme colour</button></div>
    <h3>Sound</h3>
    <label class="line"><input type="checkbox" id="snd" ${s.sound ? 'checked' : ''}> Sound effects</label>
    <h3>Manage games</h3>
    <p class="hint">Uncheck games to hide them from Play. Your scores and saves stay intact.</p>
    <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(155px,1fr));gap:8px">${GAMES.map(g=>`<label class="line"><input type="checkbox" data-visible-game="${g.id}" ${!(s.hiddenGames||[]).includes(g.id)?'checked':''}> ${g.icon} ${g.name}</label>`).join('')}</div>
    <button class="btn small" id="restore-games">Show all games</button>
    <h3>Controller</h3>
    <div data-controller-panel></div><div data-game-bindings></div>
    <h3>Performance</h3>
    <div data-graphics-panel></div>
    <label class="line"><input type="checkbox" id="performance-toggle" ${s.performanceOverlay ? 'checked' : ''}> Show frame timing</label>
    <div data-install-panel></div>
    <h3>Saved games</h3>
    <div data-save-panel></div>
    <button class="btn small danger" id="wipe">Reset scores &amp; saved games</button>
  </section>`;
  app.querySelectorAll('.pill').forEach(b => b.addEventListener('click', () => {
    s.theme = b.dataset.t; s.accent = ''; const w=arcadeWallet.state();const i=arcadeWallet.catalogue.find(x=>x.type==='Theme'&&x.value===s.theme);if(i)w.equipped.Theme=i.id;else delete w.equipped.Theme;delete w.equipped.Accent;store.save(); applyTheme(); renderSettings();
  }));
  app.querySelector('#acc').addEventListener('input', e => { s.accent = e.target.value; delete arcadeWallet.state().equipped.Accent; store.save(); applyTheme(); });
  app.querySelector('#accReset').addEventListener('click', () => { s.accent = ''; delete arcadeWallet.state().equipped.Accent; store.save(); applyTheme(); renderSettings(); });
  app.querySelector('#snd').addEventListener('change', e => { s.sound = e.target.checked; store.save(); if (s.sound) sfx.score(); });
  app.querySelectorAll('[data-visible-game]').forEach(b=>b.onchange=()=>{const hidden=new Set(s.hiddenGames||[]); if(b.checked)hidden.delete(b.dataset.visibleGame);else hidden.add(b.dataset.visibleGame);s.hiddenGames=[...hidden];store.save();});
  app.querySelector('#restore-games').onclick=()=>{s.hiddenGames=[];store.save();renderSettings();};
  arcadeMusic.settings(app);
  arcadeControllerNav.settings(app.querySelector('[data-controller-panel]'));
  arcadeGameBindings.settings(app.querySelector('[data-game-bindings]'));
  arcadePerformance.settings(app.querySelector('[data-graphics-panel]'));
  app.querySelector('#performance-toggle').addEventListener('change',event=>{
    s.performanceOverlay = event.target.checked;
    store.save();
    arcadePerformance.sync();
  });
  arcadeInstall.render(app.querySelector('[data-install-panel]'));
  arcadeSaves.render(app.querySelector('[data-save-panel]'));
  const wipe = app.querySelector('#wipe'); let armed = false;
  wipe.addEventListener('click', () => {
    if (!armed) { armed = true; wipe.textContent = 'Click again to confirm'; return; }
    store.d.best = {};
    store.d.saves = {};
    delete store.d.ranks;
    store.save();
    wipe.textContent = 'Scores and saves reset.';
    armed = false;
  });
}

document.getElementById('game-report').addEventListener('click', () => show('report', document.body.dataset.view));
backBtn.addEventListener('click', () => show(['multiplayer-match','spectator'].includes(document.body.dataset.view) ? 'multiplayer' : 'menu'));
document.getElementById('wallet-balance').addEventListener('click',()=>show('shop'));
document.querySelectorAll('[data-route], [data-nav]').forEach(button => button.addEventListener('click', () => {
  document.querySelector('.arcade-profile').open = false;
  show(button.dataset.route || button.dataset.nav);
  app.focus({preventScroll:true});
}));
document.querySelector('.arcade-profile').addEventListener('keydown', event => {
  if (event.key !== 'Escape') return;
  event.currentTarget.open = false;
  document.getElementById('profile-toggle').focus();
});
// =====================================================================
//  SNAKE
// =====================================================================
function snake(el) {
  el.innerHTML = `
    <div class="hud"><span>Score <b id="s">0</b></span><span>Best <b id="b">0</b></span>
    <button class="btn" id="r">Restart</button></div>
    <canvas width="360" height="360"></canvas>
    <div class="arcade-touch-pad" aria-label="Snake direction controls">
      <button class="btn" data-direction="ArrowLeft" aria-label="Left">←</button>
      <button class="btn" data-direction="ArrowUp" aria-label="Up">↑</button>
      <button class="btn" data-direction="ArrowDown" aria-label="Down">↓</button>
      <button class="btn" data-direction="ArrowRight" aria-label="Right">→</button>
    </div>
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
  const directions = {ArrowUp:[0,-1],w:[0,-1],ArrowDown:[0,1],s:[0,1],ArrowLeft:[-1,0],a:[-1,0],ArrowRight:[1,0],d:[1,0]};
  function turn([x,y]) {
    if (x !== -dir.x || y !== -dir.y) queued = {x,y};
  }
  el.querySelectorAll('[data-direction]').forEach(button => button.addEventListener('click', () => turn(directions[button.dataset.direction])));
  const off = onKeys(e => {
    const m = directions[e.key];
    if (e.key === ' ') { e.preventDefault(); if (dead) reset(); return; }
    if (!m) return;
    e.preventDefault();
    turn(m);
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
    <p class="hint">Swipe, use the arrow keys or press WASD to slide · your game is saved</p>`;
  const board = el.querySelector('.board');
  board.dataset.swipe = '';
  let gesture = null;
  board.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch' || !event.isPrimary) return;
    gesture = {id:event.pointerId, x:event.clientX, y:event.clientY};
    board.setPointerCapture(event.pointerId);
  });
  board.addEventListener('pointerup', event => {
    if (gesture?.id !== event.pointerId) return;
    const dx = event.clientX - gesture.x, dy = event.clientY - gesture.y;
    gesture = null;
    if (Math.max(Math.abs(dx),Math.abs(dy)) < 16) return;
    move(Math.abs(dx) >= Math.abs(dy) ? dx > 0 ? 'right' : 'left' : dy > 0 ? 'down' : 'up');
  });
  board.addEventListener('pointercancel', event => { if (gesture?.id === event.pointerId) gesture = null; });
  const $s = el.querySelector('#s'), $b = el.querySelector('#b');
  let restored = false;
  let grid, score, rewardedTile=128;

  function addTile() {
    const free = [];
    grid.forEach((r, i) => r.forEach((v, j) => { if (!v) free.push([i, j]); }));
    if (!free.length) return;
    const [i, j] = free[Math.floor(Math.random() * free.length)];
    grid[i][j] = Math.random() < .9 ? 2 : 4;
  }
  function reset() {
    grid = Array.from({length: 4}, () => [0, 0, 0, 0]); score = 0; rewardedTile=128; restored=false;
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
    addTile(); const max=Math.max(...grid.flat()); while(max>rewardedTile){rewardedTile*=2;if (!restored) arcadeWallet.complete('g2048');} render();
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
    if (!restored) submit('g2048', score);
    $s.textContent = restored ? score + ' · Restored practice board' : score; $b.textContent = best('g2048');
    if (canMove()) store.d.saves.g2048 = {grid, score, rewardedTile, restored}; else { delete store.d.saves.g2048; $s.textContent = score + ' · game over · Space to retry'; }
    store.save();
  }
  const off = onKeys(e => {
    if(e.key===' ' && !canMove() && !e.repeat){e.preventDefault();reset();return;}
    const d = {ArrowLeft:'left',a:'left',ArrowRight:'right',d:'right',ArrowUp:'up',w:'up',ArrowDown:'down',s:'down'}[e.key];
    if (!d) return;
    e.preventDefault(); move(d);
  });
  wireRestart(el, reset);
  const sv = store.d.saves.g2048;
  if (sv && Array.isArray(sv.grid) && sv.grid.length === 4) { restored = sv.restored === true; grid = sv.grid; score = sv.score || 0; rewardedTile=sv.rewardedTile||Math.max(128,...grid.flat()); render(); } else reset();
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
    <p class="hint">Find all 8 pairs in as few moves as you can · Space to shuffle after completion</p>`;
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
  const offSpace=spaceAction(()=>matched===8,reset);
  return () => {offSpace();clearTimeout(timeout);};
}

// ---------- built-in games (the bigger ones live in games/) ----------
registerGame({id:'snake',  name:'Snake',  icon:'🐍', desc:'Eat & grow',   order:10, fmt:v => v + ' pts',   fn: snake});
registerGame({id:'tetris', name:'Tetris', icon:'🧱', desc:'Stack lines',  order:11, fmt:v => v + ' pts',   fn: tetris});
registerGame({id:'flappy', name:'Flappy', icon:'🐤', desc:'Tap to flap',  order:12, fmt:v => v + ' pipes', fn: flappy});
registerGame({id:'pong',   name:'Pong',   icon:'🏓', desc:'Beat the CPU', order:13, fmt:v => v + ' wins',  fn: pong});
registerGame({id:'g2048',  name:'2048',   icon:'🔢', desc:'Merge tiles',  order:14, fmt:v => v + ' pts',   fn: g2048});
registerGame({id:'memory', name:'Memory', icon:'🃏', desc:'Match pairs',  order:15, fmt:v => v + ' moves', fn: memory});
GAMES.sort((a, b) => (a.order || 100) - (b.order || 100));

// ---------- start ----------
arcadeMusic.boot();
applyTheme();
arcadeWallet.update();
const reopenAccount = sessionStorage.getItem('pocket-arcade:reopen-account');
sessionStorage.removeItem('pocket-arcade:reopen-account');
show(reopenAccount ? 'online' : 'menu');
arcadeLibrary.refresh().catch(() => {});
window.addEventListener('arcade-account-status', () => {
  arcadeWallet.update();
  const account = arcadeOnline.status();
  document.getElementById('profile-toggle').textContent = arcadeOnline.icons[account?.icon] || arcadeOnline.icons.gamepad;
  arcadeSocial.heartbeat();
  if (arcadeOnline.status()?.banned && document.body.dataset.view !== 'online') show('online');
});
arcadeOnline.restore();
arcadeParties.mount();
arcadeReports.mount();
arcadeSeasonStyle.mount();
arcadeInstall.mount();
arcadeControllerNav.mount();
arcadePerformance.mount();
setInterval(() => {
  if (!document.hidden) {
    arcadeLibrary.refresh().catch(() => {});
    if (document.body.dataset.view === 'menu') arcadeEvents.showPublic(app.querySelector('[data-arcade-events]'));
  }
  if (arcadeOnline.hasSession() && !document.hidden) {
    arcadeOnline.refreshStatus().then(arcadeSocial.heartbeat).catch(() => {});
  }
}, 15000);
