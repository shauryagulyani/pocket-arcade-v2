const arcadeQuickPlay = (() => {
  const {rankRpc:rpc} = arcadeOnline;
  const games = {shootout:'Hoops Shootout',moto:'Moto Rush challenge'};
  const gameName = id => Object.hasOwn(games,id) ? games[id] : 'Game';
  const modes = {casual:'Casual',friends:'Friends only'};
  const markup = `<section class="v5-panel quick-play" data-quick-play>
    <h3>Quick Play</h3>
    <form><label>Game <select name="game_id">${Object.entries(games).map(([id,name]) =>
      `<option value="${id}">${name}</option>`).join('')}</select></label>
      <label>Queue <select name="mode">
        <option value="casual">Casual</option><option value="friends">Friends only</option>
      </select></label>
      <button class="btn big">Find match</button>
    </form>
    <p class="v5-status" role="status"></p>
    <div class="v5-actions">
      <button class="btn" data-quick-action="open" hidden>Open matched room</button>
      <button class="btn" data-quick-action="cancel" hidden>Cancel search</button>
      <button class="btn" data-quick-action="availability">Check availability</button>
      <button class="btn" data-quick-action="practice">Play solo</button>
    </div>
  </section>`;

  function mount(root, openRoom, isVisible) {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    const form = root.querySelector('form');
    const submit = form.querySelector('button');
    const open = root.querySelector('[data-quick-action=open]');
    const cancel = root.querySelector('[data-quick-action=cancel]');
    const status = root.querySelector('[role=status]');
    let pending = false, queued = null, state = null;
    const announce = text => { if (!controller.signal.aborted) status.textContent = text; };

    function draw() {
      const matched = state?.status==='matched';
      const waiting = state?.status==='waiting';
      const result = matched && state.phase==='result';
      open.hidden = !matched;
      open.textContent = state?.phase==='playing' ? 'Reconnect to match' : result ? 'View match result' : 'Open matched room';
      cancel.hidden = !matched && !waiting;
      cancel.hidden ||= matched && state.phase==='playing';
      const allowSearch = (!matched || result) && !waiting;
      form.elements.game_id.disabled = !allowSearch;
      form.elements.mode.disabled = !allowSearch;
      submit.disabled = !allowSearch;
      cancel.textContent = waiting ? 'Cancel search' : result ? 'Dismiss result' : 'Decline match';
      if (state?.game) form.elements.game_id.value = state.game;
      if (state?.mode) form.elements.mode.value = state.mode;
      if (matched) {
        const game = gameName(state.game);
        announce(state.phase==='playing' ? `${game} is in progress.` : result ? `${game} is complete.` : `Match found for ${game}. Open the room and ready up.`);
      } else if (waiting) {
        announce(`Searching for ${gameName(state.game)} · ${modes[state.mode]}. You can keep waiting or cancel.`);
      } else if (Number.isInteger(state?.available)) {
        const count = state.available;
        announce(count ? `${count} compatible player${count===1?'':'s'} waiting.` : 'No compatible players are waiting in this queue.');
      } else if (state) announce('Search ended.');
    }

    async function update(action, interactive = false) {
      if (controller.signal.aborted || !isVisible()) return;
      if (pending) {
        if (interactive) queued = action;
        return;
      }
      pending = true;
      if (interactive) announce('Checking Quick Play…');
      try {
        const fields = {game_id:form.elements.game_id.value,mode:form.elements.mode.value};
        const response = await rpc('arcade_v8_quick_play',{action,...fields},controller.signal);
        if (controller.signal.aborted || !isVisible()) return;
        state = response;
        if (response.room) openRoom(response.room);
        else draw();
      } catch (error) {
        // Keep missing-backend feedback scoped to Quick Play.
        if (interactive || state?.status==='waiting') announce(error.message);
      } finally {
        pending = false;
        const next = queued;
        queued = null;
        if (next) update(next,true);
      }
    }

    root.addEventListener('submit',event=>{
      event.preventDefault();
      update('queue',true);
    },options);
    root.addEventListener('click',event=>{
      const action = event.target.closest('[data-quick-action]')?.dataset.quickAction;
      if (action==='practice') {
        show(form.elements.game_id.value==='shootout' ? 'hoops' : 'moto');
      } else if (action) update(action==='availability' ? 'get' : action,true);
    },options);
    form.addEventListener('change',() => update('get',true),options);
    const refresh = () => {
      if (!document.hidden) update(state?.status==='waiting' ? 'check' : 'get');
    };
    const interval = setInterval(refresh,4000);
    document.addEventListener('visibilitychange',refresh,options);
    return {refresh,dispose() { clearInterval(interval); controller.abort(); }};
  }
  return {markup,mount};
})();
