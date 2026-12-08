const arcadeSocial = (() => {
  const {escape, icons, rankRpc: rpc} = arcadeOnline;
  const call = (action, args = {}) => rpc('arcade_v7_social', {action, ...args});
  const invite = (action, args = {}) => rpc('arcade_v7_game_invite', {action, ...args});
  const button = (action, id, label) =>
    `<button class="btn" data-social="${action}" data-id="${escape(id)}">${label}</button>`;
  const roomLabel = entry => {
    if(entry.game==='obstacle-royale') return 'Obstacle Royale · 1v1';
    if(entry.game==='rocket-arena') return 'Rocket Arena · 1v1';
    const games = entry.engine === 'turn' ? arcadeMultiplayer.games : ArcadeLiveEngine.names;
    return entry.engine === 'webgl' ? 'Build Battle 3D' : games[entry.game] || entry.game;
  };
  const requests = 'data-friend-requests';
  let heartbeatPending = false;

  async function heartbeat() {
    const badge = document.getElementById('friends-unread');
    const nav = document.querySelector('[data-nav="friends"]');
    const account = arcadeOnline.status();
    if (!account?.username || account.banned) {
      badge.hidden = true;
      nav.removeAttribute('aria-label');
      return;
    }
    if (heartbeatPending) return;
    heartbeatPending = true;
    try {
      const view = document.body.dataset.view;
      const inGame = view === 'multiplayer-match' || GAMES.some(game => game.id === view);
      const {unread} = await call('heartbeat', {in_game:inGame});
      badge.hidden = !unread;
      badge.textContent = unread > 99 ? '99+' : String(unread);
      if (unread) nav.setAttribute('aria-label', `Friends, ${unread} new requests or invitations`);
      else nav.removeAttribute('aria-label');
    } catch {
      badge.hidden = true;
      nav.removeAttribute('aria-label');
    } finally {
      heartbeatPending = false;
    }
  }

  const markup = `<section class="v5-panel arcade-social">
    <h3>Friends</h3>
    <form data-room-form="friend" class="v5-actions">
      <label>Exact username <input name="username" required minlength="3" maxlength="20" autocomplete="off" spellcheck="false"></label>
      <button class="btn">Add friend</button>
    </form>
    <div ${requests}></div>
    <div data-game-invites></div>
    <div data-blocked-friends></div>
    <details><summary>Privacy settings</summary>
      <form data-room-form="privacy">
        <label><input name="allow-requests" type="checkbox"> Allow friend requests</label>
        <label><input name="show-status" type="checkbox"> Share online and in-game status with friends</label>
        <button class="btn">Save privacy settings</button>
      </form>
    </details>
  </section>`;

  function draw(root, state, update) {
    const actions = {
      accepted: [['remove','Remove'], ['block','Block']],
      sent: [['cancel','Cancel request'], ['block','Block']],
      received: [['accept','Accept'], ['decline','Decline'], ['block','Block']]
    };
    const labels = {accepted:'Friend', sent:'Request sent', received:'Friend request', 'in-game':'In game', online:'Online', offline:'Offline'};
    update(root.querySelector(`[${requests}]`), state.friends.map(friend => `<article class="room-friend">
      <span aria-hidden="true" class="arcade-profile-icon">${icons[friend.icon] || icons.gamepad}</span>
      <strong>${escape(friend.username || 'Unnamed player')}</strong><span>${labels[friend.status || friend.state]}</span>
      ${actions[friend.state].map(([action,label]) => button(action, friend.id, label)).join('')}
    </article>`).join('') || '<p>Search by exact username to send a friend request.</p>');
    update(root.querySelector('[data-game-invites]'), state.invites.length ? `<h4>Game invitations</h4>
      ${state.invites.map(entry => `<article class="room-friend"><strong>${escape(entry.username)}</strong>
        <span>${escape(roomLabel(entry))}</span>${button('game-accept',entry.id,'Accept and join')}
        ${button('game-decline',entry.id,'Decline invitation')}</article>`).join('')}` : '');
    update(root.querySelector('[data-blocked-friends]'), state.blocked.length ? `<h4>Blocked players</h4>
      ${state.blocked.map(player => `<article class="room-friend">
        <strong>${escape(player.username || 'Unnamed player')}</strong>${button('unblock',player.id,'Unblock')}
      </article>`).join('')}` : '');
    const privacy = root.querySelector('[data-room-form="privacy"]');
    if (!privacy.dataset.changed) {
      privacy.elements['allow-requests'].checked = state.settings.allowRequests;
      privacy.elements['show-status'].checked = state.settings.showStatus;
    }
  }

  return {call, invite, heartbeat, markup, draw};
})();
