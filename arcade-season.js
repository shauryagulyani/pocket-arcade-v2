const arcadeSeasonStyle = (() => {
  const icons = {banner:'▰',frame:'◎',title:'◆',theme:'✧',badge:'✦'};
  let active = null, loading;
  const accent = value => /^#[0-9a-f]{6}$/i.test(value || '') ? value : '#5e70cb';

  function apply(style) {
    active = style;
    const {theme,frame,banner} = style.equipped;
    document.body.classList.toggle('season-theme-active',Boolean(theme));
    document.body.classList.toggle('season-frame-active',Boolean(frame));
    document.body.classList.toggle('season-banner-active',Boolean(banner));
    for (const [slot,entry] of Object.entries({theme,frame,banner})) {
      document.body.style.setProperty('--season-'+slot,entry ? accent(entry.accent) : '');
    }
    return active;
  }

  async function call(action = 'get', fields = {}) {
    return apply(await arcadeOnline.rankRpc('arcade_v8_season_style',{action,...fields}));
  }

  function refresh() {
    if (loading) return loading;
    if (!arcadeOnline.status()?.username || arcadeOnline.status().banned) return Promise.resolve(null);
    loading = call().catch(() => null).finally(() => { loading = null; });
    return loading;
  }

  function mount() {
    window.addEventListener('arcade-account-status',refresh);
    refresh();
  }

  return {icons,accent,call,refresh,mount,status:()=>active};
})();
const arcadeSeason = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;
  const questNames = {
    'first-match':'Complete an online match',
    'two-modes':'Finish a verified match in two different games',
    'two-rivals':'Face two different players in Hoops Shootout or Moto Rush',
    'golf-days':'Finish verified Mini Golf rounds on two days'
  };

  function render(root,entry) {
    let active = true, busy = false, data = null, notice = '', page = 0, tab = entry?.section==='locker'?'locker':'track', weekly = null;
    root.innerHTML = `<section class="arcade-season"><div class="season-hero">
      <p>FREE SEASON</p><h2>Arcade Origins</h2>
      <span>Earn Season XP from daily bonuses and eligible account achievements. Claim rewards whenever you’re ready.</span>
      <button class="btn" data-season="achievements">View achievements</button>
    </div><div class="season-content"></div><p class="v5-status" role="status"></p></section>`;
    const content = root.querySelector('.season-content');
    const message = root.querySelector('[role=status]');
    const itemFor = id => arcadeWallet.catalogue.find(item=>item.id===id);
    const {icons,accent} = arcadeSeasonStyle;
    const category = key => key[0].toUpperCase()+key.slice(1);
    const pageSize = 10;

    function weeklyQuests() {
      if (!weekly) return busy ? '<p>Loading weekly quests…</p>' :
        '<button class="btn" data-season="quests-refresh">Refresh quests</button>';
      return `<section class="season-quests">
        <p>Verified Hoops Shootout, Moto Rush and Mini Golf results earn account XP through quests. Days use UTC. You can still claim last week’s rewards.</p>
        <label>Quest week <select data-season-week ${busy?'disabled':''}>
          <option value="${escape(weekly.current)}" ${weekly.week===weekly.current?'selected':''}>This week</option>
          <option value="${escape(weekly.previous)}" ${weekly.week===weekly.previous?'selected':''}>Last week</option>
        </select></label>
        <button class="btn" data-season="quests-refresh" ${busy?'disabled':''}>Refresh quests</button>
        <div class="season-rewards">${weekly.quests.map(quest=>`<article class="season-reward">
          <div class="season-reward-label"><h3>${questNames[quest.id]}</h3>
          <label>${quest.progress} / ${quest.target} <progress value="${quest.progress}" max="${quest.target}"></progress></label>
          <button class="btn" data-season="quest-claim" data-quest="${escape(quest.id)}"
            ${busy||quest.claimed||quest.progress<quest.target?'disabled':''}>${quest.claimed?'Claimed':`Claim ${quest.xp} XP`}</button></div>
        </article>`).join('')}</div>
      </section>`;
    }

    function cosmeticLocker() {
      const style = arcadeSeasonStyle.status();
      if (!style) return '<p>Season appearance is unavailable.</p>';
      const equipped = style.equipped;
      const title = equipped.title?.name || '';
      const banner = equipped.banner ? accent(equipped.banner.accent) : '#354875';
      const frame = equipped.frame ? accent(equipped.frame.accent) : '#a7c1d7';
      return `<div class="season-style-preview" style="--preview-banner:${banner};--preview-frame:${frame}">
        <span aria-hidden="true">${arcadeOnline.icons[arcadeOnline.status()?.icon] || arcadeOnline.icons.gamepad}</span>
        <div><strong>${escape(arcadeOnline.status()?.username || 'Player')}</strong>
          ${title ? `<small>${escape(title)}</small>` : ''}
          ${equipped.badge ? `<small>✦ ${escape(equipped.badge.name)}</small>` : ''}</div>
      </div>
      ${style.owned.length ? `<div class="season-rewards">${style.owned.map(item=>{
        const selected = equipped[item.kind]?.id === item.id;
        return `<article class="season-reward" style="--reward:${accent(item.accent)}">
          <div class="season-reward-art" aria-hidden="true">${icons[item.kind]}</div>
          <div class="season-reward-label"><small>${category(item.kind)}</small><h3>${escape(item.name)}</h3>
            <button class="btn" data-season="${selected?'unequip':'equip'}" data-id="${escape(item.id)}" data-slot="${escape(item.kind)}"
              ${busy?'disabled':''}>${selected?'Unequip':'Equip'}</button>
          </div></article>`;
      }).join('')}</div>` : '<p>Earn cosmetics from the season track or MTB weekly challenges.</p>'}`;
    }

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
      const pages = Math.ceil(data.rewards.length/pageSize);
      page = Math.max(0,Math.min(page,pages-1));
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
      <nav class="season-tabs" aria-label="Season sections">
        <button class="btn" data-season="track" aria-pressed="${tab==='track'}">Reward track</button>
        <button class="btn" data-season="locker" aria-pressed="${tab==='locker'}">Season locker</button>
        <button class="btn" data-season="quests" aria-pressed="${tab==='quests'}">Weekly quests</button>
      </nav>
      ${tab==='locker' ? cosmeticLocker() : tab==='quests' ? weeklyQuests() : `<div class="season-pages">
        <label>Reward levels <select data-season-page>${Array.from({length:pages},(_,index)=>
          `<option value="${index}" ${page===index?'selected':''}>${index*pageSize+1}–${Math.min((index+1)*pageSize,data.rewards.length)}</option>`).join('')}</select></label>
        <span>${data.rewards.filter(reward=>reward.claimed).length}/${data.rewards.length} claimed</span>
      </div>
      <div class="season-rewards">${data.rewards.slice(page*pageSize,(page+1)*pageSize).map(reward=>{
        const appearance = reward.appearance;
        const item = itemFor(reward.item);
        const locked = data.xp<reward.xp;
        const coins = reward.coins !== null;
        const needsWallet = coins && !data.wallet && !locked && !reward.claimed;
        return `<article class="season-reward" style="--reward:${appearance ? accent(appearance.accent) : item?.color || '#86672f'}">
          <div class="season-reward-art" aria-hidden="true">${appearance ? icons[appearance.kind] : item?.icon || '◉'}</div>
          <div class="season-reward-label"><small>Level ${reward.tier} · ${reward.xp} XP</small>
            <h3>${escape(appearance?.name || item?.name || (coins ? reward.coins+' account coins' : 'Cosmetic'))}</h3>
            ${appearance ? `<small>${category(appearance.kind)}</small>` : ''}
            <button class="btn" data-season="${needsWallet?'wallet':'claim'}" data-tier="${reward.tier}"
              ${busy||locked||reward.claimed?'disabled':''}>${reward.claimed?'Claimed':locked?'Locked':needsWallet?'Open account wallet':'Claim reward'}</button>
          </div></article>`;
      }).join('')}</div>`}`;
    }

    async function load(action = 'get', season = data?.id || 'origins', tier) {
      if (!arcadeOnline.hasSession() || busy) return;
      busy = true;
      notice = '';
      draw();
      try {
        data = await rpc('arcade_v8_season',{action,season_id:season,...(tier?{tier}:{})});
        await arcadeSeasonStyle.call().catch(() => null);
        if (action === 'claim') {
          notice = 'Reward claimed.';
          await rpc('arcade_inbox').then(arcadeOnline.applyGifts).catch(() => {});
          await arcadeAccountWallet.refresh().catch(() => {});
        }
      } catch (error) { notice = error.message; }
      finally { busy = false; draw(); }
    }

    async function styleAction(control) {
      if (busy) return;
      busy = true;
      try {
        if (control.dataset.season==='equip') await arcadeSeasonStyle.call('equip',{cosmetic_id:control.dataset.id});
        else await arcadeSeasonStyle.call('clear',{slot:control.dataset.slot});
        notice = 'Season appearance updated.';
      } catch (error) { notice = error.message; }
      finally { busy = false; draw(); }
    }

    async function loadQuests(week = weekly?.week, quest) {
      if (busy) return;
      busy = true;
      notice = '';
      draw();
      try {
        weekly = await rpc('arcade_v8_weekly_quests',{
          action:quest?'claim':'get',week_start:week || null,quest_id:quest || null
        });
        if (quest) notice = weekly.claimedNow ? 'Account XP earned.' : 'Quest already claimed.';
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
      if (['track','locker','quests'].includes(action)) {
        tab = action;
        if (tab==='quests' && !weekly) loadQuests().then(() => section.querySelector('[data-season=quests]')?.focus({preventScroll:true}));
        else {
          draw();
          section.querySelector(`[data-season=${action}]`)?.focus({preventScroll:true});
        }
      }
      if (action === 'equip' || action === 'unequip') styleAction(control);
      if (action === 'quests-refresh') loadQuests(null);
      if (action === 'quest-claim') loadQuests(weekly.week,control.dataset.quest);
      if (action === 'refresh') load();
      if (action === 'claim') load('claim',data.id,Number(control.dataset.tier));
    });
    section.addEventListener('change',event=>{
      if (event.target.matches('[data-season-history]')) { page = 0; load('get',event.target.value); }
      if (event.target.matches('[data-season-week]')) loadQuests(event.target.value);
      if (event.target.matches('[data-season-page]')) {
        page = Number(event.target.value);
        draw();
        section.querySelector('[data-season-page]').focus({preventScroll:true});
      }
    });
    draw();
    load();
    return () => { active = false; };
  }
  return {render,questNames};
})();
