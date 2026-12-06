const arcadeSeason = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;

  function render(root) {
    let active = true, busy = false, data = null, notice = '';
    root.innerHTML = `<section class="arcade-season"><div class="season-hero">
      <p>FREE SEASON</p><h2>Arcade Origins</h2>
      <span>Earn Season XP from daily bonuses and eligible account achievements. Claim rewards whenever you’re ready.</span>
      <button class="btn" data-season="achievements">View achievements</button>
    </div><div class="season-content"></div><p class="v5-status" role="status"></p></section>`;
    const content = root.querySelector('.season-content');
    const message = root.querySelector('[role=status]');
    const itemFor = id => arcadeWallet.catalogue.find(item=>item.id===id);

    function draw() {
      if (!active) return;
      message.textContent = notice;
      if (!data) {
        content.innerHTML = busy ? '<p>Loading your rewards…</p>' : arcadeOnline.hasSession()
          ? '<button class="btn" data-season="refresh">Refresh rewards</button>'
          : '<button class="btn" data-season="account">Connect an account</button>';
        return;
      }
      const next = data.rewards.find(reward=>reward.xp>data.xp);
      content.innerHTML = `<section class="season-progress">
        <div><strong>${escape(data.name)}</strong><p>${data.xp.toLocaleString()} Season XP</p></div>
        ${next ? `<label>Level ${next.tier} at ${next.xp} XP
          <progress max="${next.xp}" value="${data.xp}"></progress></label>` : '<p>All reward levels unlocked</p>'}
        <button class="btn" data-season="refresh" ${busy?'disabled':''}>Refresh</button>
      </section>
      ${data.history.length ? `<label>Season history <select data-season-history>
        ${[{id:'origins',name:'Arcade Origins'},...data.history.filter(season=>season.id!=='origins')].map(season =>
          `<option value="${escape(season.id)}" ${season.id===data.id?'selected':''}>${escape(season.name)}</option>`).join('')}
      </select></label>` : ''}
      <div class="season-rewards">${data.rewards.map(reward=>{
        const item = itemFor(reward.item);
        const locked = data.xp<reward.xp;
        const coins = reward.coins !== null;
        const needsWallet = coins && !data.wallet && !locked && !reward.claimed;
        return `<article class="season-reward" style="--reward:${item?.color || '#86672f'}">
          <div class="season-reward-art" aria-hidden="true">${item?.icon || '◉'}</div>
          <div class="season-reward-label"><small>Level ${reward.tier} · ${reward.xp} XP</small>
            <h3>${item?.name || (coins ? reward.coins+' account coins' : 'Cosmetic')}</h3>
            <button class="btn" data-season="${needsWallet?'wallet':'claim'}" data-tier="${reward.tier}"
              ${busy||locked||reward.claimed?'disabled':''}>${reward.claimed?'Claimed':locked?'Locked':needsWallet?'Open account wallet':'Claim reward'}</button>
          </div></article>`;
      }).join('')}</div>`;
    }

    async function load(action = 'get', season = data?.id || 'origins', tier) {
      if (!arcadeOnline.hasSession() || busy) return;
      busy = true;
      notice = '';
      draw();
      try {
        data = await rpc('arcade_v8_season',{action,season_id:season,...(tier?{tier}:{})});
        if (action === 'claim') {
          notice = 'Reward claimed.';
          await rpc('arcade_inbox').then(arcadeOnline.applyGifts).catch(() => {});
          await arcadeAccountWallet.refresh().catch(() => {});
        }
      } catch (error) { notice = error.message; }
      finally { busy = false; draw(); }
    }

    const section = root.querySelector('.arcade-season');
    section.addEventListener('click',event => {
      const control = event.target.closest('[data-season]');
      if (!control) return;
      const action = control.dataset.season;
      if (action === 'account') show('online');
      if (action === 'achievements') show('achievements');
      if (action === 'wallet') show('shop');
      if (action === 'refresh') load();
      if (action === 'claim') load('claim',data.id,Number(control.dataset.tier));
    });
    section.addEventListener('change',event=>{
      if (event.target.matches('[data-season-history]')) load('get',event.target.value);
    });
    draw();
    load();
    return () => { active = false; };
  }
  return {render};
})();
