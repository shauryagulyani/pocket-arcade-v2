const arcadeOwnerAudit = (() => {
  const {escape,rankRpc}=arcadeOnline;
  const sections={all:'All activity',moderation:'Moderation and wallet',gifts:'Gifts',reports:'Bug reports',announcements:'Announcements'};
  const labels={give:'Grant Pirate Token',remove:'Revoke Pirate Token',blacklist:'Restrict Token rolls',
    unblacklist:'Restore Token rolls',ban:'Suspend account',unban:'Lift suspension','gift-coins':'Coin gift',
    'gift-item':'Cosmetic gift','staff-role':'Change staff role','remove-coins':'Remove account coins','report-status':'Change report status',
    'moderator-suspend':'Moderator suspension','moderator-lift':'Lift moderator suspension'};

  function mount(root) {
    const panel=document.createElement('details');
    panel.className='v5-panel arcade-owner-players';
    panel.innerHTML=`<summary>Administrative audit</summary>
      <label>Activity <select>${Object.entries(sections).map(([key,label])=>`<option value="${key}">${label}</option>`).join('')}</select></label>
      <p role="status"></p><ol class="admin-audit-list"></ol>
      <button type="button" class="btn" data-audit-load>Refresh audit</button>
      <button type="button" class="btn" data-audit-older hidden>Load older activity</button>`;
    root.append(panel);
    const filter=panel.querySelector('select'),status=panel.querySelector('[role=status]');
    const list=panel.querySelector('ol'), older=panel.querySelector('[data-audit-older]');
    let sequence=0, cursor=null, loaded=false;
    async function load(append=false) {
      const request=++sequence;
      if(!append){cursor=null;list.replaceChildren();}
      older.hidden=true;
      status.textContent='Loading activity…';
      try {
        const rows=await rankRpc('arcade_v81_audit',{filter:filter.value,
          ...(append&&cursor?{before_time:cursor.created_at,before_key:cursor.key}:{})});
        if(request!==sequence || !panel.isConnected)return;
        list.insertAdjacentHTML('beforeend',rows.map(row=>`<li>
          <strong>${escape(labels[row.action] || row.action.replaceAll('-',' '))}</strong>
          <span>${escape(row.actor)} → ${escape(row.target)}</span>
          <small>${escape(new Date(row.created_at).toLocaleString())}</small>
          ${row.detail?`<p>${escape(row.detail)}</p>`:''}
        </li>`).join(''));
        cursor=rows.at(-1);
        older.hidden=rows.length<25;
        loaded=true;
        status.textContent=rows.length?'':append?'End of history.':'No matching activity.';
      } catch(error) {
        if(request===sequence && panel.isConnected)status.textContent=error.message;
      }
    }
    panel.addEventListener('toggle',()=>{if(panel.open&&!loaded)load();});
    filter.addEventListener('change',()=>load());
    panel.querySelector('[data-audit-load]').addEventListener('click',()=>load());
    older.addEventListener('click',()=>load(true));
  }
  return {mount};
})();
