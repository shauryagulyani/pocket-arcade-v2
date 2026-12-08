/* Pocket Arcade virtual cosmetics. No real money, trades or random purchases. */
const arcadeWallet = (()=>{
 const catalogue=[
 ['ocean','Tidal Current','Theme',120,'🌊','#1763c5','shop-ocean'],['forest','Emerald Grove','Theme',120,'🌲','#14825b','shop-forest'],['sunset','Sunset Circuit','Theme',120,'🌇','#c14868','shop-sunset'],['mono','Midnight','Theme',100,'🌑','#47536a','shop-mono'],
 ['gold','Gold Rush','Accent',180,'✦','#a66b12','#e5b94e'],['ice','Frostbite','Accent',150,'❄','#377fb2','#65cfff'],['violet','Nebula','Accent',150,'✧','#6744c7','#a784ff'],['lime','Toxic Lime','Accent',150,'⚡','#438225','#a6df48'],
 ['captain','Treasure Captain','Title',250,'☠','#783bb1','Treasure Captain'],['champion','Arcade Champion','Title',200,'🏆','#bc771e','Arcade Champion'],['rider','Trail Legend','Title',150,'🚴','#267d55','Trail Legend'],['space','Cosmic Explorer','Title',150,'🚀','#394ac6','Cosmic Explorer'],
 ['chestgold','Royal Gold','Chest style',300,'♛','#a97525','gold'],['chestice','Frozen Relic','Chest style',250,'❄','#2672ae','ice'],['chestviolet','Phantom Vault','Chest style',250,'✦','#7743be','violet'],['chestgreen','Emerald Relic','Chest style',250,'◆','#17855d','green']
 ].map(([id,name,type,price,icon,color,value])=>({id,name,type,price,icon,color,value}));
 const objectives=[['moto','Clear a Moto Rush level / 500 endless points',40],['hoops','Win a Hoops match',40],['minigolf','Finish a hole',15],['brickbreaker','Clear a level',30],['dino','Every 250 distance points',15],['raredive','Finish a dive',25],['geoguess','Finish a quiz',25],['higherlower','Every 5 correct answers',20],['driftmasters','Finish a scored drift session',30],['mtbrider','Finish a trail',40],['cubejump','Finish a course',40],['chess','Beat the computer',50],['snake','Every 5 food',15],['tetris','Every 10 lines',30],['flappy','Every 5 pipes',15],['pong','Win a match',40],['g2048','Reach a new tile milestone (256+)',25],['memory','Match all pairs',30],['maze','Finish a maze',25],['parkingmaster','Park successfully',20]];
 const amounts=Object.fromEntries(objectives.map(([id,_,v])=>[id,v]));
 function state(){let w=store.d.wallet;if(!w||typeof w!=='object')w=store.d.wallet={coins:0,owned:[],equipped:{},completed:{},token:false};w.coins=Math.max(0,Math.floor(Number(w.coins)||0));w.owned=Array.isArray(w.owned)?w.owned:[];w.equipped=w.equipped||{};w.completed=w.completed||{};return w;}
 function sync(){const w=state();w.token=!!(arcadeOnline.status()?.pirate_token&&!arcadeOnline.status()?.banned);return w;}
 function unlocked(){const w=sync();return !!w.token||Object.keys(w.completed).length>=5;}
 function update(){const w=sync();const b=document.getElementById('wallet-balance');if(b)b.textContent='◉ '+w.coins.toLocaleString();const t=document.getElementById('wallet-title');if(t){t.textContent=catalogue.find(i=>i.id===w.equipped.Title)?.value||'';t.hidden=!t.textContent;}document.body.dataset.chestStyle=catalogue.find(i=>i.id===w.equipped['Chest style'])?.value||'';}
 function earn(id,amount){const w=state();if(!Number.isFinite(amount)||amount<=0)return;w.coins+=Math.floor(amount);store.save();update();}
 function complete(id,amount=amounts[id]){if(!amounts[id])return;state().completed[id]=true;earn(id,amount);}
 function chest(){
  const w=state(), day=new Date().toISOString().slice(0,10);
  if(w.pirateCoinDay!==day){w.pirateCoinDay=day;w.pirateCoinsToday=0;}
  const earned=Math.max(0,Math.floor(Number(w.pirateCoinsToday)||0));
  if(earned>=30||Math.random()>=0.2)return 0;
  const amount=Math.min(2,30-earned);w.pirateCoinsToday=earned+amount;
  earn('pirate-practice',amount);return amount;
 }
 function chestRemaining(){const w=state();return w.pirateCoinDay===new Date().toISOString().slice(0,10)?Math.max(0,30-Math.max(0,Math.floor(Number(w.pirateCoinsToday)||0))):30;}
 function token(){state().token=true;store.save();update();}
 function needsAccess(i){return i.type==='Chest style'||i.id==='captain';}
 function canBuy(i){const w=sync();return !!i&&!w.owned.includes(i.id)&&(w.token||w.coins>=i.price)&&(!needsAccess(i)||unlocked());}
 function equip(id, syncProfile = true){const w=state(),i=catalogue.find(x=>x.id===id);if(!i||!w.owned.includes(id))return false;w.equipped[i.type]=id;if(i.type==='Theme'){store.d.settings.theme=i.value;store.d.settings.accent='';delete w.equipped.Accent;applyTheme();}if(i.type==='Accent'){store.d.settings.accent=i.value;applyTheme();}store.save();update();if(syncProfile && i.type==='Title')arcadeOnline.syncTitle().catch(()=>{});return true;}
 function unequip(type, syncProfile = true){const w=state();delete w.equipped[type];if(type==='Theme'){store.d.settings.theme='purple';store.d.settings.accent='';delete w.equipped.Accent;applyTheme();}if(type==='Accent'){store.d.settings.accent='';applyTheme();}store.save();update();if(syncProfile && type==='Title')arcadeOnline.syncTitle().catch(()=>{});}
 function localPurchase(id) {
  const wallet = state();
  const item = catalogue.find(entry => entry.id === id);
  if (!item || wallet.owned.includes(id) || wallet.coins < item.price ||
      (needsAccess(item) && Object.keys(wallet.completed).length < 5)) return false;
  wallet.coins -= item.price;
  wallet.owned.push(id);
  store.save();
  update();
  return true;
 }

 function render(el, initialTab = 'All') {
  const rarities = ['Common','Rare','Epic','Legendary'];
  const types = ['Theme','Accent','Title','Chest style'];
  const defaultFeatured = ['forest','violet','captain','chestgold'];
  const esc = arcadeOnline.escape;
  const listing = item => arcadeShopSettings.item(item.id);
  const visible = item => listing(item)?.listed !== false;
  const name = item => listing(item)?.name || item.name;
  const price = item => listing(item) ? listing(item).price : needsAccess(item) ? null : item.price;
  const root = document.createElement('section');
  root.className = 'arcade-shop';
  el.append(root);
  let active = true, section = initialTab === 'Locker' ? 'Locker' : 'Shop';
  let category = 'All', rarity = 'All', notice = '', busy = false;

  const grade = item => ['captain','chestgold'].includes(item.id) ? 'Legendary'
    : needsAccess(item) ? 'Epic' : item.price >= 150 ? 'Rare' : 'Common';
  const art = item => `<div class="arcade-item-art" style="--item:${item.color}" data-rarity="${grade(item)}">
    <span aria-hidden="true">${item.icon}</span><small>${grade(item)}</small></div>`;

  function card(item, wallet) {
    const owned = wallet.owned.includes(item.id);
    const equipped = wallet.equipped[item.type] === item.id;
    const access = unlocked();
    const accountWallet = arcadeAccountWallet.status();
    const shared = accountWallet?.owned?.includes(item.id);
    const accountPrice = price(item);
    const forSale = visible(item);
    const accountPurchase = !owned && !wallet.token && forSale && accountPrice !== null && accountWallet?.opened;
    const action = equipped ? 'unequip' : owned ? 'equip' : 'buy';
    const label = equipped ? 'Unequip' : owned ? 'Equip' : wallet.token ? 'Claim free'
      : needsAccess(item) && !access ? 'Pirate exclusive' : wallet.coins < item.price ? 'Not enough coins' : 'Buy';
    return `<article class="arcade-item">
      <button class="arcade-item-preview" data-preview="${item.id}" aria-label="Preview ${esc(name(item))}">${art(item)}</button>
      <div class="arcade-item-info"><small>${item.type}${needsAccess(item) ? ' · Pirate exclusive' : ''}</small>
        <h3>${esc(name(item))}</h3>
        ${listing(item)?.description ? `<span>${esc(listing(item).description)}</span>` : ''}
        <span>${equipped ? 'Equipped' : owned ? 'Owned' : wallet.token ? 'Free with Pirate Token' : `${item.price} device coins`}</span>
        <button class="btn" data-item="${item.id}" data-action="${action}" ${busy || !owned && (!forSale || !canBuy(item)) ? 'disabled' : ''}>${label}</button>
        ${shared ? '<small>Account cosmetic</small>' : ''}
        ${accountPurchase ? `<button class="btn" data-item="${item.id}" data-action="account-buy" data-price="${accountPrice}"
          ${busy || accountWallet.balance < accountPrice || !navigator.onLine ? 'disabled' : ''}>Buy with ${accountPrice} account coins</button>` : ''}
      </div>
    </article>`;
  }

  function draw() {
    if (!active) return;
    const wallet = sync();
    const accountWallet = arcadeAccountWallet.status();
    const progress = Math.min(5,Object.keys(wallet.completed).length);
    const matches = catalogue.filter(item => (category === 'All' || item.type === category)
      && (rarity === 'All' || grade(item) === rarity)
      && (section === 'Locker' ? wallet.owned.includes(item.id) : visible(item)));
    const featured = catalogue.filter(item => visible(item) && (listing(item)?.featured ?? defaultFeatured.includes(item.id)));
    const makeCards = items => `<div class="arcade-shop-grid">${items.map(item => card(item,wallet)).join('')}</div>`;
    root.innerHTML = `<div class="arcade-shop-hero">
      <div><h2>${section === 'Locker' ? 'Your locker' : 'Item shop'}</h2><p>${wallet.token
        ? 'Pirate Token active. Claim every item free.'
        : progress === 5 ? 'Pirate exclusives are unlocked.' : `Pirate exclusives unlock at 5 game objectives or with a Pirate Token. ${progress}/5 complete.`}</p></div>
      <div><b>◉ ${wallet.coins.toLocaleString()} device coins</b>
        ${accountWallet?.opened ? `<p>${accountWallet.balance.toLocaleString()} account coins</p>`
          : accountWallet && `<button class="btn" data-account-wallet ${busy ? 'disabled' : ''}>Open account wallet</button>` || ''}
      </div>
    </div>
    <nav class="arcade-shop-tabs" aria-label="Shop sections">${['Shop','Locker','Earn coins'].map(tab =>
      `<button class="btn" data-shop-section="${tab}" aria-pressed="${tab===section}">${tab}</button>`).join('')}</nav>
    <p class="v5-status" role="status">${arcadeOnline.escape(notice)}</p>
    ${section === 'Earn coins' ? `<section class="v5-panel"><h3>Game objectives</h3>
      <p>Earn virtual coins through gameplay and daily bonuses.</p><button class="btn" data-shop-bonus>Daily bonus</button>
      <ul class="arcade-shop-objectives">${objectives.map(([id,label,coins]) =>
        `<li><span>${wallet.completed[id] ? '✓ ' : ''}${label}</span><strong>+${coins} coins</strong></li>`).join('')}</ul></section>`
      : `${section === 'Shop' && category === 'All' && rarity === 'All' && featured.length
        ? `<section><h3>Featured items</h3>${makeCards(featured)}</section>` : ''}
      <div class="arcade-shop-filters">
        <label>Category <select name="cosmetic-category">${['All',...types].map(type =>
          `<option ${type===category ? 'selected' : ''}>${type}</option>`).join('')}</select></label>
        <label>Rarity <select name="cosmetic-rarity">${['All',...rarities].map(value =>
          `<option ${value===rarity ? 'selected' : ''}>${value}</option>`).join('')}</select></label>
      </div>
      <section><h3>${section==='Shop' ? 'All cosmetics' : 'Owned cosmetics'}</h3>
        ${matches.length ? makeCards(matches) : `<p>${section==='Locker' && !wallet.owned.length
          ? 'Your locker is empty. Visit the shop to get a cosmetic.' : 'No cosmetics match these filters.'}</p>`}</section>`}
    <dialog class="arcade-preview-dialog" aria-labelledby="cosmetic-preview-title"></dialog>`;
  }

  function preview(item, source) {
    const dialog = root.querySelector('dialog');
    const theme = item.type === 'Theme' ? THEMES[item.value] : null;
    const sample = theme
      ? `<div class="arcade-theme-sample" style="--sample-bg:${theme['--bg']};--sample-panel:${theme['--panel']};--sample-text:${theme['--text']};--sample-accent:${theme['--accent']}"><strong>Pocket Arcade</strong><span>Theme preview</span></div>`
      : item.type === 'Accent' ? `<div class="arcade-accent-sample" style="--sample-accent:${item.value}">Accent colour ${item.value}</div>`
      : item.type === 'Title' ? `<p class="arcade-title-sample">${arcadeOnline.escape(arcadeOnline.status()?.username || 'Your username')} <strong>${item.value}</strong></p>` : '';
    dialog.innerHTML = `<form method="dialog"><h3 id="cosmetic-preview-title">${esc(name(item))}</h3>
      ${art(item)}${sample}<p>${item.type}${needsAccess(item) ? ' · Pirate exclusive' : ''}</p>
      <button class="btn">Close preview</button></form>`;
    dialog.addEventListener('close', () => source.focus({preventScroll:true}), {once:true});
    dialog.showModal();
  }

  async function purchase(item) {
    busy = true;
    draw();
    try {
      const account = navigator.onLine && arcadeOnline.hasSession() ? await arcadeOnline.refreshStatus() : arcadeOnline.status();
      if (!active) return;
      if (!visible(item)) throw Error('This item is unavailable in the shop.');
      if (account?.banned) throw Error('This account is suspended.');
      if (account?.pirate_token) {
        const gift = await arcadeOnline.rankRpc('arcade_v7_claim_cosmetic',{item_id:item.id});
        arcadeOnline.applyGifts([gift]);
        await arcadeAccountWallet.refresh().catch(() => {});
      } else if (!localPurchase(item.id)) {
        throw Error('Purchase unavailable. Check your coins and item access.');
      }
      notice = name(item) + ' added to your locker.';
      sfx.match();
    } catch (error) {
      notice = error.message;
    } finally {
      busy = false;
      draw();
    }
  }

  async function accountAction(action, fields, button) {
    busy = true;
    try {
      await arcadeAccountWallet.call(action, fields);
      notice = {
        open:'Account wallet opened. Future daily bonuses and coin gifts go here.',
        buy:'Added to your account locker.',
        equip:'Equipped on your account.',
        clear:'Unequipped on your account.'
      }[action];
    } catch (error) { notice = error.message; }
    finally {
      busy = false;
      draw();
      if (button.dataset.item) root.querySelector(`[data-item="${button.dataset.item}"]`)?.focus();
    }
  }

  function click(event) {
    const control = event.target.closest('button');
    if (!control || busy) return;
    if (control.dataset.shopSection) {
      section = control.dataset.shopSection;
      category = rarity = 'All';
      notice = '';
      draw();
      root.querySelector('[aria-pressed=true]')?.focus();
    } else if (control.hasAttribute('data-shop-bonus')) {
      show('achievements');
    } else if (control.hasAttribute('data-account-wallet')) {
      return accountAction('open', {}, control);
    } else if (control.dataset.preview) {
      preview(catalogue.find(item => item.id === control.dataset.preview),control);
    } else if (control.dataset.item) {
      const item = catalogue.find(entry => entry.id === control.dataset.item);
      if (control.dataset.action === 'buy') return purchase(item);
      if (control.dataset.action === 'account-buy') {
        return accountAction('buy', {item_id:item.id, expected_price:Number(control.dataset.price)}, control);
      }
      const accountWallet = arcadeAccountWallet.status();
      if (navigator.onLine && accountWallet?.opened && accountWallet.owned.includes(item.id)) {
        return control.dataset.action === 'equip'
          ? accountAction('equip', {item_id:item.id}, control)
          : accountWallet.equipped[item.type] === item.id
            ? accountAction('clear', {category:item.type}, control)
            : (unequip(item.type), draw());
      }
      if (control.dataset.action === 'equip') equip(item.id);
      else unequip(item.type);
      notice = name(item) + (control.dataset.action === 'equip' ? ' equipped.' : ' unequipped.');
      draw();
      root.querySelector(`[data-item="${item.id}"]`)?.focus({preventScroll:true});
    }
  }

  function change(event) {
    const control = event.target;
    if (control.name === 'cosmetic-category') category = control.value;
    else if (control.name === 'cosmetic-rarity') rarity = control.value;
    else return;
    draw();
    root.querySelector(`[name="${control.name}"]`)?.focus();
  }

  const onStatus = () => { if (!busy && !root.querySelector('dialog')?.open) draw(); };
  root.addEventListener('click',click);
  root.addEventListener('change',change);
  window.addEventListener('arcade-account-status',onStatus);
  window.addEventListener('arcade-wallet-status',onStatus);
  window.addEventListener('arcade-shop-settings',onStatus);
  arcadeShopSettings.refresh().catch(() => {});
  draw();
  if (arcadeOnline.hasSession() && navigator.onLine) arcadeOnline.refreshStatus()
    .then(() => arcadeAccountWallet.refresh().catch(() => {})).catch(error => {
    notice = error.message;
    onStatus();
  });
  return () => {
    active = false;
    window.removeEventListener('arcade-account-status',onStatus);
    window.removeEventListener('arcade-wallet-status',onStatus);
    window.removeEventListener('arcade-shop-settings',onStatus);
  };
 }
 return {state,unlocked,update,earn,complete,chest,chestRemaining,token,equip,unequip,render,catalogue,canBuy};
})();
addStyle('item-shop',`
.wallet-head{display:flex;flex-direction:column;align-items:flex-end;gap:2px}.wallet-head button{width:auto;min-width:54px;padding:0 8px;font-weight:800;color:#ffdb67;font-size:13px;background:#253455}.wallet-head small{font-size:9px;max-width:90px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.wallet-link{display:block;width:100%;padding:13px;margin-bottom:12px;background:linear-gradient(110deg,#2764ce,#6638b8);color:#fff;border:0;border-radius:9px;font-weight:900;font-size:16px;cursor:pointer}
body[data-chest-style=ice] .pp-chest{filter:hue-rotate(170deg) saturate(1.3) drop-shadow(0 10px 12px #5bdfff55)}body[data-chest-style=violet] .pp-chest{filter:hue-rotate(230deg) saturate(1.4) drop-shadow(0 10px 12px #a45cff55)}body[data-chest-style=green] .pp-chest{filter:hue-rotate(80deg) saturate(1.4) drop-shadow(0 10px 12px #61ff9855)}body[data-chest-style=gold] .pp-chest{filter:saturate(1.8) brightness(1.3) drop-shadow(0 10px 15px #ffcb5266)}
`);
