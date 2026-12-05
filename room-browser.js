const arcadeRooms = (() => {
  const {escape, icons, rankRpc:rpc} = arcadeOnline;
  const lobby = (action, args = {}) => rpc('arcade_lobby', {action,...args});
  const friends = (action, args = {}) => rpc('arcade_friends', {action,...args});
  const accessLabel = value => value === 'friends' ? 'Friends only' : 'Invite only';

  function render(el) {
    let active = true, room = null, busy = false, refreshing = false, canPlay = false, interval, mutation = 0;
    const versions = {
      turn:arcadeMultiplayer.games,
      live:{...ArcadeLiveEngine.names,build:'Build Battle (classic)'},
      webgl:{buildbattle:'Build Battle 3D'}
    };
    const gameName = entry => versions[entry.engine]?.[entry.game] || entry.game;
    const options = Object.entries({turn:'Turn-based and challenges',live:'Live Arena',webgl:'WebGL'}).map(([engine, label]) =>
      `<optgroup label="${label}">${Object.entries(versions[engine]).map(([id,name]) =>
        `<option value="${engine}:${id}">${escape(name)}</option>`).join('')}</optgroup>`).join('');

    el.innerHTML = `<section class="room-browser">
      <div class="v5-sectionhero"><h2>Friends &amp; rooms</h2><p>Connect with friends or set up a private match.</p><button class="btn" data-rooms="profile">Account &amp; gifts</button> <button class="btn" data-rooms="practice">Live Arena practice</button></div>
      <p class="v5-status" role="status" data-room-message></p>
      <div data-lobby-panel hidden></div>
      <div data-room-browser hidden>
        <section class="v5-panel">
          <div class="room-heading"><h3>Rooms</h3><button class="btn" data-rooms="refresh">Refresh rooms</button></div>
          <div data-room-list></div>
        </section>
        <div class="room-grid">
          <section class="v5-panel"><h3>Create a room</h3>
            <form data-room-form="create">
              <label>Game<select name="game">${options}</select></label>
              <label>Room access<select name="visibility"><option value="friends">Friends only</option><option value="invite">Invite only</option></select></label>
              <p class="v5-muted" data-access-help>Accepted friends can see and join this room.</p>
              <button class="btn big">Create room</button>
            </form>
          </section>
          <section class="v5-panel"><h3>Join by room code</h3>
            <form data-room-form="join">
              <label>Room code<input name="code" required minlength="20" maxlength="20" pattern="[0-9a-fA-F]{20}" autocomplete="off" spellcheck="false"></label>
              <button class="btn">Join room</button>
            </form>
          </section>
        </div>
        <section class="v5-panel"><h3>Friends</h3>
          <div class="room-grid">
            <div><button class="btn" data-rooms="invite">Generate friend invite</button>
              <div data-friend-invite hidden>
                <label>Your friend invite<input readonly aria-label="Your friend invite"></label>
                <button class="btn" data-rooms="copy-friend">Copy friend invite</button>
              </div>
            </div>
            <form data-room-form="friend">
              <label>Friend invite code<input name="code" required minlength="32" maxlength="32" pattern="[0-9a-fA-F]{32}" autocomplete="off" spellcheck="false"></label>
              <button class="btn">Request friendship</button>
            </form>
          </div>
          <div data-friend-list></div>
        </section>
      </div>
      <div data-room-profile class="v5-panel" hidden><button class="btn big" data-rooms="profile">Open online profile</button></div>
    </section>`;

    const browser = el.querySelector('[data-room-browser]');
    const panel = el.querySelector('[data-lobby-panel]');
    const roomList = el.querySelector('[data-room-list]');
    const friendList = el.querySelector('[data-friend-list]');
    const profilePrompt = el.querySelector('[data-room-profile]');
    const message = el.querySelector('[data-room-message]');
    const invite = el.querySelector('[data-friend-invite]');
    const say = text => { if (active) message.textContent = text; };
    const update = (target, html) => {
      if (target.renderedMarkup !== html) {
        target.innerHTML = html;
        target.renderedMarkup = html;
      }
    };

    function drawLobby() {
      browser.hidden = !!room || !canPlay;
      panel.hidden = !room;
      if (!room) return;
      const [host, guest] = room.players;
      const myReady = room.players[room.seat]?.ready;
      const started = room.phase === 'playing' || room.phase === 'result';
      const closed = room.phase === 'closed';
      const legacyWaiting = room.started && !guest;
      update(panel, `<section class="v5-panel">
        <div class="room-heading"><h3>${escape(host.name)}’s Room</h3><button class="btn" data-rooms="browse">Room browser</button></div>
        <p>${escape(gameName(room))} · ${accessLabel(room.visibility)}</p>
        <ol class="room-seats">${room.players.map((player, seat) => `<li><strong>${escape(player?.name || 'Open seat')}${room.seat===seat?' · You':''}</strong>
          <small>${player ? seat===0?'Host':'Guest' : ''}${player && !room.started ? (player.ready?' · Ready':' · Not ready') : ''}</small></li>`).join('')}</ol>
        ${closed ? '<p>Room closed.</p>' : `
          <div class="v5-actions"><code class="mp-code">${escape(room.code)}</code><button class="btn" data-rooms="copy-room">Copy room code</button></div>
          <div class="v5-actions room-controls">
            ${started ? '<button class="btn big" data-rooms="play">Open match</button>'
              : legacyWaiting ? '<p>Waiting for another player.</p>'
              : `<button class="btn" data-rooms="ready">${myReady?'Cancel ready':'Ready'}</button>
                ${room.seat===0?`<button class="btn big" data-rooms="start" ${host.ready&&guest?.ready?'':'disabled'}>Start match</button>`:''}`}
            <button class="btn" data-rooms="leave">${room.seat===0?'Close room':'Leave room'}</button>
          </div>`}
      </section>`);
    }

    function drawRooms(rows) {
      update(roomList, rows.length ? rows.map(row => `<article class="room-row">
        <span aria-hidden="true" class="arcade-profile-icon">${icons[row.icon] || icons.gamepad}</span>
        <div class="room-label"><strong>${escape(row.username || 'Unnamed player')}’s Room</strong>
          <small>${escape(gameName(row))} · ${accessLabel(row.visibility)}</small></div>
        <span class="room-state">${row.count}/2 · ${row.phase==='playing'?'In game':row.phase==='result'?'Round complete':row.count===2?'Full':'Waiting'}</span>
        <button class="btn" data-rooms="join" data-id="${escape(row.id)}" data-engine="${escape(row.engine)}" ${row.joinable?'':'disabled'}>${row.member?'Open':'Join'}</button>
      </article>`).join('') : '<p>No rooms available. Create a room or ask a friend to share one.</p>');
    }

    function drawFriends(rows) {
      update(friendList, rows.length ? rows.map(row => `<div class="room-friend">
        <span aria-hidden="true" class="arcade-profile-icon">${icons[row.icon] || icons.gamepad}</span>
        <strong>${escape(row.username)}</strong>
        <span>${({accepted:'Friend',sent:'Request sent',received:'Friend request'})[row.state]}</span>
        ${row.state==='received'? `<button class="btn" data-rooms="accept" data-id="${escape(row.id)}">Accept</button>`:''}
        <button class="btn" data-rooms="remove" data-id="${escape(row.id)}">${row.state==='received'?'Decline':row.state==='sent'?'Cancel':'Remove'}</button>
      </div>`).join('') : '<p>Share a one-use friend invite privately. You can accept their request here.</p>');
    }

    function enterMatch() {
      if (active && room) show('multiplayer-match', room);
    }

    function install(next, autoOpen = false) {
      const wasWaiting = room?.phase === 'lobby';
      room = next.id ? next : null;
      if (active) drawLobby();
      if (autoOpen && wasWaiting && ['playing','result'].includes(room?.phase)) enterMatch();
    }

    async function refresh() {
      if (!active || !canPlay || busy || refreshing) return;
      refreshing = true;
      const lastRoom = room;
      const lastMutation = mutation;
      try {
        if (lastRoom) {
          if (lastRoom.phase === 'closed') return;
          const next = await lobby('get', {engine:lastRoom.engine,lobby_id:lastRoom.id});
          if (active && !busy && mutation === lastMutation && room === lastRoom) install(next, true);
        } else {
          const [rooms, connections] = await Promise.all([rpc('arcade_room_list'), friends('list')]);
          if (active && !busy && mutation === lastMutation && !room) { drawRooms(rooms); drawFriends(connections); }
        }
      } catch (error) {
        if (active && !busy && mutation === lastMutation && room === lastRoom) {
          if (lastRoom && /unavailable|expired/i.test(error.message)) install({});
          say(error.message);
        }
      } finally { refreshing = false; }
    }

    async function run(task) {
      if (busy) return;
      busy = true;
      mutation++;
      say('Connecting…');
      try {
        await task();
      } catch (error) {
        say(error.message);
      } finally {
        busy = false;
        if (message.textContent === 'Connecting…') say('');
      }
    }

    async function copy(value, input) {
      try {
        await navigator.clipboard.writeText(value);
        say('Code copied.');
      } catch {
        input?.select();
        say('Select and copy the code shown above.');
      }
    }

    function roomAction(action, args, autoOpen = false) {
      return run(async () => install(await lobby(action, args), autoOpen));
    }

    async function click(event) {
      const button = event.target.closest('[data-rooms]');
      const action = button?.dataset.rooms;
      if (!action || busy) return;
      if (action === 'profile') return show('online');
      if (action === 'practice') return show('live');
      if (action === 'refresh') return refresh();
      if (action === 'browse') { install({}); say(''); return refresh(); }
      if (action === 'play') return enterMatch();
      if (action === 'copy-room') return copy(room.code);
      if (action === 'copy-friend') return copy(invite.querySelector('input').value, invite.querySelector('input'));
      if (action === 'join') return roomAction('join', {engine:button.dataset.engine,lobby_id:button.dataset.id});
      if (action === 'invite') return run(async () => {
        const result = await friends('invite');
        if (!active) return;
        invite.hidden = false;
        invite.querySelector('input').value = result.code;
        say('This invite expires in 24 hours or after one use.');
      });
      if (action === 'accept' || action === 'remove') {
        await run(async () => {
          const rows = await friends(action, {friend_ref:button.dataset.id});
          if (active) drawFriends(rows);
        });
        return refresh();
      }
      if (!room || busy) return;
      const args = {engine:room.engine,lobby_id:room.id};
      if (action === 'ready') return roomAction('ready', {...args,ready:!room.players[room.seat].ready});
      if (action === 'start') return roomAction('start', args, true);
      if (action === 'leave' && (room.seat!==0 || confirm('Close this room for both players?'))) {
        await roomAction('leave', args);
        if (room?.phase === 'closed') install({});
        return refresh();
      }
    }

    function change(event) {
      if (event.target.name !== 'visibility') return;
      browser.querySelector('[data-access-help]').textContent = event.target.value === 'friends'
        ? 'Accepted friends can see and join this room.'
        : 'Players need the private room code to join.';
    }

    async function submit(event) {
      const form = event.target;
      const action = form.dataset.roomForm;
      if (!action) return;
      event.preventDefault();
      if (busy) return;
      const data = new FormData(form);
      if (action === 'create') {
        const [engine, game_id] = data.get('game').split(':');
        return roomAction('create', {engine,game_id,visibility:data.get('visibility')});
      }
      const code = data.get('code').trim().toLowerCase();
      if (action === 'join') return roomAction('join', {room_code:code});
      await run(async () => {
        const rows = await friends('redeem', {invite_code:code});
        if (!active) return;
        form.reset();
        drawFriends(rows);
        say('Friend request sent.');
      });
    }

    async function init() {
      if (!arcadeOnline.ready) { say('Online play requires Supabase setup.'); return; }
      try {
        if (!arcadeOnline.hasSession()) throw Error('Connect your profile to join multiplayer.');
        const account = await arcadeOnline.profile();
        if (!account.username || account.banned) throw Error(account.banned ? 'This account is suspended.' : 'Choose a username in Online to join multiplayer.');
        if (!active) return;
        canPlay = true;
        drawLobby();
        refresh();
        interval = setInterval(refresh, 2500);
      } catch (error) {
        if (active) profilePrompt.hidden = false;
        say(error.message);
      }
    }

    el.addEventListener('click',click);
    el.addEventListener('submit',submit);
    el.addEventListener('change',change);
    init();
    return () => {
      active = false;
      clearInterval(interval);
      el.removeEventListener('click',click);
      el.removeEventListener('submit',submit);
      el.removeEventListener('change',change);
    };
  }

  return {render};
})();
