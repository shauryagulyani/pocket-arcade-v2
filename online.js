/* Online profiles and administrator-issued gifts. No chat or personal profile data. */
const arcadeOnline = (() => {
  const config = window.ARCADE_ONLINE_CONFIG || {};
  const base = String(config.url || '').replace(/\/$/, '');
  const key = String(config.key || '');
  const ready = /^https:\/\/[a-z0-9-]+\.supabase\.co$/i.test(base) && !!key;
  const storageKey = 'pocket-arcade:online:v1:'+base;
  function readSession() {
    try { return JSON.parse(localStorage.getItem(storageKey) || 'null'); }
    catch { return null; }
  }
  function reopenSettings() {
    sessionStorage.setItem('pocket-arcade:reopen-account', '1');
    location.reload();
  }
  const localAccount = authSession => authSession?.user?.id || null;
  const initialAccount = localAccount(readSession());
  let session = readSession(), pending = null;
  let activeAccount = initialAccount, expiredSession = false;
  const expiredCodes = new Set(['refresh_token_not_found','refresh_token_already_used','session_not_found','session_expired']);
  function saveSession(value) {
    expiredSession = false;
    session = value && {...value, expires_at:value.expires_at || Math.floor(Date.now()/1000) + value.expires_in};
    if (session) localStorage.setItem(storageKey, JSON.stringify(session));
    else localStorage.removeItem(storageKey);
  }
  function withSessionLock(task) {
    return navigator.locks ? navigator.locks.request(storageKey, task) : task();
  }
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    const next = readSession();
    if (localAccount(next) !== activeAccount) location.reload();
    else { session = next; expiredSession = false; }
  });
  function requestError(path,status,body){
    const code=body.error_code||body.code;
    if(code==='PGRST202' && /^\/rest\/v1\/rpc\/arcade_v8[1234]?_/.test(path))
      return 'This feature needs the corresponding V8 Supabase migration.';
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
  async function request(path,body,token,signal,method='POST'){
    if(!ready)throw Error('Online mode has not been configured.');
    if(!navigator.onLine)throw Error('You’re offline. Reconnect to use online features.');
    let r;
    try {
      r=await fetch(base+path,{method,headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:method === 'GET' ? undefined : JSON.stringify(body),signal});
    } catch (error) {
      if (error.name==='AbortError') throw error;
      throw Error('Could not reach Pocket Arcade online. Check your connection and try again.');
    }
    let d;try{d=await r.json();}catch(_){d={};}
    if (!r.ok) {
      const error = Error(requestError(path,r.status,d||{}));
      error.code = d?.error_code || d?.code;
      error.status = r.status;
      throw error;
    }
    return d;
  }
  async function connect(create=false){
    if(pending)return pending;
    pending=withSessionLock(async()=>{
      session = readSession();
      if (localAccount(session) !== activeAccount) throw Error('Your session changed. Reload Pocket Arcade.');

      if(session?.access_token&&Number(session.expires_at)>Date.now()/1000+60)return session;
      if(session?.refresh_token){
        try {
          const next = await request('/auth/v1/token?grant_type=refresh_token',{refresh_token:session.refresh_token});
          if (!next?.access_token || !next?.refresh_token || localAccount(next) !== activeAccount) {
            throw Error('The account session could not be verified.');
          }
          saveSession(next);
          return session;
        } catch (error) {
          if (!expiredCodes.has(error.code)) throw error;
          expiredSession = true;
          throw Error('This session has expired. Sign in again from Account settings.');
        }
      }
      if(!create)throw Error('Create your online profile first.');
      const d=await request('/auth/v1/signup',{data:{}});
      if(!d.access_token)throw Error('Anonymous sign-in is unavailable. Check your server settings.');
      activeAccount = localAccount(d);
      const owner = localStorage.getItem(legacyOwnerKey);
      if (activeAccount && (!owner || owner === 'guest')) {
        localStorage.setItem(legacyOwnerKey, activeAccount);
      }
      saveSession(d);
      return session;
    });try{return await pending;}finally{pending=null;}
  }
  async function rpc(name,args={},signal){const s=await connect();return request('/rest/v1/rpc/'+name,args,s.access_token,signal);}
  async function verifyMtb(args,signal) {
    const session=await connect();
    return request('/functions/v1/verify-mtb',args,session.access_token,signal);
  }
  const publicRpc = (name,args) => request('/rest/v1/rpc/'+name,args);
  const icons = {gamepad:'🎮', rocket:'🚀', ghost:'👻', cat:'🐱', star:'⭐', gem:'💎'};
  const hasSession = () => ready && !!(session?.access_token || session?.refresh_token);
  const auth = createArcadeAuth(request, connect, value => withSessionLock(() => {
    if (localAccount(readSession()) !== activeAccount) throw Error('This browser’s account changed. Reopen Account settings.');
    if (value && !activeAccount && !localStorage.getItem(legacyOwnerKey)) {
      localStorage.setItem(legacyOwnerKey, 'guest');
    }
    saveSession(value);
  }));
  const legacyOwnerKey = storageKey + ':legacy-owner';
  function progressKey(key) {
    if (!ready) return key;
    let owner = localStorage.getItem(legacyOwnerKey);
    if (!owner && initialAccount) {
      owner = initialAccount;
      localStorage.setItem(legacyOwnerKey, owner);
    }
    if (initialAccount && initialAccount !== owner) return key + ':' + base + ':' + initialAccount;
    return !initialAccount && owner && owner !== 'guest' ? key + ':guest' : key;
  }
  const titleName = id => arcadeWallet.catalogue.find(item => item.type === 'Title' && item.id === id)?.name || '';
  const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
    ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[char]);
  const isPlayerCode = value => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(value);
  let accountStatus = null, statusPending = null;

  function publishStatus(next) {
    const changed = !accountStatus || ['pirate_token','banned','token_blacklisted','code','username','icon','owner']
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

  async function giftPlayer(player, kind, amount, item) {
    const pendingKey=storageKey+':gift:'+activeAccount;
    const signature=JSON.stringify([player.trim().toLowerCase(),kind,amount,item]);
    let saved;
    try { saved=JSON.parse(sessionStorage.getItem(pendingKey)); }
    catch (_) { saved=null; }
    const id=saved?.signature===signature ? saved.id : crypto.randomUUID();
    sessionStorage.setItem(pendingKey,JSON.stringify({signature,id}));
    const clear=()=>{
      if (JSON.parse(sessionStorage.getItem(pendingKey))?.id===id) sessionStorage.removeItem(pendingKey);
    };
    try {
      const result=await rpc('arcade_v82_gift',{player,gift_request:id,gift_kind:kind,gift_amount:amount,gift_item:item});
      if(!result?.id && typeof result?.pirate_token!=='boolean') throw Error('Gift response could not be verified. Retry the same gift.');
      clear();
      return result;
    } catch(error) {
      if(error.status>=400 && error.status<500) clear();
      throw error;
    }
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
    let active = true, account = null, gifts = [], busy = false, identity = null, codeRequest = null;
    const items = arcadeWallet.catalogue.map(item => `<option value="${item.id}">${escape(item.name)}</option>`).join('');
    const playerInput = '<label>Username or player code<input name="player" required maxlength="36" autocomplete="off" spellcheck="false"></label>';
    el.innerHTML = `<section class="v5-online">
      <div class="v5-sectionhero"><h2>Online profile</h2><p>Your Pocket Arcade username, icon and gifts.</p></div>
      <div data-online-profile></div><div data-online-auth></div><p class="v5-status" role="status"></p>
      <p class="v5-panel" data-legacy-receipt hidden></p><div data-online-gifts></div><div data-online-admin></div><div data-online-moderator></div>
    </section>`;
    const status = el.querySelector('[role=status]');
    const profilePanel = el.querySelector('[data-online-profile]');
    const authPanel = el.querySelector('[data-online-auth]');
    const giftPanel = el.querySelector('[data-online-gifts]');
    const adminPanel = el.querySelector('[data-online-admin]');
    const tell = value => { if (active) status.textContent = value; };

    function drawProfile() {
      if (!active) return;
      profilePanel.innerHTML = `<div class="v5-panel">${!ready
        ? '<p>Online play needs the Supabase setup. Your games and local saves are available.</p>'
        : expiredSession ? '<p>Reconnect this account with its email code to access your online profile.</p>'
        : !account ? `<p>Choose a gaming username for your online profile.</p>
          <button class="btn big" data-online="connect">${hasSession()?'Reconnect':'Use a browser profile'}</button>`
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

    function drawAuth() {
      if (!active || !ready) return;
      const emailField = '<label>Email address<input type="email" name="email" required maxlength="254" autocomplete="email"></label>';
      if (codeRequest) {
        authPanel.innerHTML = `<section class="v5-panel"><h3>Enter your email code</h3>
          <p>Check your inbox for the code sent to ${escape(codeRequest.email)}.</p>
          <form data-online-form="verify-code">
            <label>Email code<input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6,10}" maxlength="10" required></label>
            <div class="v5-actions"><button class="btn big">Confirm code</button>
              <button type="button" class="btn" data-online="resend-code">Resend code</button>
              <button type="button" class="btn" data-online="cancel-code">Use another email</button></div>
          </form></section>`;
      } else if (!hasSession() || expiredSession) {
        authPanel.innerHTML = `<section class="v5-panel"><h3>${expiredSession ? 'Recover your session' : 'Email sign-in'}</h3>
          <p>${expiredSession ? 'Enter the email linked to your account. Saved progress from this browser remains on the device.'
            : 'Use the email linked to your account to sign in or recover access on another device.'}</p>
          <form data-online-form="request-code">${emailField}
            <div class="v5-actions"><button class="btn big" value="signin">Send sign-in code</button>
              ${expiredSession ? '' : '<button class="btn" value="create">Create an account</button>'}</div>
          </form>${expiredSession ? '<p>For a browser-only profile, linking an email requires an active session. You can continue playing locally.</p><button class="btn" data-online="forget-session">Clear expired sign-in</button>' : ''}</section>`;
      } else if (identity?.is_anonymous && !identity.email) {
        authPanel.innerHTML = `<section class="v5-panel"><h3>Keep this profile across devices</h3>
          <p>Verify an email on this browser to keep your current username and online account.</p>
          <form data-online-form="request-code">${emailField}<button class="btn big" value="link">Link email</button></form>
          </section>`;
      } else if (identity && !identity.is_anonymous) {
        authPanel.innerHTML = `<section class="v5-panel"><h3>Current session</h3>
          <p>Signed in as ${escape(identity.email)}.</p>
          <div class="v5-actions"><button class="btn" data-online="sign-out">Sign out on this device</button>
            <button class="btn" data-online="sign-out-others">Sign out other devices</button>
            <button class="btn" data-online="sign-out-all">Sign out all devices</button></div>
          <p>Other devices may stay connected briefly while existing access expires.</p></section>`;
      }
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

    async function drawModerator() {
      const panel=el.querySelector('[data-online-moderator]');
      if (!panel) return;
      panel.replaceChildren();
      if (!account?.username || account.banned || account.admin) return;
      const role=await rpc('arcade_v81_staff',{action:'mine'}).catch(()=>null);
      if (!active || !role?.moderator) return;
      panel.innerHTML=`<details class="v5-panel"><summary>Player moderation</summary>
        <form data-online-form="limited-moderation">${playerInput}
          <label>Action <select name="command"><option value="suspend">Temporary suspension</option><option value="lift">Lift moderator suspension</option></select></label>
          <label data-moderator-days>Days <input name="days" type="number" required min="1" max="30" value="1"></label>
          <label>Reason <input name="reason" required minlength="3" maxlength="200"></label>
          <button class="btn">Apply</button>
        </form></details>`;
    }

    async function refreshGifts() {
      gifts = await rpc('arcade_inbox');
      const count = applyGifts(gifts);
      drawGifts();
      return count;
    }

    async function refresh() {
      account = await refreshStatus();
      identity = session?.user || await auth.user();
      drawAuth();
      drawProfile();
      drawAdmin();
      void drawModerator();
      if (account.banned) { drawGifts(); tell(''); return; }
      if (account.username) arcadeLegacyWallet.receipt(el.querySelector('[data-legacy-receipt]'));
      const count = await refreshGifts();
      tell(count ? `${count} new gift${count===1?'':'s'} added.` : '');
    }

    async function run(task) {
      if (busy) return;
      busy = true;
      tell('Connecting…');
      try { await task(); }
      catch (error) {
        if (expiredSession) { drawProfile(); drawAuth(); }
        tell(error.message);
      } finally { busy = false; }
    }

    function click(event) {
      const action = event.target.closest('[data-online]')?.dataset.online;
      if (action === 'rooms') show('multiplayer');
      if (action === 'connect') run(async () => {
        const creating = !hasSession();
        await connect(true);
        if (creating && progressKey('arcade:v2') === 'arcade:v2:guest') reopenSettings();
        else await refresh();
      });
      if (action === 'refresh') run(refresh);
      if (action === 'cancel-code' && !busy) { codeRequest = null; drawAuth(); tell(''); }
      if (action === 'resend-code' && codeRequest) run(async () => {
        await auth.send(codeRequest.mode, codeRequest.email);
        tell('Check your email for the new code.');
      });
      const scope = {'sign-out':'local','sign-out-others':'others','sign-out-all':'global'}[action];
      if (scope && !busy && (scope === 'local' || confirm('Sign out your other Pocket Arcade sessions?'))) run(async () => {
        await auth.signOut(scope);
        if (scope === 'others') tell('Other sessions have been signed out.');
        else reopenSettings();
      });
      if (action === 'forget-session' && expiredSession && !busy &&
          confirm('Clear this expired sign-in? Your device progress stays saved.')) run(async () => {
        await withSessionLock(() => {
          if (localAccount(readSession()) !== activeAccount) throw Error('This browser’s account changed. Reopen Account settings.');
          saveSession(null);
        });
        reopenSettings();
      });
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
      if (control.name === 'command') {
        const suspension=control.form.querySelector('[data-moderator-days]');
        if(suspension){
          suspension.hidden=control.value!=='suspend';
          control.form.elements.days.required=!suspension.hidden;
        } else control.form.querySelector('[data-ban-fields]').hidden = control.value !== 'ban';
      }
    }

    function submit(event) {
      const action = event.target.dataset.onlineForm;
      if (!action) return;
      event.preventDefault();
      const fields = new FormData(event.target);
      if (action === 'request-code') {
        run(async () => {
          const mode = event.submitter?.value || 'signin';
          const email = fields.get('email').trim();
          await auth.send(mode, email);
          codeRequest = {mode, email};
          drawAuth();
          authPanel.querySelector('[name=code]')?.focus();
          tell('Check your email for the code.');
        });
      } else if (action === 'verify-code') {
        run(async () => {
          const {mode, email} = codeRequest;
          await auth.verify(mode, email, fields.get('code').trim());
          codeRequest = null;
          if (mode === 'link') {
            await refresh();
            tell('Email linked. You can now sign in on another device.');
          } else reopenSettings();
        });
      } else if (action === 'profile') {
        run(async () => {
          account = publishStatus(await rpc('arcade_profile_save', {player_name:fields.get('username'), icon:fields.get('icon')}));
          drawProfile();
          tell('Profile saved.');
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
      } else if (action === 'limited-moderation') {
        const player=fields.get('player').trim(),command=fields.get('command');
        if(busy || !confirm(`Apply this moderation action to ${player}?`))return;
        run(async()=>{
          await rpc('arcade_v81_staff',{action:command,
            ...(isPlayerCode(player)?{player_code:player}:{player_name:player}),
            reason:fields.get('reason'),days:command==='suspend'?Number(fields.get('days')):null});
          tell('Player updated.');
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
    drawAuth();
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
      return Promise.all([rpc('arcade_inbox').then(applyGifts), arcadeAccountWallet.refresh()]);
    }).catch(() => {});
  }

  return {render, ready, hasSession, progressKey, profile:refreshStatus, refreshStatus, rollToken,
    status:() => accountStatus, restore, syncTitle, icons, titleName, escape, applyGifts, publicRpc, rankRpc:rpc,
    moderatePlayer,giftPlayer,verifyMtb};
})();
