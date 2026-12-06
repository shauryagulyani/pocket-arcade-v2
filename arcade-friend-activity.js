const arcadeFriendActivity = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;
  const categories = {achievement:'Achievements',record:'Personal bests',cosmetic:'New cosmetics',match:'Match results'};
  const markup = `<details class="v5-panel friend-activity" data-friend-activity>
    <summary>Friend activity</summary>
    <p class="v5-status" role="status"></p>
    <button class="btn" data-friend-activity-action="refresh">Refresh activity</button>
    <div data-friend-activity-body></div>
  </details>`;

  function describe(entry) {
    const game = GAMES.find(game=>game.id===entry.subject);
    if (entry.kind==='achievement') return 'Unlocked '+(arcadeProgress.title(entry.subject) || 'an achievement');
    if (entry.kind==='cosmetic') {
      const item = arcadeWallet.catalogue.find(item=>item.id===entry.subject);
      return 'Added '+(item?.name || 'a cosmetic')+' to their locker';
    }
    if (entry.kind==='record') return 'Posted a personal best in '+(game?.name || 'an arcade game');
    const opponentsGame = entry.subject==='shootout' ? 'Hoops Shootout' : game?.name || 'an arcade game';
    return (entry.result==='win'?'Won':entry.result==='draw'?'Drew':'Finished')+' a '+opponentsGame+' match';
  }

  function mount(panel,isVisible) {
    const controller = new AbortController();
    const options = {signal:controller.signal};
    const status = panel.querySelector('[role=status]');
    const content = panel.querySelector('[data-friend-activity-body]');
    let pending = false, snapshot;

    function draw() {
      content.innerHTML = `<form data-friend-activity-privacy>
        <fieldset><legend>Share with accepted friends</legend>
          <p>Choose what friends can see from the last 14 days.</p>
          ${Object.entries(categories).map(([id,label])=>`<label><input type="checkbox" name="share" value="${id}"
            ${snapshot.sharing.includes(id)?'checked':''}> ${label}</label>`).join('')}
          <button class="btn">Save activity privacy</button>
        </fieldset></form>
      <h4>Updates</h4>
      ${snapshot.feed.length ? `<ul class="activity-entries">${snapshot.feed.map(entry=>`<li>
        <strong>${escape(entry.username)}</strong> <span>${escape(describe(entry))}</span>
        <small>${new Date(entry.happened).toLocaleString()}</small></li>`).join('')}</ul>` : '<p>No shared activity in the last 14 days.</p>'}
      <h4>Favourite friends</h4>
      ${snapshot.friends.length ? `<ul class="activity-entries">${snapshot.friends.map(friend=>`<li>
        <strong>${escape(friend.username)}</strong><button class="btn" data-friend-activity-action="favourite" data-id="${escape(friend.reference)}"
          aria-pressed="${friend.favourite}">${friend.favourite?'Remove favourite':'Favourite'} ${escape(friend.username)}</button>
      </li>`).join('')}</ul>` : '<p>Add a friend to organise your favourites.</p>'}
      <h4>Recent players</h4>
      ${snapshot.recent.length ? `<ul class="activity-entries">${snapshot.recent.map(player=>`<li>
        <strong>${escape(player.username)}</strong><small>${new Date(player.lastMatch).toLocaleString()}</small>
        ${snapshot.friends.some(friend=>friend.username===player.username) ? '' : `<button class="btn"
          data-friend-activity-action="connect" data-name="${escape(player.username)}">Send friend request</button>`}
      </li>`).join('')}</ul>` : '<p>Finish a supported multiplayer match to see recent players.</p>'}`;
    }

    async function update(action, fields = {}) {
      if (pending || !isVisible() || !panel.open || controller.signal.aborted) return;
      pending = true;
      status.textContent = 'Checking activity…';
      try {
        if (action==='connect') {
          await arcadeSocial.call('request',{username:fields.username});
          status.textContent = 'Friend request sent.';
        } else {
          snapshot = await rpc('arcade_v8_activity',{action,...fields},controller.signal);
          if (controller.signal.aborted) return;
          draw();
          status.textContent = action==='sharing' ? 'Activity privacy saved.' : '';
        }
      } catch (error) {
        if (!controller.signal.aborted) status.textContent = error.message;
      } finally { pending = false; }
    }

    panel.addEventListener('toggle',()=>update('get'),options);
    panel.addEventListener('click',event=>{
      const button = event.target.closest('[data-friend-activity-action]');
      const action = button?.dataset.friendActivityAction;
      if (action==='refresh') update('get');
      if (action==='favourite') update('favourite',{reference:button.dataset.id,enabled:button.getAttribute('aria-pressed')!=='true'});
      if (action==='connect') update('connect',{username:button.dataset.name});
    },options);
    panel.addEventListener('submit',event=>{
      if (!event.target.hasAttribute('data-friend-activity-privacy')) return;
      event.preventDefault();
      update('sharing',{sharing:new FormData(event.target).getAll('share')});
    },options);
    return () => controller.abort();
  }
  return {markup,mount};
})();
