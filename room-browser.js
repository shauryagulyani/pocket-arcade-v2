const arcadeRooms = (() => {
  const {escape, icons, rankRpc:rpc} = arcadeOnline;
  const lobby = (action, args = {}) => rpc('arcade_lobby', {action,...args});
  const accessLabel = value => value === 'friends' ? 'Friends only' : 'Invite only';

  function render(el, initialRoom = null) {
    let social = null, lastSocialRefresh = 0, liveRematch = null;
    const supportsRematch = room => room?.engine==='live' && ['rocket-arena','obstacle-royale','hoops'].includes(room.game);
    const rematchCall = (action,id) => rpc('arcade_v81_live_rematch',{action,lobby_id:id});
    const suggested = initialRoom?.suggested;
    const privateOnly = new Set(['live:rocket-arena','live:obstacle-royale']);
    let active = true, room = suggested ? null : initialRoom, busy = false, refreshing = false, canPlay = false, interval, mutation = 0;
    const versions = {
      turn:arcadeMultiplayer.games,
      live:{...ArcadeLiveEngine.names,build:'Build Battle (classic)','rocket-arena':'Rocket Arena · 1v1','obstacle-royale':'Obstacle Royale · 1v1'},
      webgl:{buildbattle:'Build Battle 3D'}
    };
    const gameName = entry => versions[entry.engine]?.[entry.game] || entry.game;
    const options = Object.entries({turn:'Turn-based and challenges',live:'Live Arena',webgl:'WebGL'}).map(([engine, label]) =>
      `<optgroup label="${label}">${Object.entries(versions[engine]).map(([id,name]) =>
        `<option value="${engine}:${id}" ${suggested===engine+':'+id?'selected':''}>${escape(name)}</option>`).join('')}</optgroup>`).join('');

    el.innerHTML = `<section class="room-browser">
      <div class="v5-sectionhero"><h2>Friends &amp; rooms</h2><p>Connect with friends or set up a private match.</p><button class="btn" data-rooms="profile">Account &amp; gifts</button> <button class="btn" data-rooms="practice">Live Arena practice</button> <button class="btn" data-rooms="golf">Mini Golf Online</button> <button class="btn" data-rooms="mtb">MTB live racing</button></div>
      <p class="v5-status" role="status" data-room-message></p>
      <div data-lobby-panel hidden></div>
      <div data-room-browser hidden>
        ${arcadeQuickPlay.markup}
        ${arcadeSpectate.listMarkup}
        <section class="v5-panel">
          <div class="room-heading"><h3>Rooms</h3><button class="btn" data-rooms="refresh">Refresh rooms</button></div>
          <div data-room-list></div>
        </section>
        <div class="room-grid">
          <section class="v5-panel"><h3>Create a room</h3>
            <form data-room-form="create">
              <label>Game<select name="game">${options}</select></label>
              <label>Room access<select name="visibility" ${privateOnly.has(suggested)?'disabled':''}><option value="friends">Friends only</option><option value="invite" ${suggested?'selected':''}>Invite only</option></select></label>
              <fieldset data-shootout-options hidden>
                <legend>Hoops Shootout rules</legend>
                <label>Rounds <select name="rounds">${[1,2,3,4,5].map(n=>`<option ${n===5?'selected':''}>${n}</option>`).join('')}</select></label>
                <label>Shot timing <select name="timing">
                  <option value="relaxed">Relaxed</option><option value="standard" selected>Standard</option><option value="precision">Precision</option>
                </select></label>
              </fieldset>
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
        ${arcadeSocial.markup}
        ${arcadeFriendActivity.markup}
      </div>
      <div data-room-profile class="v5-panel" hidden><button class="btn big" data-rooms="profile">Open online profile</button></div>
    </section>`;

    const browser = el.querySelector('[data-room-browser]');
    const panel = el.querySelector('[data-lobby-panel]');
    const roomList = el.querySelector('[data-room-list]');
    const profilePrompt = el.querySelector('[data-room-profile]');
    const message = el.querySelector('[data-room-message]');
    const closeFriendActivity = arcadeFriendActivity.mount(browser.querySelector('[data-friend-activity]'), () => active && canPlay && !room);
    const closeSpectatorList = arcadeSpectate.list(browser.querySelector('[data-spectator-list]'), () => active && canPlay && !room);
    const quickPlay = arcadeQuickPlay.mount(browser.querySelector('[data-quick-play]'), next => install(next), () => active && canPlay && !room && !busy);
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
      const availableFriends = !guest && !started && room.seat === 0 && social?.friends.filter(friend => friend.state === 'accepted');
      const inviteForm = availableFriends?.length ? `<form data-room-form="invite" class="v5-actions">
        <label>Invite a friend<select name="friend" required>${availableFriends.map(friend =>
          `<option value="${escape(friend.id)}">${escape(friend.username)}</option>`).join('')}</select></label>
        <button class="btn">Send game invite</button>
      </form>` : room.visibility === 'invite' && !room.started && room.seat === 0 && !guest
        ? '<p>Add a friend from the Friends page to invite them here.</p>' : '';
      update(panel, `<section class="v5-panel">
        <div class="room-heading"><h3>${escape(host.name)}’s Room</h3><button class="btn" data-rooms="browse">Room browser</button></div>
        <p>${escape(gameName(room))} · ${accessLabel(room.visibility)}</p>
        <ol class="room-seats">${room.players.map((player, seat) => `<li><strong>${escape(player?.name || 'Open seat')}${room.seat===seat?' · You':''}</strong>
          <small>${player ? seat===0?'Host':'Guest' : ''}${player && !room.started ? (player.ready?' · Ready':' · Not ready') : ''}</small></li>`).join('')}</ol>
        ${liveRematch ? `<div class="v5-actions">
          ${liveRematch.created?'<button class="btn big" data-rooms="rematch-open">Open rematch lobby</button>':
            `<button class="btn" data-rooms="${liveRematch.you?'rematch-cancel':'rematch-ready'}">${liveRematch.you?'Withdraw rematch':'Request rematch'}</button>
            <small>${liveRematch.opponent?'Your opponent wants a rematch.':liveRematch.you?'Waiting for your opponent.':''}</small>`}
        </div>`:''}
        ${closed ? '<p>Room closed.</p>' : `
          ${room.visibility === 'friends' ? `<div class="v5-actions"><code class="mp-code">${escape(room.code)}</code><button class="btn" data-rooms="copy-room">Copy room code</button></div>` : ''}
          ${inviteForm}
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

    function drawSocial(next) {
      social = next;
      arcadeSocial.draw(browser, social, update);
    }

    function enterMatch() {
      if (active && room) show('multiplayer-match', room);
    }

    function install(next, autoOpen = false) {
      const wasWaiting = room?.phase === 'lobby';
      if(room?.id!==next.id)liveRematch=null;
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
        const refreshSocial = !social || Date.now() - lastSocialRefresh >= 7500;
        if (lastRoom) {
          if (lastRoom.phase === 'closed' && !liveRematch) return;
          const needsFriends = refreshSocial && lastRoom.seat === 0 && lastRoom.phase === 'lobby' && !lastRoom.players[1];
          const pollsRematch=supportsRematch(lastRoom)&&(lastRoom.phase==='result'||liveRematch);
          const [next, connections, ballot] = await Promise.all([
            lobby('get', {engine:lastRoom.engine,lobby_id:lastRoom.id}),
            needsFriends ? arcadeSocial.call('list') : null,
            pollsRematch ? rematchCall('get',lastRoom.id).catch(()=>null) : null
          ]);
          if (active && !busy && mutation === lastMutation && room === lastRoom) {
            if (connections) { drawSocial(connections); lastSocialRefresh = Date.now(); }
            liveRematch=ballot;
            install(next, true);
          }
        } else {
          const [rooms, connections] = await Promise.all([rpc('arcade_room_list'), refreshSocial ? arcadeSocial.call('list') : null]);
          if (active && !busy && mutation === lastMutation && !room) {
            drawRooms(rooms);
            if (connections) { drawSocial(connections); lastSocialRefresh = Date.now(); }
          }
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
      if (action === 'mtb') return show('mtb-downhill', {mtbLive:true});
      if (action === 'golf') return show('golf-online');
      if (action === 'refresh') return refresh();
      if (action === 'browse') { install({}); say(''); quickPlay.refresh(); return refresh(); }
      if (action === 'play') return enterMatch();
      if (action === 'copy-room') return copy(room.code);
      if (action === 'join') return roomAction('join', {engine:button.dataset.engine,lobby_id:button.dataset.id});
      if (!room || busy) return;
      const args = {engine:room.engine,lobby_id:room.id};
      if (action.startsWith('rematch-')) return run(async()=>{
        const response=await rematchCall(action.slice(8),room.id);
        if(response.room)install(response.room);
        else {liveRematch=response;drawLobby();}
      });
      if (action === 'ready') return roomAction('ready', {...args,ready:!room.players[room.seat].ready});
      if (action === 'start') return roomAction('start', args, true);
      if (action === 'leave' && (room.seat!==0 || confirm('Close this room for both players?'))) {
        await roomAction('leave', args);
        if (room?.phase === 'closed') install({});
        return refresh();
      }
    }

    const controlIsGamePicker = control => control.name==='game' && control.form?.dataset.roomForm==='create';

    function change(event) {
      if (event.target.form?.dataset.roomForm === 'privacy') event.target.form.dataset.changed = 'true';
      if (controlIsGamePicker(event.target)) {
        browser.querySelector('[data-shootout-options]').hidden = event.target.value!=='turn:shootout';
        const onlyPrivate=privateOnly.has(event.target.value);
        const access=event.target.form.elements.visibility;
        if(onlyPrivate)access.value='invite';
        access.disabled=onlyPrivate;
        access.dispatchEvent(new Event('change',{bubbles:true}));
      }
      if (event.target.name !== 'visibility') return;
      browser.querySelector('[data-access-help]').textContent = event.target.value === 'friends'
        ? 'Accepted friends can see and join this room.'
        : 'Send a direct invitation to a friend after creating the room.';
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
        const visibility = data.get('visibility');
        if (engine==='live' && game_id==='rocket-arena') {
          return run(async()=>install(await rpc('arcade_v81_rocket_room')));
        }
        if (engine==='live' && game_id==='obstacle-royale') {
          return run(async()=>install(await rpc('arcade_v81_obstacle_room')));
        }
        const rounds = Number(data.get('rounds')), timing = data.get('timing');
        const custom = engine==='turn' && game_id==='shootout' && (rounds!==5 || timing!=='standard');
        return run(async () => install(custom
          ? await rpc('arcade_v8_shootout',{action:'create',visibility,rounds,timing})
          : await rpc('arcade_v7_create_room',{engine,game_id,visibility})));
      }
      if (action === 'join') return roomAction('join', {room_code:data.get('code').trim().toLowerCase()});
      if (action === 'invite') return run(async () => {
        await arcadeSocial.invite('send', {reference:data.get('friend'), engine:room.engine, lobby_id:room.id});
        say('Game invitation sent.');
      });
      await run(async () => {
        if (action === 'privacy') {
          const state = await arcadeSocial.call('settings', {
            allow_requests:data.has('allow-requests'), show_status:data.has('show-status')
          });
          if (active) { delete form.dataset.changed; drawSocial(state); }
          say('Privacy settings saved.');
        } else {
          const state = await arcadeSocial.call('request', {username:data.get('username').trim()});
          if (active) { form.reset(); drawSocial(state); }
          say('Friend request sent.');
        }
      });
    }

    function friendAction(event) {
      const control = event.target.closest('button[data-social]');
      if (!control || busy) return;
      const action = control.dataset.social;
      const reference = control.dataset.id;
      if (action === 'block' && !confirm('Block this player and remove the connection?')) return;
      return run(async () => {
        if (action === 'game-accept') {
          install(await arcadeSocial.invite('accept', {reference}));
        } else {
          if (action === 'game-decline') await arcadeSocial.invite('decline', {reference});
          const state = await arcadeSocial.call(action === 'game-decline' ? 'list' : action, {reference});
          if (active) { control.blur(); drawSocial(state); }
        }
        arcadeSocial.heartbeat();
      });
    }

    async function init() {
      if (!arcadeOnline.ready) { say('Online play requires Supabase setup.'); return; }
      try {
        if (!arcadeOnline.hasSession()) throw Error('Connect your profile to join multiplayer.');
        const account = await arcadeOnline.profile();
        if (!account.username || account.banned) throw Error(account.banned ? 'This account is suspended.' : 'Choose a username in Account settings to join multiplayer.');
        if (!active) return;
        canPlay = true;
        drawLobby();
        quickPlay.refresh();
        refresh();
        interval = setInterval(refresh, 2500);
      } catch (error) {
        if (active) profilePrompt.hidden = false;
        say(error.message);
      }
    }

    el.addEventListener('click',click);
    el.addEventListener('click',friendAction);
    el.addEventListener('submit',submit);
    el.addEventListener('change',change);
    init();
    return () => {
      active = false;
      clearInterval(interval);
      quickPlay.dispose();
      closeSpectatorList();
      closeFriendActivity();
      el.removeEventListener('click',click);
      el.removeEventListener('click',friendAction);
      el.removeEventListener('submit',submit);
      el.removeEventListener('change',change);
    };
  }

  return {render};
})();
