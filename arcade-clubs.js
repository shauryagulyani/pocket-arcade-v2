const arcadeClubs = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;
  const icons = {comet:'☄',flag:'⚑',spark:'✦',tower:'♜'};
  const categories = {'club-details':'Club name or description','member-behaviour':'Member behaviour',other:'Other'};
  const roles = {owner:'Owner',moderator:'Moderator',member:'Member'};
  const call = (action, fields = {}, signal) => rpc('arcade_v8_club',{action,...fields},signal);
  const labelFor = key => key[0].toUpperCase()+key.slice(1);

  function clubForm(action, club = {}) {
    return `<form data-club-form="${action}" class="club-form">
      <label>Club name <input name="name" required maxlength="36" minlength="3" value="${escape(club.name)}"></label>
      <label>Tag <input name="tag" required maxlength="6" minlength="2" pattern="[A-Za-z0-9]{2,6}" value="${escape(club.tag)}"></label>
      <label>Logo <select name="logo">${Object.entries(icons).map(([id,icon])=>
        `<option value="${id}" ${club.logo===id?'selected':''}>${icon} ${labelFor(id)}</option>`).join('')}</select></label>
      <label>Description <textarea name="description" maxlength="240">${escape(club.description)}</textarea></label>
      <button class="btn big">${action==='create'?'Create private club':'Save club details'}</button>
    </form>`;
  }

  function render(root) {
    const controller = new AbortController();
    const events = {signal:controller.signal};
    root.innerHTML = `<section class="arcade-clubs"><header class="v5-sectionhero">
      <h2>Clubs</h2><p>Invite friends and see your club’s progress together.</p></header>
      <p class="v5-status" role="status"></p><div data-club-content></div></section>`;
    const panel = root.querySelector('.arcade-clubs');
    const content = panel.querySelector('[data-club-content]');
    const status = panel.querySelector('[role=status]');
    let state = null, busy = false;
    const button = (action,text,id = '') => `<button class="btn" data-club-action="${action}" data-id="${escape(id)}">${text}</button>`;

    function draw(friends = []) {
      if (!state) {
        content.innerHTML = arcadeOnline.hasSession() ? button('refresh','Refresh clubs') : button('account','Open account settings');
        return;
      }
      const club = state.club;
      if (!club) {
        content.innerHTML = `<div class="club-columns"><section class="v5-panel"><h3>Private club</h3>${clubForm('create')}</section>
          <section class="v5-panel"><h3>Invitations</h3>
            ${state.invites.length ? state.invites.map(invitation=>`<article class="club-member">
              <strong>[${escape(invitation.tag)}] ${escape(invitation.name)}</strong>
              <small>Invited by ${escape(invitation.inviter)}</small><div class="v5-actions">
                ${button('accept','Accept invitation',invitation.id)}${button('decline','Decline',invitation.id)}
              </div></article>`).join('') : '<p>No club invitations.</p>'}${button('refresh','Refresh invitations')}</section></div>`;
        return;
      }
      const staff = club.role==='owner' || club.role==='moderator';
      const leaderboard = [...state.members].sort((a,b)=>b.xp-a.xp || a.name.localeCompare(b.name));
      const clubXP = leaderboard.reduce((sum,member)=>sum+member.xp,0);
      content.innerHTML = `<section class="v5-panel club-identity">
        <span class="club-logo" aria-hidden="true">${icons[club.logo]}</span>
        <div><h3>[${escape(club.tag)}] ${escape(club.name)}</h3><p>${escape(club.description)}</p>
          <small>Private club · ${club.count}/20 members · ${roles[club.role]}</small></div>
        ${button('refresh','Refresh club')}</section>
        <div class="club-columns">
          <section class="v5-panel"><h3>Members</h3>
            ${state.members.map(member=>`<article class="club-member"><strong>${escape(member.name)}</strong>
              <small>${roles[member.role]}${member.self?' · You':''}</small>
              ${member.self ? '' : `<div class="v5-actions">
                ${club.role==='owner' ? button(member.role==='moderator'?'make-member':'make-moderator',
                  member.role==='moderator'?'Remove moderator role':'Make moderator',member.id)+button('transfer','Transfer ownership',member.id) : ''}
                ${staff && member.role==='member' || club.role==='owner' && member.role==='moderator' ? button('remove','Remove from club',member.id) : ''}
                ${button('block','Block player',member.id)}
              </div>`}</article>`).join('')}
            ${staff && friends.length ? `<form data-club-form="invite" class="club-form">
              <label>Friend to invite <select name="reference">${friends.map(friend=>
                `<option value="${escape(friend.id)}">${escape(friend.username)}</option>`).join('')}</select></label>
              <button class="btn">Send club invitation</button>
            </form>` : ''}
          </section>
          <section class="v5-panel"><h3>Club leaderboard</h3>
            <p>${clubXP.toLocaleString()} combined account XP</p>
            <ol class="club-leaders">${leaderboard.map(member=>`<li><strong>${escape(member.name)}</strong><span>${member.xp.toLocaleString()} XP</span></li>`).join('')}</ol>
            <h3>Club achievements</h3>
            <ul class="club-milestones"><li>Found a club · Unlocked</li>
              <li>Reach three members · ${club.count>=3?'Unlocked':'In progress'}</li>
              <li>Reach 500 combined XP · ${clubXP>=500?'Unlocked':'In progress'}</li></ul>
          </section>
        </div>
        ${club.role==='owner' ? `<details class="v5-panel"><summary>Edit club</summary>${clubForm('edit',club)}</details>` : ''}
        <details class="v5-panel"><summary>Club privacy and reports</summary>
          <form data-club-form="report" class="club-form">
            <label>Report category <select name="category">${Object.entries(categories).map(([id,label])=>
              `<option value="${id}">${label}</option>`).join('')}</select></label>
            <label>Player <select name="reference"><option value="">Club as a whole</option>
              ${state.members.filter(member=>!member.self).map(member=>`<option value="${escape(member.id)}">${escape(member.name)}</option>`).join('')}</select></label>
            <button class="btn">Send report</button>
          </form><div class="v5-actions">${button('leave','Leave club')}${club.role==='owner'?button('delete','Delete club'):''}</div>
        </details>`;
    }

    async function update(action, fields = {}) {
      if (busy || !arcadeOnline.hasSession() || controller.signal.aborted) return;
      busy = true;
      status.textContent = 'Checking your club…';
      try {
        state = await call(action,fields,controller.signal);
        const club = state.club;
        const friends = club && ['owner','moderator'].includes(club.role)
          ? (await arcadeSocial.call('list').catch(() => ({friends:[]}))).friends
            .filter(friend=>friend.state==='accepted' && !state.members.some(member=>member.name===friend.username))
          : [];
        if (controller.signal.aborted) return;
        draw(friends);
        status.textContent = {
          invite:'Club invitation sent.',report:'Club report submitted.',block:'Player blocked. You left the shared club.',
          accept:'Joined the club.',role:'Club role updated.',create:'Private club created.',edit:'Club details saved.',
          leave:'You left the club.',delete:'The club was deleted.',transfer:'Club ownership transferred.'
        }[action] || '';
      } catch (error) {
        if (!controller.signal.aborted) status.textContent = error.message;
      } finally { busy = false; }
    }

    panel.addEventListener('click',event=>{
      const control = event.target.closest('[data-club-action]');
      if (!control) return;
      const action = control.dataset.clubAction;
      if (action==='account') { show('online'); return; }
      if (action==='refresh') { update('get'); return; }
      const confirmation = {block:'Block this player and leave the shared club?',delete:'Delete this club for all members?',
        remove:'Remove this member from the club?',transfer:'Transfer ownership of this club?',leave:'Leave the club?'};
      if (confirmation[action] && !confirm(confirmation[action])) return;
      if (action==='make-moderator' || action==='make-member') {
        update('role',{reference:control.dataset.id,details:{role:action==='make-moderator'?'moderator':'member'}});
      } else {
        update(action,control.dataset.id?{reference:control.dataset.id}:{});
      }
    },events);
    panel.addEventListener('submit',event=>{
      const action = event.target.dataset.clubForm;
      if (!action) return;
      event.preventDefault();
      const {reference,...details} = Object.fromEntries(new FormData(event.target));
      update(action,{details,...(reference?{reference}:{})});
    },events);
    draw();
    update('get');
    return () => controller.abort();
  }

  function reportPanel(root) {
    const panel = document.createElement('details');
    panel.className = 'v5-panel club-report-review';
    panel.innerHTML = '<summary>Club reports</summary><p class="v5-status" role="status"></p><div data-club-reports></div>';
    root.append(panel);
    const status = panel.querySelector('[role=status]');
    const reports = panel.querySelector('[data-club-reports]');
    let busy = false;
    async function update(id) {
      if (busy || !panel.open) return;
      busy = true;
      status.textContent = 'Loading club reports…';
      try {
        const rows = await call(id?'review':'reports',id?{reference:id}:{});
        if (!panel.isConnected) return;
        reports.innerHTML = rows.map(row=>`<article class="club-member"><strong>[${escape(row.tag)}] ${categories[row.category]}</strong>
          <small>Reported by ${escape(row.author || 'Deleted profile')}${row.target?' · Concerning '+escape(row.target):''}</small>
          <button class="btn" data-club-review="${escape(row.id)}">Mark reviewed</button></article>`).join('') || '<p>No open club reports.</p>';
        status.textContent = id ? 'Report marked reviewed.' : '';
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    }
    panel.addEventListener('toggle',()=>update());
    panel.addEventListener('click',event=>{
      const id = event.target.closest('[data-club-review]')?.dataset.clubReview;
      if (id && confirm('Mark this report reviewed?')) update(id);
    });
  }

  return {render,reportPanel};
})();
