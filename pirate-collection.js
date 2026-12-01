// Pocket Arcade: deterministic treasure collection showcase.
(() => {
  const ID = 'pirateCollection';
  addStyle(ID, `
    .pc-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin:12px 0}
    .pc-item{background:var(--panel);color:var(--text);border:1px solid var(--panel2);border-radius:12px;padding:16px 8px;cursor:pointer;font:inherit}
    .pc-item span{display:block;font-size:38px;margin-bottom:8px}.pc-item small{display:block;opacity:.75;margin-top:6px}
    .pc-reveal{position:fixed;inset:0;z-index:10000;display:grid;place-items:center;background:#080b19eF;padding:20px;overflow:hidden}
    .pc-stage{position:relative;isolation:isolate;text-align:center;color:#fff;width:min(420px,100%);padding:38px 12px;border:1px solid var(--reward);border-radius:22px;background:radial-gradient(ellipse at center,var(--glow),#101326 70%);box-shadow:0 0 50px var(--glow);animation:pc-enter .6s ease-out both}
    .pc-art{width:150px;height:150px;margin:20px auto;position:relative;display:grid;place-items:center;animation:pc-rise 1.1s cubic-bezier(.16,1,.3,1) both}
    .pc-art svg{width:110px;height:110px;filter:drop-shadow(0 0 16px var(--reward));z-index:1}
    .pc-ring{position:absolute;inset:0;border:2px solid var(--reward);border-radius:50%;animation:pc-ring 1.5s ease-out both}
    .pc-rays{position:absolute;inset:-35px;background:repeating-conic-gradient(from 0deg,transparent 0deg 23deg,var(--glow) 24deg 30deg,transparent 31deg 45deg);border-radius:50%;animation:pc-spin 12s linear infinite;z-index:-1}
    .pc-stage h2{color:var(--reward);margin:8px 0;font-size:25px}.pc-stage p{margin:8px 0 22px}.pc-stage .btn{background:var(--reward);color:#151020}
    @keyframes pc-enter{from{opacity:0;transform:scale(.94)}to{opacity:1;transform:scale(1)}}
    @keyframes pc-rise{from{opacity:0;transform:translateY(35px) scale(.65)}to{opacity:1;transform:translateY(0) scale(1)}}
    @keyframes pc-ring{from{opacity:.8;transform:scale(.55)}to{opacity:.15;transform:scale(1.35)}}
    @keyframes pc-spin{to{transform:rotate(360deg)}}
    @media(prefers-reduced-motion:reduce){.pc-stage,.pc-art,.pc-ring,.pc-rays{animation:none!important}}
  `);
  const items = [
    {id:'gold',name:'Gold Outfit',icon:'👑',color:'#ffd36a',glow:'#74501e',art:'<path d="M35 18 48 10h24l13 8 26 23-18 24-13-10v53H40V55L27 65 9 41z" fill="#e7ad39" stroke="#fff0a1" stroke-width="3"/><path d="m48 10 12 18 12-18M60 28v80M40 69h40" fill="none" stroke="#fff0a1" stroke-width="3"/>'},
    {id:'token',name:'Pirate Token',icon:'🏴‍☠️',color:'#c49aff',glow:'#492777',art:'<circle cx="60" cy="60" r="49" fill="#633ca9" stroke="#e0c5ff" stroke-width="5"/><circle cx="60" cy="60" r="39" fill="none" stroke="#b68aff" stroke-width="2"/><path d="m35 87 50-38M85 87 35 49" stroke="#e0c5ff" stroke-width="8" stroke-linecap="round"/><path d="M37 49a23 23 0 1 1 46 0v15L73 75H47L37 64z" fill="#e0c5ff"/><circle cx="50" cy="53" r="6" fill="#392260"/><circle cx="70" cy="53" r="6" fill="#392260"/><path d="m60 61-4 7h8z" fill="#392260"/>'}
  ];
  function collection(el) {
    const state=Object.assign({popups:true, collected:{}},store.d.saves[ID]);
    let modal=null, priorFocus=null;
    const save=()=>{store.d.saves[ID]=state;store.d.best[ID]=items.filter(i=>state.collected[i.id]).length;store.save();};
    function close(){if(modal){modal.remove();modal=null;if(priorFocus?.isConnected)priorFocus.focus();}}
    function reveal(item){
      close();priorFocus=document.activeElement;
      modal=document.createElement('div');modal.className='pc-reveal';modal.setAttribute('role','dialog');modal.setAttribute('aria-modal','true');modal.setAttribute('aria-label',item.name);
      modal.style.setProperty('--reward',item.color);modal.style.setProperty('--glow',item.glow);
      modal.innerHTML=`<div class="pc-stage"><small>TREASURE SHOWCASE</small><div class="pc-art"><div class="pc-rays"></div><div class="pc-ring"></div><svg viewBox="0 0 120 120" aria-hidden="true">${item.art}</svg></div><h2>${item.name}</h2><p>Collection item unlocked</p><button class="btn">Continue</button></div>`;
      document.body.append(modal);modal.querySelector('button').addEventListener('click',close);modal.querySelector('button').focus();
    }
    function render(){el.innerHTML=`<div class="hud"><span>Collected <b>${items.filter(i=>state.collected[i.id]).length} / ${items.length}</b></span></div><p class="blurb">Choose a treasure to add it to your collection. No random drops or purchases.</p><label class="line"><input type="checkbox" data-pop ${state.popups?'checked':''}> Reward pop-ups</label><div class="pc-grid">${items.map(i=>`<button class="pc-item" data-item="${i.id}"><span>${i.icon}</span>${i.name}<small>${state.collected[i.id]?'Collected · View':'Collect'}</small></button>`).join('')}</div><p class="hint" role="status"></p>`;}
    function click(e){const b=e.target.closest('[data-item]');if(!b)return;const item=items.find(i=>i.id===b.dataset.item);if(!item)return;state.collected[item.id]=true;save();arcadeRanks.record(ID,store.d.best[ID]);render();el.querySelector('[data-item="'+item.id+'"]').focus();el.querySelector('[role=status]').textContent=item.name+' collected';if(state.popups){sfx.match();reveal(item);}}
    function change(e){if(e.target.matches('[data-pop]')){state.popups=e.target.checked;save();if(!state.popups)close();}}
    function key(e){if(!modal)return;if(e.key==='Escape'){e.preventDefault();close();}else if(e.key==='Tab'){e.preventDefault();modal.querySelector('button').focus();}}
    el.addEventListener('click',click);el.addEventListener('change',change);document.addEventListener('keydown',key);render();
    return ()=>{close();el.removeEventListener('click',click);el.removeEventListener('change',change);document.removeEventListener('keydown',key);};
  }
  registerGame({id:ID,name:'Treasure Collection',icon:'🏴‍☠️',desc:'Gold & pirate showcase',label:'Collected',order:13,fmt:v=>v+' / 2',fn:collection});
})();
