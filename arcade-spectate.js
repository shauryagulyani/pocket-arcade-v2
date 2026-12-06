const arcadeSpectate = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;
  const supported = new Set(['shootout','moto']);
  const gameName = game => game==='shootout' ? 'Hoops Shootout' : 'Moto Rush challenge';
  const call = (action, fields, signal) => rpc('arcade_v8_spectate',{action,...fields},signal);
  const manageMarkup = `<details class="mp-panel" data-spectator-manage hidden>
    <summary>Spectator access</summary><p role="status"></p>
    <div data-spectator-controls></div>
  </details>`;
  const listMarkup = `<details class="v5-panel" data-spectator-list>
    <summary>Spectator invitations</summary><p role="status"></p>
    <div data-spectator-invitations></div>
  </details>`;

  function manage(panel, lobbyId, game) {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    const status = panel.querySelector('[role=status]');
    const content = panel.querySelector('[data-spectator-controls]');
    let busy = false, state;
    panel.hidden = !lobbyId || !supported.has(game);

    async function update(action, values = {}) {
      if (panel.hidden || !panel.open || busy || controller.signal.aborted) return;
      busy = true;
      try {
        const response = await call(action,{lobby_id:lobbyId,...values},controller.signal);
        if (controller.signal.aborted) return;
        const friends = response.host && response.shared
          ? (await arcadeSocial.call('list')).friends.filter(friend=>friend.state==='accepted') : [];
        if (controller.signal.aborted) return;
        state = response;
        status.textContent = action==='invite' ? 'Invitation sent.' : action==='revoke' ? 'Spectator removed.' : '';
        const markup = `<p>${state.shared ? 'Both players have allowed spectators.' : 'Both players must choose to allow spectators.'}</p>
          <button class="btn" data-spectate="allow">${state.allowed?'Stop allowing spectators':'Allow invited spectators'}</button>
          ${state.host && state.shared && friends.length ? `<form data-spectator-invite>
            <label>Friend to invite <select name="reference">${friends.map(friend=>`<option value="${escape(friend.id)}">${escape(friend.username)}</option>`).join('')}</select></label>
            <button class="btn">Invite spectator</button></form>` : ''}
          <h4>Reserved slots · ${state.invites.length}/4</h4>
          ${state.invites.length ? `<ul class="spectator-roster">${state.invites.map(invite=>`<li>${escape(invite.username)} <button class="btn" data-spectate="revoke" data-id="${escape(invite.id)}">Remove</button></li>`).join('')}</ul>` : '<p>No invitations.</p>'}`;
        if (content.renderedMarkup !== markup) {
          content.innerHTML = markup;
          content.renderedMarkup = markup;
        }
      } catch (error) {
        if (!controller.signal.aborted) status.textContent = error.message;
      } finally { busy = false; }
    }

    panel.addEventListener('toggle',()=>update('manage'),options);
    panel.addEventListener('click',event=>{
      const control = event.target.closest('[data-spectate]');
      if (control?.dataset.spectate==='allow') update('allow',{allow_watch:!state?.allowed});
      if (control?.dataset.spectate==='revoke') update('revoke',{reference:control.dataset.id});
    },options);
    panel.addEventListener('submit',event=>{
      if (!event.target.hasAttribute('data-spectator-invite')) return;
      event.preventDefault();
      update('invite',{reference:new FormData(event.target).get('reference')});
    },options);
    const timer = setInterval(()=>{ if (!document.hidden) update('manage'); },3500);
    return () => { clearInterval(timer); controller.abort(); };
  }

  function list(panel, isVisible) {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    const content = panel.querySelector('[data-spectator-invitations]');
    const status = panel.querySelector('[role=status]');
    let busy = false;

    async function refresh() {
      if (busy || !panel.open || document.hidden || !isVisible() || controller.signal.aborted) return;
      busy = true;
      try {
        const entries = await call('list',{},controller.signal);
        if (controller.signal.aborted) return;
        const markup = entries.length ? entries.map(entry=>`<article class="room-row">
            <div class="room-label"><strong>${escape(gameName(entry.game))}</strong><small>Invited by ${escape(entry.host)}</small></div>
            <button class="btn" data-watch-room="${escape(entry.id)}">Watch match</button>
          </article>`).join('') : '<p>No spectator invitations.</p>';
        if (content.renderedMarkup !== markup) {
          content.innerHTML = markup;
          content.renderedMarkup = markup;
        }
        status.textContent = '';
      } catch (error) {
        if (!controller.signal.aborted) status.textContent = error.message;
      } finally { busy = false; }
    }

    panel.addEventListener('toggle',refresh,options);
    panel.addEventListener('click',event=>{
      const control = event.target.closest('[data-watch-room]');
      if (control) show('spectator',{id:control.dataset.watchRoom});
    },options);
    const timer = setInterval(refresh,4000);
    return () => { clearInterval(timer); controller.abort(); };
  }

  function watch(root, lobbyId) {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    root.innerHTML = `<section class="v5-panel spectator-view">
      <h2>Watching a match</h2><p role="status">Opening scoreboard…</p>
      <label>Scoreboard view <select data-spectator-focus>
        <option value="both">Both players</option><option value="0">Player 1</option><option value="1">Player 2</option></select></label>
      <div data-spectator-scores></div>
      <button class="btn" data-spectator-leave>Leave spectator mode</button>
    </section>`;
    const panel = root.querySelector('.spectator-view');
    const title = panel.querySelector('h2');
    const status = panel.querySelector('[role=status]');
    const scores = panel.querySelector('[data-spectator-scores]');
    const focus = panel.querySelector('[data-spectator-focus]');
    let busy = false, state = null;

    function draw() {
      if (!state) { scores.replaceChildren(); return; }
      title.textContent = gameName(state.game);
      status.textContent = state.phase==='result' ? 'Match complete.'
        : state.game==='shootout' ? `In progress · ${state.shots} of ${state.rounds*2} shots taken.` : 'Challenge in progress.';
      scores.innerHTML = `<div class="spectator-scores">${state.players.map((player,index)=>
        focus.value==='both' || focus.value===String(index)
        ? `<div><strong>${escape(player.name)}</strong><span>${player.score}</span></div>` : '').join('')}</div>`;
    }

    async function refresh() {
      if (busy || document.hidden || controller.signal.aborted) return;
      busy = true;
      try {
        state = await call('watch',{lobby_id:lobbyId},controller.signal);
        if (!controller.signal.aborted) draw();
      } catch (error) {
        if (!controller.signal.aborted) {
          state = null;
          draw();
          status.textContent = error.message;
        }
      } finally { busy = false; }
    }

    focus.addEventListener('change',draw,options);
    panel.querySelector('[data-spectator-leave]').addEventListener('click',async () => {
      try {
        await call('leave',{lobby_id:lobbyId},controller.signal);
        if (!controller.signal.aborted) show('multiplayer');
      } catch (error) {
        if (!controller.signal.aborted) status.textContent = error.message;
      }
    },options);
    refresh();
    const timer = setInterval(refresh,2500);
    return () => { clearInterval(timer); controller.abort(); };
  }

  return {manageMarkup,listMarkup,manage,list,watch};
})();
