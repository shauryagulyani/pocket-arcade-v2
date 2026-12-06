const arcadeParties = (() => {
  const {escape, rankRpc:rpc} = arcadeOnline;
  const games = {'turn:chess':'Chess', 'turn:shootout':'Hoops Shootout', 'live:pong':'Live Pong', 'webgl:buildbattle':'Build Battle 3D'};
  const call = (action, fields = {}) => rpc('arcade_v8_party', {action,...fields});

  function mount() {
    const panel = document.querySelector('.arcade-party');
    const content = panel.querySelector('[data-party-content]');
    const status = panel.querySelector('[role=status]');
    let state, friends = [], busy = false, pending = false, generation = 0;
    let rendered = '';
    const button = (action, label, id = '', disabled = false) =>
      `<button class="btn" data-party-action="${action}" data-id="${escape(id)}" ${disabled ? 'disabled' : ''}>${label}</button>`;

    function draw() {
      const me = state?.members.find(member => member.self);
      const invite = state?.inParty && state.leader && state.members.length < 4 && friends.length
        ? `<form data-party-form="invite"><label>Invite a friend<select name="reference">
            ${friends.map(friend => `<option value="${escape(friend.id)}">${escape(friend.username)}</option>`).join('')}
          </select></label><button class="btn">Send invite</button></form>` : '';
      const launch = state?.leader && `<form data-party-form="launch">
        <label>Party game<select name="game_id">${Object.entries(games).map(([id,name]) =>
          `<option value="${id}">${name}</option>`).join('')}</select></label>
        <button class="btn" ${state.members.length !== 2 || !state.members.every(member => member.ready) ? 'disabled' : ''}>Create match lobby</button>
        <small>These games need two ready party members. Both players confirm readiness in the match lobby.</small>
      </form>`;
      const markup = !state ? '' : state.inParty
        ? `<h3>Your party <small>${state.members.length}/4</small></h3>
          <ul class="party-roster">${state.members.map(member => `<li><strong>${escape(member.name)}${member.self ? ' (you)' : ''}</strong>
            <small>${member.leader ? 'Leader · ' : ''}${member.ready ? 'Ready' : 'Not ready'}</small>
            ${state.leader && !member.self ? button('transfer','Make leader',member.id) + button('remove','Remove',member.id) : ''}
          </li>`).join('')}</ul>
          <div class="v5-actions">${button('ready',me?.ready ? 'Cancel ready' : 'Ready')}${button('leave','Leave party')}</div>
          ${state.match ? button('match',state.match.invite ? 'Join party match' : 'Open party match') : ''}
          ${invite}${launch || ''}`
        : `<h3>Party</h3>${button('create','Create party')}
          ${state.invites.length ? '<h4>Invitations</h4>' : ''}
          ${state.invites.map(entry => `<div class="room-friend"><strong>${escape(entry.leader)}</strong>
            ${button('accept','Accept',entry.id)}${button('decline','Decline',entry.id)}</div>`).join('')}`;
      if (markup === rendered) return;
      const selected = Object.fromEntries([...content.querySelectorAll('select')].map(select => [select.name,select.value]));
      const focused = content.contains(document.activeElement) ? document.activeElement : null;
      content.innerHTML = markup;
      for (const select of content.querySelectorAll('select')) {
        if ([...select.options].some(option => option.value === selected[select.name])) select.value = selected[select.name];
      }
      if (focused) {
        [...content.querySelectorAll('button, select')].find(control => control.tagName === focused.tagName &&
          control.dataset.partyAction === focused.dataset.partyAction && control.dataset.id === focused.dataset.id &&
          control.name === focused.name && control.textContent === focused.textContent)?.focus({preventScroll:true});
      }
      rendered = markup;
    }

    async function refresh() {
      if (!panel.open || document.hidden || busy || pending) return;
      if (!arcadeOnline.hasSession()) {
        status.textContent = 'Connect an online profile to use parties.';
        if (!rendered) {
          rendered = button('account','Open account settings');
          content.innerHTML = rendered;
        }
        return;
      }
      pending = true;
      const version = generation;
      try {
        const next = await call('get');
        if (version !== generation) return;
        const social = next.leader ? await arcadeSocial.call('list') : null;
        if (version !== generation) return;
        state = next;
        friends = (social?.friends || []).filter(friend => friend.state === 'accepted');
        draw();
        status.textContent = '';
      } catch (error) {
        if (version === generation) status.textContent = error.message;
      } finally { pending = false; }
    }

    async function run(action, fields) {
      if (busy) return;
      if (action === 'account') { panel.open = false; show('online'); return; }
      busy = true;
      generation++;
      status.textContent = 'Connecting…';
      try {
        if (action === 'match') {
          const match = state.match;
          const room = match.invite
            ? await arcadeSocial.invite('accept',{reference:match.invite})
            : await rpc('arcade_lobby',{action:'get',engine:match.engine,lobby_id:match.id});
          panel.open = false;
          show('multiplayer',room);
        } else {
          state = await call(action,fields);
          draw();
        }
        status.textContent = action === 'invite' ? 'Party invitation sent.' : '';
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    }

    panel.addEventListener('toggle',refresh);
    document.addEventListener('visibilitychange',refresh);
    let interval;
    panel.addEventListener('toggle', () => {
      clearInterval(interval);
      if (panel.open) interval = setInterval(refresh,4000);
    });
    panel.addEventListener('click',event => {
      const control = event.target.closest('[data-party-action]');
      if (!control) return;
      const action = control.dataset.partyAction;
      if (action === 'remove' && !confirm('Remove this player from the party?')) return;
      const fields = control.dataset.id ? {reference:control.dataset.id} : {};
      if (action === 'ready') fields.ready = !state.members.find(member => member.self).ready;
      run(action,fields);
    });
    panel.addEventListener('submit',event => {
      const action = event.target.dataset.partyForm;
      if (!action) return;
      event.preventDefault();
      run(action,Object.fromEntries(new FormData(event.target)));
    });
  }
  return {mount};
})();
