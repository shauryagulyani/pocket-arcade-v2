const arcadeProgress = (() => {
  const {escape, icons, rankRpc: rpc} = arcadeOnline;
  const achievements = {
    duo: {name:'Arcade Duo', description:'Make your first friend.', xp:50},
    competitor: {name:'Match Ready', description:'Start a private match with another player.', xp:75},
    regular: {name:'Arcade Regular', description:'Claim a daily bonus on seven days.', xp:100}
  };
  const masteryNames={shootout:'Hoops Shootout',moto:'Moto Rush Challenge',golf:'Mini Golf Online'};
  const masteryLevels=[[0,'Rookie'],[100,'Regular'],[250,'Contender'],[500,'Specialist'],[900,'Master']];
  const banners = {aurora:'Aurora', neon:'Neon', sunrise:'Sunrise', ocean:'Ocean'};
  const title = id => achievements[id]?.name || '';
  const masteryLevel = xp => masteryLevels.findLast(([value])=>xp>=value)?.[1] || 'Rookie';
  const banner = id => Object.hasOwn(banners,id) ? id : 'aurora';

  function render(root) {
    let active = true, busy = false, data = null, status = '', mastery = null, mtb = null, weekly = null;
    root.innerHTML = '<div data-progression></div><div data-personal-bests></div>';
    arcadeHome.personalBests(root.querySelector('[data-personal-bests]'));
    const panel = root.querySelector('[data-progression]');

    function drawMastery() {
      if(!mastery)return '';
      return `<h3>Game mastery</h3>
        <p>Shootout and Moto Rush credit XP for up to three different opponents per UTC day. Mini Golf credits XP on your first verified round each UTC day.</p>
        <ul class="arcade-achievements">${mastery.map(game=>{
          const index=masteryLevels.findLastIndex(([threshold])=>game.xp>=threshold);
          const current=masteryLevels[index],next=masteryLevels[index+1];
          const losses=game.played-game.wins-game.draws;
          return `<li><strong>${masteryNames[game.id]} · ${current[1]}</strong>
            <span>${game.xp} mastery XP · ${game.played} played · ${game.wins} wins · ${game.draws} draws · ${losses} losses</span>
            ${next?`<label>Next badge: ${next[1]} <progress max="${next[0]-current[0]}" value="${game.xp-current[0]}"></progress></label>`:'<span>Master badge earned</span>'}</li>`;
        }).join('')}</ul>`;
    }

    function drawMtb() {
      if(!mtb) return '';
      const labels={daily:'Finish a verified live MTB race today',weekly:'Finish verified races on three different MTB trails this week'};
      const level=masteryLevel(mtb.xp);
      return `<h3>MTB Rider 3D</h3>
        <p>${level} · ${mtb.xp} mastery XP · ${mtb.played} verified finishes. Earn mastery XP on your first finish each UTC day.</p>
        <ul class="arcade-achievements">${mtb.challenges.map(challenge=>`<li>
          <strong>${labels[challenge.id]}</strong>
          <span>${challenge.progress} / ${challenge.target} · ${challenge.xp} account XP</span>
          ${challenge.id==='weekly'?'<span>Your first weekly claim also unlocks an MTB badge, title and frame in the Season Locker.</span>':''}
          <button class="btn" data-progress="mtb-claim" data-challenge="${escape(challenge.id)}"
            ${busy || challenge.claimed || challenge.progress<challenge.target ? 'disabled' : ''}>
            ${challenge.claimed?'Claimed':'Claim XP'}
          </button></li>`).join('')}</ul>`;
    }

    function drawDrills() {
      const builds=store.d.saves.buildBattleCourses || {};
      const drift=store.d.saves.driftMasters?.practice || {};
      const recorded=Object.values(drift);
      return `<h3>Practice challenges</h3><ul class="arcade-achievements">
        <li><strong>Build Battle 3D</strong><span>Edit course ${builds['edit-course']?(builds['edit-course']/1000).toFixed(1)+' s':'—'}
          · Build challenge ${builds['build-course']?(builds['build-course']/1000).toFixed(1)+' s':'—'}</span>
          <button class="btn" data-progress="buildbattle">Open practice</button></li>
        <li><strong>Drift Masters</strong><span>Best practice score ${recorded.length?Math.max(...recorded):'—'}</span>
          <button class="btn" data-progress="driftmasters">Open practice</button></li></ul>`;
    }

    function drawWeekly() {
      if(!weekly || !Array.isArray(weekly.quests)) return '';
      return `<h3>Weekly arcade challenges</h3><ul class="arcade-achievements">${weekly.quests.map(quest=>`<li>
        <strong>${escape(arcadeSeason.questNames[quest.id] || quest.id)}</strong>
        <span>${quest.progress} / ${quest.target} · ${quest.xp} account XP</span>
        <button class="btn" data-progress="weekly-claim" data-quest="${escape(quest.id)}"
          ${busy||quest.claimed||quest.progress<quest.target?'disabled':''}>
          ${quest.claimed?'Claimed':'Claim XP'}</button></li>`).join('')}</ul>`;
    }

    function draw() {
      if (!active) return;
      const account = arcadeOnline.status();
      const resolvedBanner = banner(data?.banner);
      const levelProgress = data ? data.xp % 100 : 0;
      const season = arcadeSeasonStyle.status()?.equipped;
      panel.innerHTML = `<section class="v5-panel arcade-reading">
        <div class="arcade-progress-banner" data-banner="${resolvedBanner}">
          <span class="arcade-profile-icon" aria-hidden="true">${icons[account?.icon] || icons.gamepad}</span>
          <div><h2>${escape(account?.username || 'Player progression')}</h2>
          ${data ? `<span>Level ${data.level} · ${data.xp} XP${season?.title ? ' · ' + escape(season.title.name) : title(data.title) ? ' · ' + title(data.title) : ''}</span>
            ${season?.badge ? `<span class="season-profile-badge">✦ ${escape(season.badge.name)}</span>` : ''}` : ''}</div>
        </div>
        <div class="v5-actions"><button class="btn" data-progress="appearance">Cosmetic locker</button>
          <button class="btn" data-progress="season">Season challenges</button>
          <button class="btn" data-progress="shop">Item shop</button></div>
        ${data ? `<label>Next level <progress max="100" value="${levelProgress}"></progress> ${levelProgress}/100 XP</label>
        <div class="v5-actions"><button class="btn" data-progress="claim" ${data.claimedToday || busy ? 'disabled' : ''}>
          ${data.claimedToday ? 'Daily bonus claimed' : 'Claim 30 coins + 25 XP'}</button><small>Resets at midnight UTC</small></div>
        <h3>Achievements</h3><ul class="arcade-achievements">${Object.entries(achievements).map(([id,item]) =>
          `<li><strong>${item.name}</strong><span>${item.description} · ${item.xp} XP · ${data.achievements.includes(id) ? 'Unlocked' : 'Locked'}</span></li>`).join('')}</ul>
${drawMastery()}${drawMtb()}${drawWeekly()}
        <h3>Profile appearance</h3><form data-progress-style>
          <label>Banner <select name="banner">${Object.entries(banners).map(([id,name]) =>
            `<option value="${id}" ${id===resolvedBanner?'selected':''}>${name}</option>`).join('')}</select></label>
          <label>Achievement title <select name="title"><option value="">Use locker title</option>${data.achievements.map(id =>
            `<option value="${escape(id)}" ${id===data.title?'selected':''}>${escape(title(id))}</option>`).join('')}</select></label>
          <button class="btn" ${busy?'disabled':''}>Save appearance</button>
          <button class="btn" type="button" data-progress="profile">Change avatar</button>
        </form>` : busy ? '<p>Loading your profile…</p>' : `<button class="btn" data-progress="profile">
          ${account?.username ? 'Open account settings' : 'Set up your profile'}</button>
          ${account?.username ? '<button class="btn" data-progress="retry">Try again</button>' : ''}`}
        ${drawDrills()}
        <p class="v5-status" role="status">${escape(status)}</p>
      </section>`;
    }

    async function run(action, fields = {}) {
      if (!active || busy) return;
      if (!arcadeOnline.hasSession()) { draw(); return; }
      busy = true;
      status = '';
      draw();
      try {
        const account = await arcadeOnline.profile();
        if (!account.username) { status = 'Choose a username to unlock online progression.'; return; }
        if(action==='mtb-claim') {
          mtb=await rpc('arcade_v83_mtb_progress',{action:'claim',challenge:fields.challenge});
          if(fields.challenge==='weekly') await arcadeSeasonStyle.refresh();
          status=mtb.claimedNow?'Challenge XP added.':'Challenge already claimed.';
          action='get';
          fields={};
        }
        if(action==='weekly-claim') {
          weekly=await rpc('arcade_v8_weekly_quests',{action:'claim',week_start:weekly?.week,quest_id:fields.quest});
          status=weekly.claimedNow?'Weekly challenge XP added.':'Challenge already claimed.';
          action='get';
          fields={};
        }
        [data,mastery,mtb,weekly]=await Promise.all([
          rpc('arcade_v7_progress',{action,...fields}),
          rpc('arcade_v81_mastery').catch(()=>mastery),
          rpc('arcade_v83_mtb_progress').catch(()=>mtb),
          rpc('arcade_v8_weekly_quests').catch(()=>weekly)
        ]);
        if (action === 'claim') {
          arcadeOnline.applyGifts(await rpc('arcade_inbox'));
          await arcadeAccountWallet.refresh().catch(() => {});
          status = data.newClaim ? 'Daily bonus added to your wallet.' : 'You already claimed today’s bonus.';
        }
        if (action === 'style') status = 'Appearance saved.';
      } catch (error) { status = error.message; }
      finally { busy = false; draw(); }
    }

    function click(event) {
      const control=event.target.closest('[data-progress]');
      const action=control?.dataset.progress;
      if (action === 'profile') show('online');
      if (action === 'claim') run('claim');
      if (action === 'mtb-claim') run('mtb-claim',{challenge:control.dataset.challenge});
      if (action === 'weekly-claim') run('weekly-claim',{quest:control.dataset.quest});
      if (action === 'buildbattle' || action === 'driftmasters' || action === 'shop') show(action);
      if (action === 'season') show('season',{section:'challenges'});
      if (action === 'appearance') show('season',{section:'locker'});
      if (action === 'retry') run('get');
    }
    function submit(event) {
      if (!event.target.matches('[data-progress-style]')) return;
      event.preventDefault();
      const fields = new FormData(event.target);
      run('style', {banner:fields.get('banner'), title:fields.get('title') || null});
    }
    function change(event) {
      if (event.target.name === 'banner') panel.querySelector('[data-banner]').dataset.banner = banner(event.target.value);
    }
    panel.addEventListener('click',click);
    panel.addEventListener('submit',submit);
    panel.addEventListener('change',change);
    draw();
    run('get');
    return () => { active = false; };
  }

  return {render, title, banner, masteryLevel};
})();
