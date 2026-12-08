const arcadeOwnerPlayers = (() => {
  const {escape,rankRpc,moderatePlayer,giftPlayer}=arcadeOnline;
  const commands={give:'Grant Pirate Token',remove:'Revoke Pirate Token',blacklist:'Restrict Token rolls',
    unblacklist:'Restore Token rolls',ban:'Suspend account',unban:'Lift suspension'};
  const statusText=player=>[player.owner?'Owner':player.admin?'Administrator':'Player',
    player.pirate_token?'Pirate Token active':'No Pirate Token',player.token_blacklisted?'Token rolls restricted':'',
    player.suspended?'Suspended':''].filter(Boolean).join(' · ');
  const staffRoles={player:'Player',moderator:'Moderator',admin:'Administrator',owner:'Owner','protected-admin':'Protected administrator'};
  const staff=(action,fields={})=>rankRpc('arcade_v81_staff',{action,...fields});
  const rpc=(action,fields)=>rankRpc('arcade_v81_owner_players',{action,...fields});

  function mount(root) {
    const panel=document.createElement('section');
    panel.className='v5-panel arcade-owner-players';
    panel.innerHTML=`<h2>Players</h2>
      <form data-player-search><label>Username starts with <input name="username" required minlength="2" maxlength="20" pattern="[A-Za-z0-9_]{2,20}"></label>
        <button class="btn">Search players</button></form>
      <p data-player-status role="status"></p><div data-player-list></div><div data-player-details></div>`;
    root.append(panel);
    const status=panel.querySelector('[data-player-status]');
    const list=panel.querySelector('[data-player-list]');
    const details=panel.querySelector('[data-player-details]');
    let busy=false,selected=null,withdrawRequest=null,selectedRole=null;

    function draw(role) {
      const player=selected;
      const canModerate=arcadeOnline.status()?.admin && !player.admin && !player.owner;
      details.innerHTML=`<h3>${escape(player.username)}</h3><p>${escape(statusText(player))}</p>
        <p>${player.coins===null?'Account wallet unopened':Number(player.coins).toLocaleString()+' account coins'}</p>
        ${player.suspended && player.ban_reason ? `<p>${escape(player.ban_reason)}</p>` : ''}
        ${arcadeOnline.status()?.admin && !player.suspended?`<form data-player-gift>
          <label>Gift <select name="kind"><option value="coins">Coins</option><option value="item">Cosmetic</option></select></label>
          <label data-owner-amount>Coins <input name="amount" type="number" min="1" max="10000" value="100"></label>
          <label data-owner-item hidden>Cosmetic <select name="item">${arcadeWallet.catalogue.filter(item=>item.type!=='Token').map(item=>
            `<option value="${escape(item.id)}">${escape(item.name)}</option>`).join('')}</select></label>
          <button class="btn">Send gift</button></form>`:''}
        ${canModerate?`<form data-player-moderate>
          <label>Action <select name="command">${Object.entries(commands).map(([id,label])=>`<option value="${id}">${label}</option>`).join('')}</select></label>
          <label>Reason <input name="reason" required minlength="3" maxlength="225"></label>
          <label data-owner-days hidden>Suspension days <input name="days" type="number" min="1" max="365" placeholder="Blank is permanent"></label>
          <button class="btn">Apply action</button></form>`:''}
        ${role && !['owner','protected-admin'].includes(role)?`<form data-player-role data-current-role="${role}">
          <label>Role <select name="role">${Object.entries(staffRoles).slice(0,3).map(([id,label])=>
            `<option value="${id}" ${id===role?'selected':''}>${label}</option>`).join('')}</select></label>
          <label>Reason <input name="reason" required minlength="3" maxlength="200"></label>
          <button class="btn">Save role</button>
          <p>Moderators can issue and lift temporary suspensions. Administrators also retain gifting and Pirate Token controls.</p></form>`:
          role?`<p>${staffRoles[role]} role is protected.</p>`:''}
        ${!player.admin&&!player.owner&&player.coins>0?`<form data-player-withdraw>
          <label>Account coins <input name="amount" type="number" required min="1" max="${Math.min(10000,player.coins)}"></label>
          <label>Reason <input name="reason" required minlength="3" maxlength="225"></label>
          <button class="btn">Remove account coins</button></form>`:''}
        <details data-player-audit><summary>Moderation and coin removal history</summary>
          ${player.audit.length?`<ul>${player.audit.map(row=>`<li><strong>${escape(commands[row.action] || (row.action==='remove-coins'?'Remove account coins':row.action))}</strong>
            · ${escape(row.actor || 'Staff')} · ${escape(new Date(row.created_at).toLocaleString())}<p>${escape(row.reason)}</p></li>`).join('')}</ul>`:'<p>No actions recorded.</p>'}</details>`;
    }
    async function run(task) {
      if(busy)return;
      busy=true;status.textContent='Working…';
      try {const note=await task();if(panel.isConnected)status.textContent=note || '';}
      catch(error){if(panel.isConnected)status.textContent=error.message;}
      finally{busy=false;}
    }
    async function read(code){
      const [player,role]=await Promise.all([rpc('details',{player_code:code}),
        staff('inspect',{player_code:code}).catch(()=>null)]);
      selected=player;selectedRole=role?.role;
      if(panel.isConnected)draw(selectedRole);
    }
    panel.addEventListener('click',event=>{
      const code=event.target.closest('[data-owner-player]')?.dataset.ownerPlayer;
      if(code)run(async()=>{withdrawRequest=null;await read(code);});
    });
    panel.addEventListener('change',event=>{
      const input=event.target;
      if(input.matches('[data-player-gift] [name=kind]')){
        details.querySelector('[data-owner-amount]').hidden=input.value!=='coins';
        details.querySelector('[data-owner-item]').hidden=input.value!=='item';
      }
      if(input.matches('[data-player-moderate] [name=command]'))details.querySelector('[data-owner-days]').hidden=input.value!=='ban';
    });
    panel.addEventListener('submit',event=>{
      event.preventDefault();
      const form=event.target, fields=new FormData(form);
      if(form.matches('[data-player-search]')){
        run(async()=>{
          const rows=await rpc('search',{username_prefix:fields.get('username')});
          if(!panel.isConnected)return;
          selected=null;withdrawRequest=null;details.replaceChildren();
          list.innerHTML=rows.length?`<ul class="online-golf-scores">${rows.map(row=>`<li><button class="btn" data-owner-player="${escape(row.code)}">${escape(row.username)}</button>
            <span>${escape(statusText(row))}</span></li>`).join('')}</ul>`:'<p>No matching players.</p>';
        });
        return;
      }
      if(!selected || busy)return;
      const {code,username}=selected;
      const reason=fields.get('reason')?.trim();
      if(form.matches('[data-player-role]')){
        const role=fields.get('role');
        if(role===form.dataset.currentRole || !confirm(`Change ${username} to ${staffRoles[role]}?`))return;
        run(async()=>{
          await staff('set',{player_code:code,staff_role:role,expected_role:form.dataset.currentRole,reason});
          await read(code);return 'Staff role saved.';
        });
      } else if(form.matches('[data-player-withdraw]')){
        const amount=Number(fields.get('amount'));
        if(!confirm(`Remove ${amount} account coins from ${username}?`))return;
        const signature=JSON.stringify([code,amount,reason]);
        if(withdrawRequest?.signature!==signature)withdrawRequest={signature,id:crypto.randomUUID()};
        run(async()=>{
          selected=await rpc('remove-coins',{player_code:code,amount,reason,request_id:withdrawRequest.id});
          withdrawRequest=null;draw(selectedRole);details.querySelector('details').open=true;
          return 'Account coins removed.';
        });
      } else if(form.matches('[data-player-moderate]')){
        const command=fields.get('command');
        if(!confirm(`${commands[command]} for ${username}?`))return;
        run(async()=>{
          await moderatePlayer(code,command,reason,command==='ban'&&fields.get('days')?Number(fields.get('days')):null);
          await read(code);return 'Player updated.';
        });
      } else if(form.matches('[data-player-gift]')){
        if(!confirm(`Send this gift to ${username}?`))return;
        const kind=fields.get('kind');
        run(async()=>{
          await giftPlayer(code,kind,kind==='coins'?Number(fields.get('amount')):null,kind==='item'?fields.get('item'):null);
          await read(code);return 'Gift sent.';
        });
      }
    });
  }
  return {mount};
})();
