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
    if(path==='/auth/v1/signup'){
      if(code==='anonymous_provider_disabled'||code==='signup_disabled')
        return 'Online profile creation is disabled in this project. Ask the arcade owner to check Supabase Auth settings.';
      if(code==='captcha_failed')
        return 'This project requires a security check that Pocket Arcade cannot display yet. Ask the arcade owner to check the Supabase Auth logs.';
      if(status===429)
        return 'Too many profile requests. Wait before trying again.';
    }
    if((path==='/rest/v1/rpc/arcade_profile'||path==='/rest/v1/rpc/arcade_inbox') &&
        (code==='PGRST202'||code==='42501'))
      return 'The account database setup is incomplete. Ask the arcade owner to check the profile and gift functions in Supabase.';
    return body.msg||body.message||body.error_description||'Server request failed ('+status+')';
  }
  async function request(path,body,token,signal){
    if(!ready)throw Error('Online mode has not been configured.');
    const r=await fetch(base+path,{method:'POST',headers:{apikey:key,'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},body:JSON.stringify(body),signal});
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
  let status=null;
  let statusPending=null;
  function publishStatus(next){const changed=!status||['pirate_token','banned','token_blacklisted','code'].some(k=>status[k]!==next[k]);status=next;if(changed)window.dispatchEvent(new Event('arcade-account-status'));return status;}
  async function refreshStatus(){if(statusPending)return statusPending;statusPending=(async()=>{const p=await rpc('arcade_profile_v66');if(typeof p?.pirate_token!=='boolean'||typeof p?.banned!=='boolean')throw Error('Invalid account status. Ask the owner to install token-sync-fix.sql.');return publishStatus(p);})();try{return await statusPending;}finally{statusPending=null;}}
  async function rollToken(){await refreshStatus();if(status.banned)throw Error('This account is banned');const r=await rpc('arcade_token_roll');publishStatus({...status,...r});return r;}
  function applyGifts(gifts){
    const w=arcadeWallet.state();w.onlineGifts=w.onlineGifts||{};
    let n=0;for(const g of gifts){if(w.onlineGifts[g.id])continue;
      if(g.kind==='coins'&&Number.isSafeInteger(g.amount)&&g.amount>0)w.coins+=g.amount;
      else if(g.kind==='item'&&arcadeWallet.catalogue.some(i=>i.id===g.item)){if(!w.owned.includes(g.item))w.owned.push(g.item);}
      else continue;
      w.onlineGifts[g.id]=true;n++;
    }store.save();arcadeWallet.update();return n;
  }
  const escape=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function render(el){
    let active=true,profile=null,gifts=[],message='',working=false,targetCode='',targetStatus='';
    function draw(){if(!active)return;el.innerHTML=`<section class="v5-online"><div class="v5-sectionhero"><small>POCKET ARCADE NETWORK</small><h2>Online hub</h2><p>Private player codes · gifts from the arcade owner</p></div><div class="v5-panel"><h3>${!ready?'Online setup required':profile?'Your player profile':'Connect your profile'}</h3><p>${!ready?'The website still works offline. The owner needs to configure the database using ONLINE-SETUP.md.':profile?'Share your player code only with people you know.':'Create a private, browser-bound player profile. No real name, email or public chat is needed.'}</p>${ready&&!profile?`<button class="btn big" data-online="connect" ${working?'disabled':''}>${session?'Reconnect':'Create online profile'}</button>`:''}${profile?`<div class="v5-code"><code>${escape(profile.code)}</code><button class="btn" data-online="copy">Copy</button></div><p> Pirate Token: ${profile.pirate_token?'Active · free shop':'Not owned'} · ${profile.token_blacklisted?'Token rewards restricted':'Token rewards enabled'}</p><p class="v5-muted">Keep this browser data to retain your profile. Coins earned in games stay on this device.</p><button class="btn" data-online="refresh" ${working?'disabled':''}>Refresh gifts</button>`:''}<p role="status" class="v5-status">${escape(message)}</p></div>${profile?`<div class="v5-panel"><h3>Gift inbox</h3>${gifts.length?gifts.map(g=>`<div class="v5-gift"><span>🎁 ${g.kind==='coins'?escape(g.amount)+' coins':escape(arcadeWallet.catalogue.find(i=>i.id===g.item)?.name||g.item)}</span><small>Added to your local locker / wallet</small></div>`).join(''):'<p>No gifts yet.</p>'}</div>`:''}${profile?.admin?`<div class="v5-panel"><h3>Administrator · Send a gift</h3><label>Recipient player code<input id="gift-code" autocomplete="off" placeholder="Paste their code"></label><label>Gift type<select id="gift-kind"><option value="coins">Coins</option><option value="item">Cosmetic</option></select></label><label>Coins (1–10000)<input type="number" id="gift-amount" min="1" max="10000" value="100"></label><label>Cosmetic<select id="gift-item">${arcadeWallet.catalogue.map(i=>`<option value="${i.id}">${escape(i.name)}</option>`).join('')}</select></label><button class="btn big" data-online="give" ${working?'disabled':''}>Send gift</button><p class="v5-muted">Admin access is verified on the server, not by the browser.</p></div>`:''}${profile?.admin&&!profile.banned?`<div class="v5-panel"><h3>Administrator · Player management</h3><label>Player code<input id="moderation-code" value="${escape(targetCode)}" placeholder="Paste player code"></label><label>Reason (optional)<input id="moderation-reason" maxlength="250"></label><label>Ban duration<select id="moderation-days"><option value="">Permanent</option><option value="1">1 day</option><option value="7">7 days</option><option value="30">30 days</option></select></label><p>${escape(targetStatus)}</p><div class="pills">${[['inspect','Check player'],['give','Give Pirate Token'],['remove','Remove Pirate Token'],['blacklist','Blacklist token rewards'],['unblacklist','Remove blacklist'],['ban','Ban player'],['unban','Unban player']].map(([a,t])=>`<button class="btn" data-online="moderate:${a}" ${working?'disabled':''}>${t}</button>`).join('')}</div><p>Blacklisting prevents new token rewards, but does not remove an existing token.</p></div>`:''}</section>`;}
    async function refresh(){profile=await refreshStatus();if(profile.banned){message='Account banned: '+profile.ban_reason;return;}gifts=await rpc('arcade_inbox');const n=applyGifts(gifts);message=n?`${n} new gift${n===1?'':'s'} added!`:'Inbox is up to date.';}
    async function click(e){const b=e.target.closest('[data-online]');if(!b||working)return;const a=b.dataset.online;
      if(a==='copy'){try{await navigator.clipboard.writeText(profile.code);message='Player code copied.';}catch(_){message='Copy the player code shown above.';}draw();return;}
      if(a.startsWith('moderate:')){const command=a.split(':')[1];targetCode=el.querySelector('#moderation-code').value.trim();const reason=el.querySelector('#moderation-reason').value;const d=el.querySelector('#moderation-days').value;if(!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(targetCode)){message='Enter a valid player code.';draw();return;}if(command!=='inspect'&&!confirm('Apply '+command+' to this player?'))return;working=true;draw();try{const r=await rpc('arcade_admin_player',{recipient:targetCode,command,reason,days:d?Number(d):null});targetStatus=`Token: ${r.pirate_token?'Yes':'No'} · Blacklisted: ${r.token_blacklisted?'Yes':'No'} · Banned: ${r.banned?'Yes':'No'}`;message='Player status updated.';}catch(err){message=err.message;}finally{working=false;draw();}return;}
      let args;if(a==='give'){const kind=el.querySelector('#gift-kind').value;args={recipient:el.querySelector('#gift-code').value.trim(),gift_kind:kind,gift_amount:kind==='coins'?Number(el.querySelector('#gift-amount').value):null,gift_item:kind==='item'?el.querySelector('#gift-item').value:null};if(!/^[0-9a-f-]{36}$/i.test(args.recipient)||kind==='coins'&&(!Number.isInteger(args.gift_amount)||args.gift_amount<1||args.gift_amount>10000)){message='Enter a valid player code and amount.';draw();return;}if(!confirm('Send this gift to the selected player?'))return;}
      working=true;message='Connecting…';draw();try{if(a==='connect')await connect(true);if(a==='give'){await rpc('arcade_send_gift',args);message='Gift sent successfully.';}else await refresh();}catch(err){message=err.message;}finally{working=false;draw();}}
    el.addEventListener('click',click);draw();if(ready&&session){working=true;draw();refresh().catch(e=>{message=e.message;}).finally(()=>{working=false;draw();});}return()=>{active=false;el.removeEventListener('click',click);};
  }
  return {render,ready,rankRpc:rpc,refreshStatus,rollToken,hasSession:()=>!!session,status:()=>status};
})();
