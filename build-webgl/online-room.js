
const KEY = 'pocket-arcade:webgl-room';
const CODE = /^[0-9a-f]{20}$/;

export function mountRoom(root, { receive, request, sent, leaving, readyToPlay }) {
  const form = root.querySelector('[data-room-form]');
  const room = root.querySelector('[data-room-session]');
  const code = root.querySelector('[data-room-code]');
  const invite = root.querySelector('[data-room-invite]');
  const players = [...root.querySelectorAll('[data-room-player]')];
  const ready = root.querySelector('[data-room-ready]');
  const status = root.querySelector('[data-room-status]');
  const latency = root.querySelector('[data-room-latency]');
  const events = new AbortController(), options = { signal: events.signal };
  let enabled = false, destroyed = false, timer, current, pending, busy = false;
  let last = 0, measured, outgoing, generation = 0;

  function stored(value) {
    try {
      if (value === undefined) return sessionStorage.getItem(KEY);
      if (value) sessionStorage.setItem(KEY, value);
      else sessionStorage.removeItem(KEY);
    } catch {}
    return null;
  }

  function healthy() {
    return enabled && current?.phase === 'playing' && performance.now() - last < 1250 &&
      Number.isFinite(current.peerAge) && current.peerAge < 5;
  }

  function text(node, message) {
    if (node.textContent !== message) node.textContent = message;
  }

  function render(error) {
    if (destroyed) return;
    form.hidden = !!current;
    room.hidden = !current;
    if (!current) {
      text(status, error || (busy ? 'Connecting…' : 'Create a private room or enter an invite code.'));
      return;
    }
    if (invite.value !== current.code) invite.value = current.code;
    current.players.forEach((player, i) => {
      players[i].dataset.ready = String(!!player?.ready);
      text(players[i], player ? player.name + (i === current.seat ? ' (you)' : '') +
        ' · ' + (player.ready ? 'Ready' : 'Not ready') : 'Waiting for player');
    });
    const peer = current.players[1 - current.seat];
    const missing = peer && (!Number.isFinite(current.peerAge) || current.peerAge >= 5);
    ready.hidden = current.phase === 'playing' || current.phase === 'closed';
    const mine = current.players[current.seat];
    text(ready, mine.ready ? 'Cancel ready' : current.phase === 'result' ? 'Ready for rematch' : 'Ready');
    text(latency, measured === undefined ? '' : Math.round(measured) + ' ms RTT · ' +
      (measured < 150 ? 'Good' : measured < 325 ? 'Fair' : 'Slow'));
    text(status, error || (current.phase === 'closed' ? 'Room closed.' :
      missing ? 'Other player disconnected. Waiting for them to reconnect.' :
      current.phase === 'lobby' ? 'Both players must be ready.' :
      current.phase === 'result' ? 'Round complete. Ready up for a rematch.' : 'Casual match · No ranked rewards'));
    readyToPlay(current, healthy(), measured);
  }

  function schedule() {
    clearTimeout(timer);
    if (!enabled || destroyed || current?.phase === 'closed') return;
    timer = setTimeout(pump, pending ? 0 : current?.phase === 'playing' ? 125 : 680);
  }

  async function pump() {
    if (busy || !enabled || destroyed) return;
    const task = pending || (current && { action: 'sync', code: current.code, payload: request() });
    pending = null;
    if (!task) return;
    busy = true;
    const start = performance.now(), requestGeneration = generation;
    const controller = new AbortController();
    outgoing = controller;
    const timeout = setTimeout(() => controller.abort(), 4000);
    try {
      const next = await arcadeOnline.rankRpc('arcade_webgl_room',
        { action: task.action, room_code: task.code || null, payload: task.payload || {} }, controller.signal);
      if (destroyed || !enabled || requestGeneration !== generation) return;
      last = performance.now();
      const elapsed = last - start;
      measured = measured === undefined ? elapsed : measured * .77 + elapsed * .23;
      current = next;
      stored(task.action === 'leave' || next.phase === 'closed' ? null : next.code);
      if (task.action === 'sync') sent(task.payload, next);
      receive(next);
      if (task.action === 'leave') {
        current = null;
        measured = undefined;
        leaving();
      }
      render();
    } catch (error) {
      if (destroyed || !enabled || requestGeneration !== generation) return;
      let message = error?.name === 'AbortError' ? 'Connection timed out.' : error.message || 'Connection failed';
      if (/could not find.*arcade_webgl_room/i.test(message)) {
        message = 'This backend needs the WebGL Stage 5 room migration.';
      }
      if (task.action === 'join' && /unavailable|expired/i.test(message)) stored(null);
      if (current && /Room (unavailable|expired)/i.test(message)) {
        current = null;
        stored(null);
        leaving();
      }
      render(task.action === 'sync' ? 'Connection interrupted. ' + message : message);
    } finally {
      clearTimeout(timeout);
      busy = false;
      if (outgoing === controller) outgoing = null;
      schedule();
    }
  }

  function queue(action, value, payload) {
    if (!enabled || destroyed || pending) return;
    pending = { action, code: value, payload };
    clearTimeout(timer);
    pump();
  }

  form.addEventListener('click', event=>{
    const button=event.target.closest('[data-code-digit],[data-code-delete]');
    if(!button)return;
    if(button.matches('[data-code-delete]')) code.value=code.value.slice(0,-1);
    else if(code.value.length<20) code.value+=button.dataset.codeDigit;
  },options);
  form.addEventListener('submit', event => {
    event.preventDefault();
    const value = code.value.trim().toLowerCase();
    if (!CODE.test(value)) return render('Enter a 20-character room code.');
    queue('join', value);
  }, options);
  root.querySelector('[data-room-create]').addEventListener('click', () => queue('create'), options);
  ready.addEventListener('click', () => {
    if (current) queue('ready', current.code, { ready: !current.players[current.seat].ready });
  }, options);
  root.querySelector('[data-room-leave]').addEventListener('click', () => {
    if (!current) return;
    if (current.phase === 'closed') {
      current = null;
      measured = undefined;
      leaving();
      render();
    } else queue('leave', current.code);
  }, options);
  invite.addEventListener('click', () => invite.select(), options);
  root.querySelector('[data-room-copy]').addEventListener('click', async () => {
    invite.select();
    try {
      await navigator.clipboard.writeText(invite.value);
      if (!destroyed) text(status, 'Invite code copied.');
    } catch {}
  }, options);

  function open(initialCode) {
    enabled = true;
    const saved = initialCode || stored();
    render();
    if (current) queue('join', current.code);
    else if (saved && CODE.test(saved)) {
      code.value = saved;
      queue('join', saved);
    }
  }

  function close() {
    generation++;
    enabled = false;
    pending = null;
    clearTimeout(timer);
    outgoing?.abort();
  }

  function rematch() {
    if (current?.phase === 'result') queue('ready', current.code, { ready: true });
  }

  return { open, close, healthy, rematch, dispose() { destroyed = true; close(); events.abort(); } };
}
