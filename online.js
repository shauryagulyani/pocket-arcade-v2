/* Online profiles and administrator-issued gifts. No chat or personal profile data. */
const arcadeOnline = (() => {
  const config = window.ARCADE_ONLINE_CONFIG || {};
  const base = String(config.url || '').replace(/\/$/, '');
  const key = String(config.key || '');
  const ready = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) && !!key;
  const storageKey = 'pocket-arcade:online:v1:'+base;
  let session=null;
  try { session=JSON.parse(localStorage.getItem(storageKey)||'null'); } catch(_){}
  let pending=null;
  function saveSession(s){session=s; if(s)localStorage.setItem(storageKey,JSON.stringify(s));else localStorage.removeItem(storageKey);}
  function requestError(path,status,body){
    const code=body.error_code||body.code;
    if(code==='PGRST202' && path.startsWith('/rest/v1/rpc/arcade_v7_'))
      return 'This feature needs the Stage 9 Supabase migration.';
    if(path==='/auth/v1/signup'){
      if(code==='anonymous_provider_disabled'||code==='signup_disabled')
        return 'Online profile creation is disabled in this project. Ask the arcade owner to check Supabase Auth settings.';
      if(code==='captcha_failed')
        return 'This project requires a security check that Pocket Arcade cannot display yet. Ask the arcade owner to check the Supabase Auth logs.';
      if(status===429)
        return 'Too many profile requests. Wait before trying again.';
    }
    if((path==='/rest/v1/rpc/arcade_profile_v66'||path==='/rest/v1/rpc/arcade_inbox') &&
        (code==='PGRST202'||code==='42501'))
      return 'The account database setup is incomplete. Ask the arcade owner to check the profile and gift functions in Supabase.';
    return body.msg||body.message||body.error_description||'Server request failed ('+status+')';
  }
  async function request(path,body,token,signal){
    if(!ready)throw Error('Online mode has not been configured.');
    if(!navigator.onLine)throw Error('You’re offline. Reconnect to use online features.');
    let r;
    try {
      r=await fetch(base+path,{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal});
    } catch (error) {
      if (error.name==='AbortError') throw error;
      throw Error('Could not reach Pocket Arcade online. Check your connection and try again.');
    }
    let d;try{d=await r.json();}catch(_){d={};}
    if(!r.ok)throw Error(requestError(path,r.status,d||{}));return d;
  }
  async function connect(create=false){
    if(pending)return pending;
    pending=(async()=>{
      if(session?.access_token&&Number(session.expires_at)>Date.now()/1000+60)return session;
      if(session?.refresh_token){
        const d=await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token});
        saveSession({...d,expires_at:d.expires_at||Math.floor(Date.now()/1000)+d.expires_in});return session;
      }
      if(!create)throw Error('Create your online profile first.');
      const d=await request('/auth/v1/signup',{data:{}});
      if(!d.access_token)throw Error('Anonymous sign-in is unavailable. Check your server settings.');
      saveSession({...d,expires_at:d.expires_at||Math.floor(Date.now()/1000)+d.expires_in});return session;
    })();try{return await pending;}finally{pending=null;}
  }
  async function rpc(name,args={},signal){const s=await connect();return request('/rest/v1/rpc/'+name,args,s.access_token,signal);}
  const icons = {gamepad:'🎮', rocket:'🚀', ghost:'👻', cat:'🐱', star:'⭐', gem:'💎'};
  const hasSession = () => ready && !!(session?.access_token || session?.refresh_token);
  const titleName = id => arcadeWallet.catalogue.find(item => item.type === 'Title' && item.id === id)?.name || '';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const isPlayerCode = value => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
  let accountStatus = null, statusPending = null;

  function publishStatus(next) {
    const changed = !accountStatus || ['pirate_token','banned','token_blacklisted','code','username','icon']
      .some(field => accountStatus[field] !== next[field]);
    accountStatus = next;
    if (changed) window.dispatchEvent(new Event('arcade-account-status'));
    return accountStatus;
  }

  async function refreshStatus() {
    if (statusPending) return statusPending;
    statusPending = (async () => {
      const account = await rpc('arcade_profile_v66');
      if (typeof account?.pirate_token !== 'boolean' || typeof account.banned !== 'boolean') {
        throw Error('Invalid account status. Ask the arcade owner to check the Pirate Token setup.');
      }
      return publishStatus(account);
    })();
    try { return await statusPending; }
    finally { statusPending = null; }
  }

  async function rollToken() {
    if ((await refreshStatus()).banned) throw Error('This account is suspended.');
    const result = await rpc('arcade_token_roll');
    const { pirate_token, token_blacklisted } = result;
    publishStatus({ ...accountStatus, pirate_token, token_blacklisted });
    return result;
  }

  function moderatePlayer(player, command, reason = '', days = null) {
    return isPlayerCode(player)
      ? rpc('arcade_admin_player', {recipient:player, command, reason, days})
      : rpc('arcade_admin_by_name', {player_name:player, command, reason, days});
  }

  function giftPlayer(player, kind, amount, item) {
    if (isPlayerCode(player)) {
      if (kind === 'pirate_token') return moderatePlayer(player, 'give');
      return rpc('arcade_send_gift', {recipient:player, gift_kind:kind, gift_amount:amount, gift_item:item});
    }
    return rpc('arcade_gift_by_name', {player_name:player, gift_kind:kind, gift_amount:amount, gift_item:item});
  }

  function applyGifts(gifts) {
    const wallet = arcadeWallet.state();
    wallet.onlineGifts ||= {};
    let added = 0;
    for (const gift of gifts) {
      if (wallet.onlineGifts[gift.id]) continue;
      if (gift.kind === 'coins' && Number.isSafeInteger(gift.amount) && gift.amount > 0) wallet.coins += gift.amount;
      else if (gift.kind === 'item' && arcadeWallet.catalogue.some(item => item.id === gift.item)) {
        if (!wallet.owned.includes(gift.item)) wallet.owned.push(gift.item);
      } else continue;
      wallet.onlineGifts[gift.id] = true;
      added++;
    }
    if (added) {
      store.save();
      arcadeWallet.update();
    }
    return added;
  }

  let titleUpdate = Promise.resolve();
  function syncTitle() {
    if (!hasSession()) return titleUpdate;
    const wallet = arcadeWallet.state();
    const equipped = wallet.equipped.Title;
    const title = wallet.owned.includes(equipped) && titleName(equipped) ? equipped : null;
    titleUpdate = titleUpdate.catch(() => {}).then(() => rpc('arcade_profile_title', {title_id:title}));
    return titleUpdate;
  }

  function render(el) {
    let active = true, account = null, gifts = [], busy = false;
    const items = arcadeWallet.catalogue.map(item => `<option value="${item.id}">${escape(item.name)}</option>`).join('');
    const playerInput = '<label>Username or player code<input name="player" required maxlength="36" autocomplete="off" spellcheck="false"></label>';
    el.innerHTML = `<section class="v5-online">
      <div class="v5-sectionhero"><h2>Online profile</h2><p>Your Pocket Arcade username, icon and gifts.</p></div>
      <div data-online-profile></div><p class="v5-status" role="status"></p>
      <div data-online-gifts></div><div data-online-admin></div>
    </section>`;
    const status = el.querySelector('[role=status]');
    const profilePanel = el.querySelector('[data-online-profile]');
    const giftPanel = el.querySelector('[data-online-gifts]');
    const adminPanel = el.querySelector('[data-online-admin]');
    const tell = value => { if (active) status.textContent = value; };

    function drawProfile() {
      if (!active) return;
      profilePanel.innerHTML = `<div class="v5-panel">${!ready
        ? '<p>Online play needs the Supabase setup. Your games and local saves are available.</p>'
        : !account ? `<p>Your profile is linked to this browser. Choose a gaming name to share with other players.</p>
          <button class="btn big" data-online="connect">${hasSession()?'Reconnect':'Create profile'}</button>`
        : account.banned ? `<h3>Account suspended</h3><p>${escape(account.ban_reason || 'Online play is unavailable for this account.')}</p>`
        : `<h3>${escape(account.username || 'Choose your username')}</h3>
          <form data-online-form="profile">
            <label>Gaming username<input name="username" value="${escape(account.username)}" required pattern="[A-Za-z0-9_]{3,20}" minlength="3" maxlength="20" autocomplete="off" spellcheck="false" aria-describedby="username-format"></label>
            <p id="username-format" class="v5-muted">Use 3–20 letters, numbers or underscores.</p>
            <label>Profile icon<select name="icon">${Object.entries(icons).map(([id, icon]) =>
              `<option value="${id}" ${id===account.icon?'selected':''}>${icon} ${id[0].toUpperCase()+id.slice(1)}</option>`).join('')}</select></label>
            <div class="v5-actions"><button class="btn big">Save profile</button><button class="btn" type="button" data-online="rooms">Browse multiplayer rooms</button></div>
          </form>
          ${account.code ? `<p>Private player code <code>${escape(account.code)}</code> <button class="btn" type="button" data-online="copy">Copy</button></p>` : ''}`}</div>`;
    }

    function drawGifts() {
      if (!active) return;
      giftPanel.innerHTML = account && !account.banned ? `<section class="v5-panel">
        <h3>Gift inbox</h3>
        ${account.pirate_token ? '<p>🏴‍☠️ Pirate Token active</p>' : ''}
        ${account.token_blacklisted ? '<p>Pirate Token rolls restricted</p>' : ''}
        ${gifts.length ? gifts.map(gift => `<div class="v5-gift"><span>🎁 ${gift.kind==='coins'
          ? escape(gift.amount)+' coins'
          : escape(arcadeWallet.catalogue.find(item => item.id===gift.item)?.name || gift.item)}</span><small>Added to your wallet or locker</small></div>`).join('')
          : '<p>No gifts yet.</p>'}
        <button class="btn" data-online="refresh">Refresh gifts</button>
      </section>` : '';
    }

    function drawAdmin() {
      if (!active) return;
      adminPanel.innerHTML = account?.admin && !account.banned ? `<section class="v5-panel">
        <h3>Send a gift</h3>
        <form data-online-form="gift">
          ${playerInput}
          <label>Gift<select name="kind"><option value="coins">Coins</option><option value="item">Cosmetic</option><option value="pirate_token">Pirate Token</option></select></label>
          <label data-gift-field="coins">Coins<input type="number" name="amount" min="1" max="10000" value="100"></label>
          <label data-gift-field="item" hidden>Cosmetic<select name="item">${items}</select></label>
          <div class="v5-actions"><button class="btn big">Send gift</button><button class="btn" value="lookup">Find player</button></div>
        </form>
      </section>
      <details class="v5-panel"><summary>Player moderation</summary>
        <form data-online-form="moderate">
          ${playerInput}
          <label>Action<select name="command"><option value="inspect">Look up player</option><option value="remove">Remove Pirate Token</option><option value="blacklist">Restrict Pirate Token rolls</option><option value="unblacklist">Restore Pirate Token rolls</option><option value="ban">Suspend account</option><option value="unban">Lift suspension</option></select></label>
          <div data-ban-fields hidden><label>Reason<input name="reason" maxlength="250"></label>
          <label>Days<input name="days" type="number" min="1" max="365" placeholder="Leave blank for permanent"></label></div>
          <button class="btn">Apply</button>
        </form><p data-moderation-result></p>
      </details>` : '';
    }

    async function refreshGifts() {
      gifts = await rpc('arcade_inbox');
      const count = applyGifts(gifts);
      drawGifts();
      return count;
    }

    async function refresh() {
      account = await refreshStatus();
      drawProfile();
      drawAdmin();
      if (account.banned) { drawGifts(); tell(''); return; }
      const count = await refreshGifts();
      tell(count ? `${count} new gift${count===1?'':'s'} added.` : '');
      if (account.username) syncTitle().catch(() => {});
    }

    async function run(task) {
      if (busy) return;
      busy = true;
      tell('Connecting…');
      try { await task(); }
      catch (error) { tell(error.message); }
      finally { busy = false; }
    }

    function click(event) {
      const action = event.target.closest('[data-online]')?.dataset.online;
      if (action === 'rooms') show('multiplayer');
      if (action === 'connect') run(async () => { await connect(true); await refresh(); });
      if (action === 'refresh') run(refresh);
      if (action === 'copy') run(async () => {
        await navigator.clipboard.writeText(account.code);
        tell('Player code copied.');
      });
    }

    function change(event) {
      const control = event.target;
      if (control.name === 'kind') {
        for (const field of control.form.querySelectorAll('[data-gift-field]')) field.hidden = field.dataset.giftField !== control.value;
      }
      if (control.name === 'command') control.form.querySelector('[data-ban-fields]').hidden = control.value !== 'ban';
    }

    function submit(event) {
      const action = event.target.dataset.onlineForm;
      if (!action) return;
      event.preventDefault();
      const fields = new FormData(event.target);
      if (action === 'profile') {
        run(async () => {
          account = publishStatus(await rpc('arcade_profile_save', {player_name:fields.get('username'), icon:fields.get('icon')}));
          drawProfile();
          tell('Profile saved.');
          syncTitle().catch(() => {});
        });
      } else if (action === 'gift') {
        const player = fields.get('player').trim(), kind = fields.get('kind');
        if (event.submitter?.value === 'lookup') {
          return run(async () => {
            const result = await moderatePlayer(player, 'inspect');
            const name = result.username || player;
            tell(result.banned ? `${name} is suspended.` : `Found ${name}.`);
          });
        }
        if (busy || !confirm(`Send this gift to ${player}?`)) return;
        run(async () => {
          await giftPlayer(player, kind, kind==='coins' ? Number(fields.get('amount')) : null,
            kind==='item' ? fields.get('item') : null);
          const recipient = isPlayerCode(player) ? account.code : account.username;
          if (player.toLowerCase() === recipient?.toLowerCase()) {
            account = await refreshStatus();
            await refreshGifts();
          }
          tell(`Gift sent to ${player}.`);
        });
      } else if (action === 'moderate') {
        const player = fields.get('player').trim(), command = fields.get('command');
        if (busy || (command !== 'inspect' && !confirm(`Apply this action to ${player}?`))) return;
        run(async () => {
          const result = await moderatePlayer(player, command, fields.get('reason'),
            command==='ban' && fields.get('days') ? Number(fields.get('days')) : null);
          if (!active) return;
          adminPanel.querySelector('[data-moderation-result]').textContent = [
            result.username || player, result.admin ? 'Admin' : 'Player',
            result.pirate_token ? 'Pirate Token active' : 'No Pirate Token',
            result.token_blacklisted ? 'Pirate Token rolls restricted' : '',
            result.banned ? 'Suspended' : ''
          ].filter(Boolean).join(' · ');
          tell(command === 'inspect' ? 'Player found.' : 'Player updated.');
        });
      }
    }

    el.addEventListener('click', click);
    el.addEventListener('submit', submit);
    el.addEventListener('change', change);
    drawProfile();
    if (hasSession()) run(refresh);
    return () => {
      active = false;
      el.removeEventListener('click', click);
      el.removeEventListener('submit', submit);
      el.removeEventListener('change', change);
    };
  }

  function restore() {
    if (hasSession()) refreshStatus().then(account => {
      if (account.banned) return;
      if (account.username) syncTitle().catch(() => {});
      return rpc('arcade_inbox').then(applyGifts);
    }).catch(() => {});
  }

  return {render, ready, hasSession, profile:refreshStatus, refreshStatus, rollToken,
    status:() => accountStatus, restore, syncTitle, icons, titleName, escape, applyGifts, rankRpc:rpc};
})();
