import { createArena } from './arena.js?v=8.4';
import { DEFAULT_PITCH, limitPitch } from './camera.js?v=8.4';
import { createPhysics } from './physics.js?v=8.3';
import { createBuilding, MATERIALS, PIECES, pieceSlot, placementTarget } from './building.js?v=8.3';
import { createBuildAudio } from './build-audio.js';
import { createRound, createPracticeCourse, scorePracticeCourse, harvestLabel, SCORE_LIMIT, tickRound, useSelected } from './arcade.js?v=8.3-courses';
import { ITEMS } from './items.js';
import { arcadeHud, playlist, lobbyMarkup } from './arcade-ui.js?v=8.3-courses';
import { createOnlineMatch, encodeControls } from './online-match.js?v=8.3';
import { mountRoom } from './online-room.js?v=9';
import { ARENAS, starterArena } from './arenas.js';
import { createPad, padName, readPad } from './controller.js?v=8.3';
import { controllerMarkup, mountController, navigatePad } from './controller-ui.js?v=8.3';
import { createSettings, readSettings, settingsMarkup, mountSettings, TOOLS } from './settings.js?v=8.3';

const TAU = Math.PI * 2;
const movements = ['w','a','s','d','shift','crouch'];
const pieces = ['wall','floor','ramp','cone'];
const materialCounters = MATERIALS.map(label => label + ' ∞').join(' · ');
const showcase = [
  { x: 4, y: 5, l: 0, r: 0, k: 3, owner: 0 },
  { x: 4, y: 6, l: 1, r: 0, k: 2, owner: 0 },
  { x: 4, y: 6, l: 1, r: 1, k: 1, owner: 0 },
  { x: 2, y: 7, l: 0, r: 0, k: 1, owner: 1 },
  { x: 2, y: 7, l: 0, r: 3, k: 1, owner: 1 }
];

export function mountPractice(root, engine, initialMode = 'free', roomCode) {
  root.innerHTML = `
    <section class="bb-webgl" aria-label="Build Battle 3D practice">
      <div class="bb-shell">
        <div class="bb-heading">
          <div><p>Build Battle 3D</p><h2 data-arena-title>Alpine Arena</h2></div>
          <div class="bb-buttons">
            <button type="button" data-pause-open>Pause</button>
            <button type="button" data-capture>Capture mouse</button>
            <button type="button" data-fullscreen>Fullscreen</button>
            <button type="button" data-clear>Clear structures</button>
            <button type="button" data-restart>Restart</button>
          </div>
        </div>
        ${playlist}
        <div class="bb-stage">
          <canvas tabindex="0" aria-label="Alpine Arena 3D game view" aria-describedby="bb-controls"></canvas>
          <div class="bb-readout"><span data-materials></span><span data-piece></span><span data-count></span></div>
          <div class="bb-build-bar" data-build-bar hidden aria-label="Building pieces">
            <span data-build-material></span>
            <div class="bb-piece-options">
              <button type="button" data-kind="1"><kbd data-bind-label="wall">F1</kbd><img data-piece-art="0" alt=""> Wall</button>
              <button type="button" data-kind="2"><kbd data-bind-label="floor">F2</kbd><img data-piece-art="1" alt=""> Floor</button>
              <button type="button" data-kind="3"><kbd data-bind-label="ramp">F3</kbd><img data-piece-art="2" alt=""> Ramp</button>
              <button type="button" data-kind="4"><kbd data-bind-label="cone">F4</kbd><img data-piece-art="3" alt=""> Cone</button>
            </div>
          </div>
          ${arcadeHud}
          <span class="bb-reticle" aria-hidden="true"></span>
          <div class="bb-toast" role="status" data-note hidden></div>
          <div class="bb-overlay bb-pause" data-pause hidden><section class="bb-modal-card" aria-label="Pause menu">
            <h3>Pause menu</h3><button type="button" data-resume>Resume</button>
            <button type="button" data-open-settings>Settings</button><button type="button" data-pause-restart>Restart</button>
            <button type="button" data-lobby-return>Return to Lobby</button>
          </section></div>
          ${lobbyMarkup}
          ${settingsMarkup()}
          ${controllerMarkup()}
          <div class="bb-pad-prompts" data-pad-prompts hidden aria-live="polite"></div>
        </div>
        <div class="bb-controls" id="bb-controls">
          <p><b data-bind-label="w a s d"></b> Move <b data-bind-label="shift"></b> Sprint <b data-bind-label="crouch"></b> Crouch <b data-bind-label="jump"></b> Jump <b data-bind-label="pause"></b> Pause</p>
          <p><b data-bind-label="build"></b> Build <b data-bind-label="primary"></b> Use / place <b data-bind-label="rotate"></b> Rotate <b data-bind-label="alternate"></b> Material <b data-bind-label="edit"></b> Edit <b data-bind-label="inventory"></b> Inventory</p>
        </div>
        <p class="bb-feedback" role="status" data-feedback>Drag the arena or capture the mouse to look around.</p>
      </div>
    </section>`;
  const canvas = root.querySelector('canvas');
  const feedback = root.querySelector('[data-feedback]');
  const capture = root.querySelector('[data-capture]');
  const materials = root.querySelector('[data-materials]');
  const piece = root.querySelector('[data-piece]');
  const note = root.querySelector('[data-note]');
  const count = root.querySelector('[data-count]');
  const clear = root.querySelector('[data-clear]');
  const buildBar = root.querySelector('[data-build-bar]');
  const material = root.querySelector('[data-build-material]');
  const pieceButtons = [...root.querySelectorAll('[data-kind]')];
  const shell = root.querySelector('.bb-shell');
  const pauseLayer = root.querySelector('[data-pause]');
  const fullscreen = root.querySelector('[data-fullscreen]');
  const prefs = readSettings();
  const padPrefs = readPad();
  const padPanel = root.querySelector('[data-controller]');
  const padPrompts = root.querySelector('[data-pad-prompts]');
  const lobbyPanel = root.querySelector('[data-lobby]');
  const settingsPanel = root.querySelector('[data-settings]');
  const locker = root.querySelector('[data-locker]');
  const loading = root.querySelector('[data-loading]');
  const compass = root.querySelector('[data-compass]');
  const bearing = root.querySelector('[data-bearing]');
  const ticks = root.querySelector('[data-compass-ticks]');
  const fpsLabel = root.querySelector('[data-fps]');
  const speedMeter = root.querySelector('[data-speed-meter]');
  const readyMeter = root.querySelector('[data-ready-meter]');
  const statusMove = root.querySelector('[data-status-move]');
  const statusItem = root.querySelector('[data-status-item]');
  const shield = root.querySelector('[data-shield-meter]');
  const shieldLabel = root.querySelector('[data-status-shield]');
  const arenaChoice = root.querySelector('[data-arena-choice]');
  const modeButtons = [...root.querySelectorAll('[data-arena-mode]')];
  const slotButtons = [...root.querySelectorAll('[data-slot]')].map(button => ({
    button, number: Number(button.dataset.slot), inHotbar: !!button.closest('[data-hotbar]')
  }));
  const difficulty = root.querySelector('[data-difficulty]');
  const cpuDrill = root.querySelector('[data-cpu-drill]');
  const matchLine = root.querySelector('[data-match-line]');
  const cpuOptions = root.querySelector('[data-cpu-options]');
  const playerScore = root.querySelector('[data-player-score]');
  const cpuScore = root.querySelector('[data-cpu-score]');
  const timer = root.querySelector('[data-timer]');
  const countdown = root.querySelector('[data-countdown]');
  const result = root.querySelector('[data-result]');
  const resultTitle = root.querySelector('[data-result-title]');
  const resultScore = root.querySelector('[data-result-score]');
  const online = root.querySelector('[data-online-preview]');
  const netBar = root.querySelector('[data-net-bar]');
  const netBrief = root.querySelector('[data-net-brief]');
  const opponent = root.querySelector('[data-opponent]');
  const inventory = root.querySelector('[data-inventory]');
  const inventoryMaterials = root.querySelector('[data-inventory-materials]');
  let playlistMode = 'free', seat = 0, onlineSlot = 2, onlineRound = -1;
  let inRoom = false, placementKey = '', placementCommand;
  let state = createRound(engine, playlistMode, difficulty.value, starterArena(prefs.arena,showcase));
  const physics = createPhysics();
  const building = createBuilding(physics);
  const audio = createBuildAudio();
  const arena = createArena(canvas, state, physics, prefs);
  if (!arena) {
    feedback.textContent = 'WebGL 2 is unavailable in this browser. Enable graphics acceleration or open Build Battle in Live Arena for the previous version.';
    for (const control of root.querySelectorAll('button, input, select')) control.disabled = true;
    return () => {};
  }
  const events = new AbortController();
  const options = { signal: events.signal };
  const look = { yaw: 0, pitch: DEFAULT_PITCH };
  const aimTarget = { ...look };
  const pressed = new Set();
  const selection = { k: 1, rotation: 0, material: 0 };
  let mode = 'harvest', edit, held = false, message = '', messageUntil = 0;
  let inputLayout, axes, padPlacement, padClock, promptContext, controllerOpener;
  let stroke, lastSample, lastAimFrame, drag = null, last, frame, lost = false, paused = false, lobby = true, nextPaint = 0;
  let loadingUntil = 0, painted = 0, fpsAt = 0, heading = -1;
  let backdropAt = -Infinity;
  const locked = () => document.pointerLockElement === canvas;
  const soundOn = () => typeof store === 'undefined' || store.d.settings.sound;
  const canAct = () => !lobby && settingsPanel.hidden && state.match.phase === 'play' && inventory.hidden &&
    (playlistMode !== 'online' || (inRoom && online.hidden && room.healthy()));
  const label = (element, text) => { if (element.textContent !== text) element.textContent = text; };
  const focus = () => canvas.focus({ preventScroll: true });
  const clearInput = () => {
    pressed.clear();
    padPlacement = axes = undefined;
    pad.clear();
    stroke = lastSample = lastAimFrame = undefined;
    held = false;
    placementKey = '';
    if (playlistMode !== 'online') state.p[0].jumpBuffer = 0;
    drag = null;
  };

  const net = createOnlineMatch(() => createRound(engine, 'online', 'normal', showcase), physics, building);
  const room = mountRoom(online, {
    receive(next) {
      const newRound = next.round !== onlineRound;
      net.receive(next);
      seat = next.seat;
      inRoom = next.phase === 'playing' || next.phase === 'result';
      if (newRound && next.phase === 'playing') {
        onlineRound = next.round;
        onlineSlot = next.frame?.p[seat]?.slot || 2;
        selectSlot(onlineSlot);
        look.yaw = aimTarget.yaw = next.frame?.p[seat]?.a ?? (seat ? Math.PI : 0);
        look.pitch = aimTarget.pitch = DEFAULT_PITCH;
        arena.reset();
        online.hidden = true;
        focus();
      }
      if (next.phase === 'closed') online.hidden = false;
      label(opponent, next.players[1 - seat]?.name || 'Rival');
    },
    request: net.request,
    sent: net.sent,
    leaving() {
      inRoom = false;
      netBar.hidden = true;
      onlineRound = -1;
      online.hidden = false;
    },
    readyToPlay(next, healthy, latency) {
      netBar.hidden = !inRoom;
      if (next.phase === 'playing') {
        label(netBrief, healthy ? (latency === undefined ? 'Connected' :
          Math.round(latency) + ' ms · ' + (latency < 150 ? 'Good' : latency < 325 ? 'Fair' : 'Slow')) :
          'Waiting for connection');
      } else label(netBrief, next.phase === 'result' ? 'Round complete' : '');
    }
  });

  root.querySelector('[data-room-open]').addEventListener('click', () => {
    online.hidden = !online.hidden;
    if (locked()) document.exitPointerLock();
    clearInput();
    if (online.hidden) focus();
    else root.querySelector('[data-room-leave]').focus();
  }, options);

  const config = createSettings(prefs, applyPrefs);
  const padUI = mountController(padPanel,padPrefs,options,()=>{ clearInput(); renderPrompts(); });
  const pad = createPad(padPrefs,{device:setDevice,disconnect(){releasePad();setDevice();},
    menu:padMenu,capturing:padUI.capture,capture:padUI.buttons,look(x,y){ aim(x,y*(prefs.invert?-1:1)); },down:padDown,up:padUp});
  const settings = mountSettings(settingsPanel, prefs, config, options);

  function art() {
    const previews = arena.thumbnails();
    for (const image of root.querySelectorAll('[data-item-art], [data-piece-art], [data-tool-art]')) {
      if (image.dataset.itemArt !== undefined) image.src = previews.items[Number(image.dataset.itemArt)];
      if (image.dataset.pieceArt !== undefined) image.src = previews.pieces[Number(image.dataset.pieceArt)];
      if (image.dataset.toolArt !== undefined) image.src = previews.tools[Number(image.dataset.toolArt)];
    }
    for (const name of root.querySelectorAll('[data-item-name="0"]')) label(name,TOOLS[prefs.tool][0]);
    for (const button of root.querySelectorAll('[data-slot="1"]')) button.setAttribute('aria-label', 'Slot 1, ' + TOOLS[prefs.tool][0]);
  }

  function applyPrefs(key) {
    arena.configure(key);
    backdropAt = -Infinity;
    arenaChoice.value = prefs.arena;
    label(lobbyPanel.querySelector('[data-lobby-title]'),ARENAS[prefs.arena].name);
    label(lobbyPanel.querySelector('[data-arena-detail]'),ARENAS[prefs.arena].detail);
    audio.levels(prefs);
    if (['all','binds'].includes(key)) clearInput();
    if (['all','tool','finish'].includes(key)) art();
    shell.dataset.reticle = prefs.reticle.toLowerCase();
    shell.style.setProperty('--bb-hud-scale',String(prefs.hudSize/100));
    shell.classList.toggle('bb-color-friendly',prefs.accessibleColors);
    shell.classList.toggle('bb-reduced',prefs.reduced);
    shell.querySelector('.bb-controls').hidden = !prefs.hints;
    compass.hidden = !prefs.compass;
    fpsLabel.hidden = !prefs.fps;
    renderPrompts();
    for (const button of locker.querySelectorAll('[data-cosmetic]')) {
      button.setAttribute('aria-pressed',String(prefs[button.dataset.cosmetic] === Number(button.dataset.cosmeticIndex)));
    }
  }
  applyPrefs('all');
  arenaChoice.addEventListener('change', () => config.set('arena',arenaChoice.value),options);

  const padMode = () => edit ? 'editing' : mode==='build' ? 'building' : 'gameplay';
  function setDevice(layout){
    if(inputLayout===layout)return;
    inputLayout=layout;
    renderPrompts();
  }
  function prompt(id){
    if(!inputLayout)return config.label(id);
    if(['w','a','s','d'].includes(id))return 'Left stick';
    const bind=padPrefs.binds[padMode()][id==='shift'?'sprint':id];
    return bind===undefined?'—':padName(bind,inputLayout);
  }
  function renderPrompts(){
    for(const entry of root.querySelectorAll('[data-bind-label]')){
      const ids=entry.dataset.bindLabel.split(' ');
      label(entry,inputLayout&&ids[0]==='w'?'Left stick':ids.map(prompt).join(' '));
    }
    padPrompts.hidden=!inputLayout||!prefs.hints;
    label(padPrompts,inputLayout ? padMode()==='editing' ?
      prompt('primary')+' Sweep cells · '+prompt('edit')+' Confirm · '+prompt('alternate')+' Reset' :
      padMode()==='building' ? (padPrefs.binds.building.pieceNext === undefined ? ['wall','floor','ramp','cone'].map((id,i)=>prompt(id)+' '+PIECES[i]).join(' · ') : prompt('piecePrevious')+' / '+prompt('pieceNext')+' Cycle · '+prompt('primary')+' Place') :
      lobby||paused||!online.hidden||!inventory.hidden||!settingsPanel.hidden||!padPanel.hidden ?
      ['up','down','select','back'].map(id=>padName(padPrefs.binds[inventory.hidden?'menu':'inventory'][id],inputLayout)).join(' / ')+' · Navigate / Select / Back' :
      prompt('jump')+' Jump · '+prompt('build')+' Build · '+prompt('inventory')+' Inventory · '+prompt('pause')+' Pause' : '');
  }
  function padMenu(id){
    if(padUI.capture())return;
    const scope=[padPanel,settingsPanel,locker,online,inventory,result,pauseLayer,lobbyPanel].find(el=>!el.hidden);
    if(!scope)return;
    if(id==='back'){
      if(scope===padPanel)openPad(false);
      else if(scope===settingsPanel)settingsOpen(false);
      else if(scope===locker)locker.querySelector('[data-locker-close]').click();
      else if(scope===inventory)setInventory(false);
      else if(scope===pauseLayer)setPaused(false);
      else if(scope===online) {
        if(inRoom)root.querySelector('[data-room-open]').click();
        else showLobby();
      }else if(scope===result)showLobby();
      return;
    }
    navigatePad(scope,id);
  }
  function openPad(open, page, opener){
    if(open){padUI.page(page);controllerOpener=opener;}
    padPanel.hidden=!open;
    clearInput();
    if(open)padPanel.querySelector('[data-pad-close]').focus();
    else {padUI.cancel();(controllerOpener || settingsPanel.querySelector('[data-open-controller]')).focus();}
    renderPrompts();
  }
  function releasePad(){
    axes=undefined;
    if(padPlacement){held=false;placementKey='';padPlacement=undefined;}
    if(stroke?.controller)stroke=lastSample=undefined;
  }
  function padDown(id,context){
    if(id==='cancel'&&edit){edit=undefined;stroke=undefined;return;}
    if(id==='primary'&&edit){
      edit.point=null;
      if(padPrefs.editToggle&&stroke?.controller){padUp(id,context,true);return;}
      primary();
      if(stroke)stroke.controller=true;
      return;
    }
    if(context==='building'&&pieces.includes(id)&&canAct()){
      const alreadySelected = selection.k === pieces.indexOf(id)+1;
      action(id);
      if(!padPrefs.instantBuild && !alreadySelected)return;
      if(padPrefs.buildToggle&&held&&padPlacement===id){held=false;padPlacement=undefined;return;}
      primary();
      padPlacement=id;
      return;
    }
    if(id==='primary'&&context==='building'&&padPrefs.buildToggle&&held){held=false;padPlacement=undefined;return;}
    action(id);
    if(id==='primary'&&held)padPlacement=id;
    renderPrompts();
  }
  function padUp(id,context,force=false){
    if(id===padPlacement&&!padPrefs.buildToggle){held=false;placementKey='';padPlacement=undefined;}
    if(id==='primary'&&context==='editing'&&stroke?.controller&&(!padPrefs.editToggle||force)){
      if(stroke?.visited&&prefs.confirmRelease&&canAct())toggleEdit();
      stroke=lastSample=undefined;
    }
  }

  function settingsOpen(open) {
    settingsPanel.hidden = !open;
    clearInput();
    renderPrompts();
    if (open) {
      if (locked()) document.exitPointerLock();
      settingsPanel.querySelector('[data-settings-close]').focus();
    } else {
      settings.cancel();
      if (!lobby && !paused) focus();
      else if (paused) root.querySelector('[data-resume]').focus();
      else lobbyPanel.querySelector('[data-open-settings]').focus();
    }
  }

  function showLobby() {
    lobby = true;
    backdropAt = -Infinity;
    lobbyPanel.hidden = false;
    shell.classList.add('bb-at-lobby');
    loading.hidden = true;
    resetRound('free');
    lobbyPanel.querySelector('[data-arena-mode="free"]').focus();
  }

  function startMode(next, gesture = false) {
    lobby = false;
    lobbyPanel.hidden = true;
    shell.classList.remove('bb-at-lobby');
    loadingUntil = performance.now() + (prefs.reduced ? 90 : 270);
    loading.hidden = false;
    resetRound(next);
    if (gesture && soundOn()) audio.cue('menu');
    if (gesture && next !== 'online' && prefs.captureOnStart) capture.click();
  }

  function aim(dx, dy) {
    aimTarget.yaw += dx;
    aimTarget.pitch = limitPitch(aimTarget.pitch + dy);
  }

  function setPaused(value) {
    paused = value;
    pauseLayer.hidden = !paused;
    clearInput();
    renderPrompts();
    if (paused) {
      if (locked()) document.exitPointerLock();
      root.querySelector('[data-resume]').focus();
    }
    else focus();
  }

  function say(text, time = 1.45) {
    message = text;
    messageUntil = state.time + time;
  }

  function selectSlot(slot, next = slot === 1 ? 'harvest' : 'equipment') {
    if (playlistMode === 'online') onlineSlot = slot;
    else {
      const player = state.p[0];
      player.slot = slot;
      player.harvestAt = undefined;
      player.action = undefined;
    }
    mode = next;
    padPlacement = undefined;
    held = false;
    placementKey = '';
    edit = undefined;
    renderPrompts();
  }

  function setInventory(open) {
    inventory.hidden = !open;
    clearInput();
    renderPrompts();
    if (open) {
      edit = undefined;
      if (locked()) document.exitPointerLock();
      root.querySelector('[data-inventory-close]').focus();
    } else focus();
  }

  const practiceOutput=root.querySelector('[data-practice-course]');
  let recordedWin = false, course=null;
  function scoreCourse(tile,edited) {
    if(!course || course.finished) return;
    scorePracticeCourse(course,tile,edited);
    if(course.finished) {
      const records=store.d.saves.buildBattleCourses ||= {};
      const duration=Math.round(state.time*1000);
      if(!records[playlistMode] || duration<records[playlistMode]) {
        records[playlistMode]=duration;store.save();
      }
      course.time=state.time;
      say('Course complete');
    }
  }
  function resetRound(next = playlistMode) {
    recordedWin = false;
    if (soundOn() && !lobby) audio.unlock();
    if (locked()) document.exitPointerLock();
    clearInput();
    inventory.hidden = true;
    if (next !== 'online') room.close();
    playlistMode = next;
    course=null;
    practiceOutput.hidden=true;
    const training=['edit-course','build-course'].includes(next);
    online.hidden = next !== 'online';
    for (const button of modeButtons) button.setAttribute('aria-pressed', String(button.dataset.arenaMode === next));
    clear.hidden = next !== 'free';
    cpuOptions.hidden = next !== 'cpu';
    matchLine.hidden = next !== 'cpu';
    shell.dataset.playlist = next;
    const map = next === 'online' ? 'alpine' : prefs.arena;
    label(root.querySelector('[data-arena-title]'),ARENAS[map].name);
    label(loading,'Loading ' + ARENAS[map].name + '…');
    arena.environment(map);
    if (next === 'online') {
      onlineRound = -1;
      countdown.hidden = result.hidden = true;
      netBar.hidden = true;
      setPaused(false);
      room.open(roomCode);
      roomCode = undefined;
      root.querySelector('[data-room-create]').focus();
      return;
    }
    netBar.hidden = true;
    seat = 0;
    label(opponent, next==='cpu' && cpuDrill.value==='tracking'?'Target':'CPU');
    state = createRound(engine, training?'free':next, difficulty.value, starterArena(map,showcase),cpuDrill.value);
    if(training) {
      course=createPracticeCourse(state,next);
      practiceOutput.hidden=false;
    }
    selectSlot(state.p[0].slot);
    selection.rotation = 0;
    say('');
    look.yaw = aimTarget.yaw = 0;
    look.pitch = aimTarget.pitch = DEFAULT_PITCH;
    arena.reset();
    setPaused(false);
  }

  function play(materialIndex, editing = false) {
    if (soundOn()) audio.play(materialIndex, editing);
    if(inputLayout)pad.vibration(editing?.13:.18);
  }

  const placementState = () => (playlistMode === 'online' && net.placementState()) || state;

  function preview() {
    const { p, tiles } = placementState();
    const aim = playlistMode === 'online' ? controls() : look;
    return { ...placementTarget(p[seat],aim,selection,tiles),owner:seat };
  }

  function checkPlacement(tile) {
    return building.check(placementState(), tile);
  }

  function place(tile = preview()) {
    if (playlistMode === 'online') {
      const reason = checkPlacement(tile);
      const key = pieceSlot(tile) + ':' + tile.k + ':' + tile.r + ':' + tile.material;
      if (reason) return reason;
      if (placementKey !== key) {
        const command = net.command('place', { ...selection, cell: [tile.x, tile.y, tile.l] }, controls());
        if (command) {
          placementCommand = command;
          placementKey = key;
        }
      }
      return '';
    }
    const reason = building.place(state, tile);
    if (!reason) {
      play(tile.material);
      say(PIECES[tile.k - 1] + ' placed', .65);
      scoreCourse(tile,false);
    }
    return reason;
  }

  function toggleEdit() {
    if (edit) {
      stroke = lastSample = undefined;
      if (playlistMode === 'online') {
        if (net.command('edit', { tile: pieceSlot(edit.tile), previous: edit.tile.mask || 0, mask: edit.mask }, controls())) {
          edit = undefined;
        }
        return;
      }
      const reason = building.edit(state, edit.tile, edit.mask);
      if (reason) say(reason);
      else {
        play(edit.tile.material ?? edit.tile.owner, true);
        say('Edit confirmed');
        scoreCourse({...edit.tile,mask:edit.mask},true);
        edit = undefined;
      }
      return;
    }

    const tile = arena.pickStructure(state, seat);
    if (!tile) {
      say('Aim at a nearby structure to edit');
      return;
    }
    if (playlistMode === 'online' && tile.owner !== seat) {
      say('You can edit your own pieces');
      return;
    }
    held = false;
    stroke = lastSample = undefined;
    edit = { tile, mask: tile.mask || 0 };
    say('');
  }

  function action(id) {
    const slot = playlistMode === 'online' ? onlineSlot : state.p[0].slot;
    if (id === 'pause') {
      if (!padPanel.hidden) return openPad(false);
      if (!settingsPanel.hidden) return settingsOpen(false);
      if (!locker.hidden) { locker.hidden = true; return; }
      if (!inventory.hidden) return setInventory(false);
      if (edit) { edit = undefined; say('Edit cancelled'); return; }
      if (!lobby && online.hidden) setPaused(!paused);
    } else if (id === 'settings') settingsOpen(settingsPanel.hidden);
    else if (id === 'fullscreen') fullscreen.click();
    else if (id === 'capture') capture.click();
    else if (id === 'restart' && !lobby) resetRound(playlistMode);
    else if (id === 'clear' && !lobby && playlistMode === 'free') clear.click();
    else if (id === 'lobby' && !lobby) showLobby();
    else if (id === 'rematch' && !result.hidden) root.querySelector('[data-rematch]').click();
    else if (!lobby && !paused && settingsPanel.hidden && online.hidden) {
      if (id === 'inventory' && state.match.phase !== 'result') setInventory(inventory.hidden);
      else if (id.startsWith('slot')) {
        selectSlot(Number(id.slice(4)));
        if (!inventory.hidden) setInventory(false);
      } else if (inventory.hidden) {
        if (id === 'next' || id === 'previous') selectSlot((slot - 1 + (id === 'next' ? 1 : -1) + ITEMS.length) % ITEMS.length + 1);
        else if (id === 'jump' && canAct()) {
          if (playlistMode === 'online') net.command('jump', {}, controls());
          else state.p[0].jumpBuffer = .125;
        } else if (id === 'build') {
          if (soundOn()) audio.unlock();
          selectSlot(slot, mode === 'build' ? (slot === 1 ? 'harvest' : 'equipment') : 'build');
        } else if (id === 'primary' && canAct()) primary();
        else if (id === 'alternate' && mode === 'build' && canAct()) {
          if (edit) {
            stroke = lastSample = undefined;
            edit.mask = 0;
            say('Draft reset · ' + config.label('edit') + ' to restore the structure');
          } else selection.material = (selection.material + 1) % MATERIALS.length;
        } else if (id === 'interact' && mode === 'harvest' && canAct()) primary(false);
        else if (mode === 'build') {
          const kind = pieces.indexOf(id);
          if (id === 'edit' && canAct()) toggleEdit();
          else if (!edit && (id==='pieceNext'||id==='piecePrevious')) {
            selection.k = (selection.k - 1 + (id==='pieceNext'?1:3)) % 4 + 1;
            placementKey = '';
          } else if (!edit && kind >= 0) { selection.k = kind + 1; placementKey = ''; }
          else if (!edit && id === 'rotate') selection.rotation = (selection.rotation + 1) % 4;
        }
      }
    }
  }

  function primary(continuous = true) {
    if (soundOn()) audio.unlock();
    if (mode === 'build') {
      if (edit) {
        stroke = { selected: undefined, visited: 0 };
        lastSample = undefined;
        paintEdit(edit.point);
      } else {
        held = continuous && prefs.continuousBuild;
        const reason = place();
        if (reason) say(reason,.65);
      }
    } else {
      const aim = arena.aim(state,seat);
      if (playlistMode === 'online') net.command('use',aim,controls());
      else useSelected(state,aim);
    }
  }

  function paintEdit(point, direction) {
    if (!stroke || !edit) return;
    const index = arena.pickCell(state.p[seat],point,edit.tile,direction);
    if (index < 0) return;
    const bit = 1 << index;
    if (stroke.visited & bit) return;
    stroke.visited |= bit;
    stroke.selected ??= !(edit.mask & bit);
    if (stroke.selected) edit.mask |= bit;
    else edit.mask &= ~bit;
  }

  function editPointer(event) {
    const box = canvas.getBoundingClientRect();
    const point = { x: (event.clientX - box.left) / box.width * 2 - 1, y: 1 - (event.clientY - box.top) / box.height * 2 };
    edit.point = point;
    if (stroke && lastSample) {
      const steps = Math.min(28, Math.ceil(Math.hypot(point.x-lastSample.x,point.y-lastSample.y) / .036));
      for (let i=1;i<steps;i++) paintEdit({
        x: lastSample.x + (point.x-lastSample.x)*i/steps,
        y: lastSample.y + (point.y-lastSample.y)*i/steps
      });
    }
    paintEdit(point);
    lastSample = point;
  }

  function announceEvents(cues) {
    for (const event of cues) {
      const { kind, source, material } = event;
      if (source === seat && kind === 'harvest') say(harvestLabel(material));
      if (source === seat && kind === 'miss') say('Move closer and face a resource');
      if (source === seat && kind === 'edit') say('Edit confirmed');
      if (source === seat && kind === 'blockedEdit') say('Edit was blocked');
      if (kind === 'blockedBuild') {
        if (source === seat && placementKey && event.command === placementCommand) {
          placementKey = '';
          say(event.reason, .55);
        }
        continue;
      }
      if (kind === 'tag') {
        say(source === seat ? 'Paint tag +1' : 'You were tagged', .85);
        if(inputLayout)pad.vibration(source===seat?.19:.35);
      }
      if (kind === 'build' || kind === 'edit') play(material, kind === 'edit');
      else if (soundOn() && !['miss', 'blockedEdit'].includes(kind) && (source === seat || kind === 'tag')) audio.cue(kind, material);
    }
  }

  function renderMatch() {
    const match = state.match;
    if(course) {
      const objective=course.edit?'Confirm an opening in each wall':'Place a wall, ramp and elevated floor';
      const best=store.d.saves.buildBattleCourses?.[playlistMode];
      const duration=(course.time ?? state.time).toFixed(1)+' s';
      label(practiceOutput,course.finished?'Completed in '+duration+(best?' · Best '+(best/1000).toFixed(1)+' s':''):
        objective+' · '+course.completed.size+'/'+course.target+' · '+duration);
    }
    countdown.hidden = match.phase !== 'countdown' || (playlistMode === 'online' && !online.hidden);
    if (!countdown.hidden) {
      const value = String(Math.max(1, Math.ceil(match.countdown)));
      if (countdown.textContent !== value) {
        label(countdown,value);
        if (!prefs.reduced && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          countdown.animate([{ opacity:.35, scale:'1.10' }, { opacity:1, scale:'1' }], { duration:260, easing:'ease-out' });
        }
      }
    }
    result.hidden = match.phase !== 'result' || (playlistMode === 'online' && !online.hidden);
    if (!result.hidden) {
      if (playlistMode === 'cpu' && match.drill==='duel' && match.winner === 0 && !recordedWin) {
        recordedWin = true;
        submit('buildbattle', best('buildbattle') + 1);
      }
      label(resultTitle, match.winner === -1 ? 'Draw' : match.winner === seat ? 'You win' : match.mode === 'cpu' ? 'CPU wins' : opponent.textContent + ' wins');
      label(resultScore, state.p[seat].score + ' – ' + state.p[1 - seat].score + ' · First to ' + SCORE_LIMIT + ' tags');
    }
    if (match.mode === 'free') return;
    matchLine.hidden = playlistMode === 'online' && !online.hidden;
    const remaining = Math.ceil(match.remaining);
    label(playerScore, String(state.p[seat].score));
    label(cpuScore, String(state.p[1 - seat].score));
    label(timer, Math.floor(remaining / 60) + ':' + String(remaining % 60).padStart(2, '0'));
  }

  const down = id => prefs.binds[id].some(code => pressed.has(code));
  const moveState = () => new Set(movements.filter(id=>down(id)||
    (id==='shift'||id==='crouch')&&inputLayout&&pad.held(id==='shift'?'sprint':id,padMode())));
  function mixedAxes(keys) {
    if(!axes)return undefined;
    const [right,forward]=axes;
    return [keys.has('a')||keys.has('d') ? Number(keys.has('d'))-Number(keys.has('a')) : right,
      keys.has('w')||keys.has('s') ? Number(keys.has('w'))-Number(keys.has('s')) : forward];
  }
  function controls(keys = moveState()) {
    const blocked = paused || !settingsPanel.hidden || !online.hidden || !inventory.hidden;
    if (blocked) keys = new Set();
    return encodeControls(keys, look.yaw, look.pitch, onlineSlot, mode === 'build',blocked?undefined:mixedAxes(keys));
  }

  function drawBackdrop(now) {
    // Keep the lobby responsive while avoiding full-speed animation behind menus.
    if (now - backdropAt < (prefs.reduced ? 250 : 50)) return;
    backdropAt = now;
    arena.lobby(now);
  }

  function update(now) {
    frame = requestAnimationFrame(update);
    if (document.hidden) return;
    const menu = lobby||paused||!settingsPanel.hidden||!padPanel.hidden||!locker.hidden||!online.hidden||!inventory.hidden||!result.hidden;
    const padSample=pad.poll(now,padClock===undefined?0:Math.min(.05,(now-padClock)/1000),padMode(),menu ? inventory.hidden ? 'menu' : 'inventory' : null);
    padClock=now;
    axes=!menu&&padSample.left.some(Boolean)?[padSample.left[0],-padSample.left[1]]:undefined;
    padUI.sample(padSample);
    if (now + .8 < nextPaint && prefs.limit) return;
    nextPaint = prefs.limit ? Math.max(now - 2, nextPaint) + 1000 / prefs.limit : 0;
    const dt = last === undefined ? 0 : Math.min((now - last) / 1000, .05);
    last = now;
    if (lost) return;
    if (!loading.hidden && now >= loadingUntil) loading.hidden = true;
    if (lobby) { drawBackdrop(now); return; }
    if (now - fpsAt >= 500) {
      label(fpsLabel, fpsAt ? Math.round(painted * 1000 / (now - fpsAt)) + ' FPS' : 'Measuring FPS');
      painted = 0;
      fpsAt = now;
    }
    const remote = playlistMode === 'online';
    if (remote && !inRoom) { drawBackdrop(now); return; }
    const blocked = paused || !inventory.hidden || !settingsPanel.hidden;
    const turn = Number(down('lookRight')) - Number(down('lookLeft'));
    const tilt = Number(down('lookDown')) - Number(down('lookUp'));
    aim(turn * dt * 1.9, tilt * dt * .95);
    const ease = prefs.cameraSmoothing ? 1 - Math.exp(-(edit?57:mode==='build'?46:34) * dt) : 1;
    look.yaw += (aimTarget.yaw - look.yaw) * ease;
    const turns = Math.trunc(look.yaw / TAU) * TAU;
    look.yaw -= turns;
    aimTarget.yaw -= turns;
    look.pitch += (aimTarget.pitch - look.pitch) * ease;
    const keys = moveState();
    const wasPlaying = state.match.phase === 'play';
    if (remote) state = net.tick(controls(keys), dt, room.healthy()) || state;
    else if (!blocked) tickRound(state, keys, look.yaw, dt, physics, building,mixedAxes(keys));
    if (wasPlaying && state.match.phase === 'result') {
      clearInput();
      edit = undefined;
      if (locked()) document.exitPointerLock();
    }
    announceEvents(remote ? net.takeEvents() : state.cues.splice(0));
    if (remote && !room.healthy() && state.match.phase !== 'result') label(netBrief, 'Waiting for connection');
    const active = mode === 'build' && state.match.phase !== 'result';
    const target = active && !edit ? preview() : null;
    let reason = target ? checkPlacement(target) : '';
    if (target && held && !reason && canAct()) {
      place(target);
      reason = checkPlacement(target);
    }
    arena.draw(state, look, dt, { target, valid: !reason, building: active, edit, seat });
    if (edit && stroke && (locked() || stroke.controller)) {
      // Sample intermediate view angles when a fast turn crosses the edit grid.
      if (lastAimFrame) {
        const yawStep = Math.atan2(Math.sin(look.yaw-lastAimFrame.yaw), Math.cos(look.yaw-lastAimFrame.yaw));
        const pitchStep = look.pitch-lastAimFrame.pitch;
        const samples = Math.min(12, Math.ceil(Math.hypot(yawStep,pitchStep)/.025));
        for (let i=1;i<samples;i++) paintEdit(null, {
          yaw:lastAimFrame.yaw+yawStep*i/samples, pitch:lastAimFrame.pitch+pitchStep*i/samples
        });
      }
      paintEdit(null);
      lastAimFrame = { ...look };
    } else lastAimFrame = undefined;
    painted++;
    const player = state.p[seat];
    updateHud(player);
    const selectedSlot = remote ? onlineSlot : player.slot;
    const stock = MATERIALS.map((kind, i) => kind + ' ' + player.materials[i]).join(' · ');
    label(materials, state.match.mode === 'free' && active ? materialCounters : stock);
    label(inventoryMaterials, stock);
    for (const { button, number, inHotbar } of slotButtons) {
      const selected = String((!active || !inHotbar) && number === selectedSlot);
      if (button.getAttribute('aria-pressed') !== selected) button.setAttribute('aria-pressed', selected);
    }
    renderMatch();
    if (wasPlaying && state.match.phase === 'result') root.querySelector('[data-rematch]').focus();
    label(count, state.tiles.length + (state.tiles.length === 1 ? ' structure' : ' structures'));
    const marked = edit ? edit.mask.toString(2).replace(/0/g,'').length : 0;
    label(piece, edit ? 'Editing ' + PIECES[edit.tile.k - 1].toLowerCase() + ' · ' + marked + ' marked' : active ?
      PIECES[selection.k - 1] + ' · Level ' + (target.l + 1) : ITEMS[selectedSlot - 1].name);
    buildBar.hidden = !active;
    label(material, MATERIALS[selection.material]);
    for (const option of pieceButtons) {
      const selected = String(Number(option.dataset.kind) === selection.k);
      if (option.getAttribute('aria-pressed') !== selected) option.setAttribute('aria-pressed', selected);
    }
    if(inputLayout&&promptContext!==padMode()){promptContext=padMode();renderPrompts();}
    const status = state.time < messageUntil && message ? message : edit ?
      prompt('primary') + ' sweep to mark or restore · ' + prompt('edit') + ' to confirm · ' + prompt('alternate') + ' to reset' :
      active ? reason : player.nt > 0 ? player.note : '';
    if (note.textContent !== status) {
      note.textContent = status;
      note.hidden = !status;
    }
  }

  function updateHud(player) {
    const degrees = Math.round(((look.yaw * 180 / Math.PI) % 360 + 360) % 360) % 360;
    if (degrees !== heading) {
      heading = degrees;
      const cardinals = ['N','NE','E','SE','S','SW','W','NW'];
      const center = Math.round(degrees / 45);
      label(bearing, cardinals[center % 8] + ' ' + String(degrees).padStart(3,'0') + '°');
      label(ticks, [-2,-1,0,1,2].map(offset => cardinals[(center + offset + 8) % 8]).join('  ·  '));
    }
    const speed = Math.hypot(player.vx || 0,player.vy || 0);
    const refill = Math.max(0,(player.readyAt || 0) - state.time);
    const protection = Math.max(0,(player.safeUntil || 0) - state.time);
    label(shieldLabel,protection ? 'Tag shield active' : 'Tag shield');
    shield.style.transform = 'scaleX(' + Math.min(1,protection/.78) + ')';
    label(statusMove, !player.ground ? 'Airborne' : player.crouched ? 'Crouched' : player.sprinting ? 'Sprinting' : 'Mobility');
    label(statusItem, refill > .02 ? 'Recharging' : mode === 'build' ? 'Build mode' : 'Item ready');
    speedMeter.style.transform = 'scaleX(' + Math.min(1,speed / 7.6) + ')';
    readyMeter.style.transform = 'scaleX(' + (1 - Math.min(1,refill / .76)) + ')';
  }

  function release(code) {
    pressed.delete(code);
    if (config.action(code) === 'primary' && !down('primary') && !stroke?.controller && !padPlacement) {
      if (edit && stroke?.visited && prefs.confirmRelease && canAct()) toggleEdit();
      stroke = lastSample = undefined;
      held = false;
      placementKey = '';
    }
  }

  shell.addEventListener('keydown', event => {
    setDevice();
    const id = config.action(event.code);
    if (!id || event.metaKey || event.ctrlKey && id !== 'crouch' && !down('crouch')) return;
    if (event.code === 'Escape' && locked()) return;
    if (event.code==='Escape' && !padPanel.hidden) {event.preventDefault();openPad(false);return;}
    const onCanvas = event.target === canvas;
    if (!onCanvas && id !== 'pause' && (inventory.hidden || !id.startsWith('slot') && id !== 'inventory')) return;
    if (!inventory.hidden && event.code === 'Tab') {
      const buttons = [...inventory.querySelectorAll('button')];
      if (event.target === (event.shiftKey ? buttons[0] : buttons.at(-1))) {
        event.preventDefault();
        (event.shiftKey ? buttons.at(-1) : buttons[0]).focus();
      }
      return;
    }
    if (event.target.closest('input, select') && id !== 'pause') return;
    event.preventDefault();
    if (!event.repeat) {
      pressed.add(event.code);
      action(id);
    }
  }, options);
  window.addEventListener('keyup', event => release(event.code), options);
  window.addEventListener('blur', clearInput, options);
  document.addEventListener('visibilitychange', () => {
    last = padClock = undefined;
    nextPaint = 0;
    clearInput();
  }, options);
  canvas.addEventListener('blur', clearInput, options);
  canvas.addEventListener('contextmenu', event => event.preventDefault(), options);
  canvas.addEventListener('auxclick', event => { if (config.action('Mouse' + event.button)) event.preventDefault(); }, options);
  canvas.addEventListener('pointerdown', event => {
    setDevice();
    if (lost || !settingsPanel.hidden || !online.hidden || !inventory.hidden) return;
    const code = 'Mouse' + event.button;
    const id = config.action(code);
    if (id || event.button === 0) {
      event.preventDefault();
      focus();
    }
    if (id) {
      if (edit && id === 'primary') {
        if (locked()) edit.point = null;
        else editPointer(event);
      }
      pressed.add(code);
      action(id);
    }
    if (id === 'primary' && edit && !locked()) canvas.setPointerCapture(event.pointerId);
    else if (event.button === 0 && !drag && !locked() && !paused && !lobby && !edit) {
      drag = { id:event.pointerId, x:event.clientX, y:event.clientY };
      canvas.setPointerCapture(event.pointerId);
    }
  }, options);
  canvas.addEventListener('pointermove', event => {
    if (locked()) return;
    if(event.movementX||event.movementY)setDevice();
    if (edit && !locked()) { if(!stroke?.controller)editPointer(event); return; }
    if (drag?.id !== event.pointerId) return;
    aim((event.clientX-drag.x)*prefs.horizontal*.000052,(event.clientY-drag.y)*prefs.vertical*.000052*(prefs.invert ? -1 : 1));
    drag.x = event.clientX;
    drag.y = event.clientY;
  }, options);
  window.addEventListener('pointerup', event => release('Mouse' + event.button), options);
  for (const name of ['pointerup','pointercancel','lostpointercapture']) {
    canvas.addEventListener(name, event => {
      if (drag?.id === event.pointerId) drag = null;
      if (name === 'pointercancel') clearInput();
    }, options);
  }
  canvas.addEventListener('wheel', event => {
    if (!event.deltaY || paused || !online.hidden || !inventory.hidden || !settingsPanel.hidden || lobby) return;
    const id = config.action(event.deltaY > 0 ? 'WheelDown' : 'WheelUp');
    if (id) {
      event.preventDefault();
      action(id);
      release(event.deltaY > 0 ? 'WheelDown' : 'WheelUp');
    }
  }, { ...options, passive:false });
  shell.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button) return;
    if (button.dataset.arenaMode) startMode(button.dataset.arenaMode,true);
    else if (button.dataset.slot) {
      selectSlot(Number(button.dataset.slot));
      setInventory(false);
    } else if(button.matches('[data-open-controller]'))openPad(true,button.dataset.openController,button);
    else if(button.matches('[data-pad-close]'))openPad(false);
    else if(button.matches('[data-pad-rumble]'))pad.vibration(.4);
    else if (button.matches('[data-open-settings]')) settingsOpen(true);
    else if (button.matches('[data-settings-close]')) settingsOpen(false);
    else if (button.matches('[data-open-locker]')) {
      locker.hidden=false;
      locker.querySelector('[data-locker-close]').focus();
    } else if (button.matches('[data-locker-close]')) {
      locker.hidden=true;
      lobbyPanel.querySelector('[data-open-locker]').focus();
    } else if (button.dataset.cosmetic) {
      config.set(button.dataset.cosmetic,Number(button.dataset.cosmeticIndex));
    } else if (button.matches('[data-pause-open],[data-resume]')) setPaused(!paused);
    else if (button.matches('[data-lobby-return]')) showLobby();
    else if (button.matches('[data-pause-restart]')) resetRound(playlistMode);
  }, options);
  for(const setting of [difficulty,cpuDrill]) setting.addEventListener('change', () => resetRound('cpu'), options);
  root.querySelector('[data-inventory-close]').addEventListener('click', () => setInventory(false), options);
  root.querySelector('[data-rematch]').addEventListener('click', () => {
    if (playlistMode === 'online') {
      online.hidden = false;
      room.rematch();
    } else resetRound('cpu');
  }, options);
  root.querySelector('[data-return-free]').addEventListener('click', () => startMode('free'), options);
  buildBar.addEventListener('click', event => {
    const button = event.target.closest('[data-kind]');
    if (button && !edit) selection.k = Number(button.dataset.kind);
    focus();
  }, options);
  document.addEventListener('mousemove', event => {
    if(event.isTrusted&&(event.movementX||event.movementY))setDevice();
    if (locked()) {
      const dx = Number(event.movementX) || 0, dy = Number(event.movementY) || 0;
      aim(Math.sign(dx)*Math.min(Math.abs(dx),1600)*prefs.horizontal*.000034,Math.sign(dy)*Math.min(Math.abs(dy),1600)*prefs.vertical*.000034*(prefs.invert ? -1 : 1));
    }
  }, options);

  const captureFailed = () => {
    feedback.textContent = 'Mouse capture is unavailable. Drag the arena or use the arrow keys to look.';
  };
  capture.addEventListener('click', async () => {
    if (locked()) {
      document.exitPointerLock();
      return;
    }
    if (!online.hidden) return;
    if (paused) setPaused(false);
    focus();
    try {
      if (canvas.requestPointerLock) await canvas.requestPointerLock();
      else captureFailed();
    } catch {
      if (!events.signal.aborted) captureFailed();
    }
  }, options);
  document.addEventListener('pointerlockerror', captureFailed, options);
  document.addEventListener('pointerlockchange', () => {
    clearInput();
    if (edit) { edit.point = null; stroke = lastSample = undefined; }
    capture.textContent = locked() ? 'Release mouse' : 'Capture mouse';
    feedback.textContent = locked() ? 'Mouse captured · Esc releases the browser pointer lock.' : 'Drag the arena or capture the mouse to look around.';
  }, options);
  fullscreen.disabled = !document.fullscreenEnabled;
  fullscreen.addEventListener('click', async () => {
    try {
      if (document.fullscreenElement === shell) await document.exitFullscreen();
      else await shell.requestFullscreen();
      if (!paused) focus();
    } catch {
      if (!events.signal.aborted) feedback.textContent = 'Fullscreen is unavailable in this browser.';
    }
  }, options);
  document.addEventListener('fullscreenchange', () => {
    fullscreen.textContent = document.fullscreenElement === shell ? 'Exit fullscreen' : 'Fullscreen';
  }, options);
  clear.addEventListener('click', () => {
    state.tiles = [];
    edit = undefined;
    held = false;
    say('All structures cleared');
    if (!paused) focus();
  }, options);
  root.querySelector('[data-restart]').addEventListener('click', () => resetRound(playlistMode), options);
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    lost = true;
    if (locked()) document.exitPointerLock();
    clearInput();
    feedback.textContent = 'Graphics connection interrupted. Waiting for WebGL to recover.';
  }, options);
  canvas.addEventListener('webglcontextrestored', () => {
    lost = false;
    feedback.textContent = 'Graphics restored. Click the arena to continue.';
    arena.configure('all');
  }, options);

  if (initialMode === 'online') startMode('online');
  else showLobby();
  frame = requestAnimationFrame(update);
  return () => {
    events.abort();
    cancelAnimationFrame(frame);
    if (locked()) document.exitPointerLock();
    if (document.fullscreenElement === shell) document.exitFullscreen().catch(() => {});
    room.dispose();
    audio.dispose();
    arena.dispose();
  };
}
