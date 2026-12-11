function mtbCompetition(root,{signal,selection,onRace,onGhost}) {
  const api=(action,fields)=>arcadeOnline.rankRpc('arcade_v82_mtb',{action,...fields},signal);
  const escape=arcadeOnline.escape;
  const courseName=id=>mtbDownhillCore.environments.find(track=>track.id===id)?.name || 'Trail';
  const time=milliseconds=>mtbDownhillCore.timeText(milliseconds/1000);
  root.innerHTML='<summary>Verified competition</summary><div data-mtb-competition-content></div><p role="status" data-mtb-competition-status></p>';
  const content=root.querySelector('[data-mtb-competition-content]');
  const status=root.querySelector('[data-mtb-competition-status]');
  let friends=[], challenges=[], ranks=[], period='weekly', loading=false, generation=0;
  const eligible=()=>{const {track}=selection();return track.dynamics && !track.practice;};
  const current=()=>({course:selection().track.id,bike_id:selection().bike});
  const button=(action,id,label)=>`<button class="btn" data-competition="${action}" data-id="${escape(id)}">${label}</button>`;

  function draw() {
    if(!arcadeOnline.ready) {
      content.textContent='Verified racing is unavailable in this preview. Local riding and personal ghosts are available.';
      return;
    }
    if(!arcadeOnline.hasSession()) {
      content.innerHTML=button('connect','','Connect an account');
      return;
    }
    const {course,bike_id}=current();
    if(!eligible()) {
      content.textContent='Choose one of the six current environments for verified racing.';
      return;
    }
    const bike=mtbDownhillCore.bikes[bike_id].name;
    content.innerHTML=`<p>${courseName(course)} · ${bike}</p>
      <p>Verified time trials appear in the public results. Friend ghost races stay private.</p>
      <div class="v5-actions">
        ${button('race','','Ride verified time trial')}${button('refresh','','Refresh results')}
      </div>
      <label>Results period <select data-mtb-period>
        <option value="weekly" ${period==='weekly'?'selected':''}>This week</option>
        <option value="all" ${period==='all'?'selected':''}>All time</option>
      </select></label>
      ${ranks.length?`<ol class="mtb-ranks">${ranks.map(row=>`<li>
        <strong>${escape(row.rider)}${row.mine?' · You':''}</strong><span>${time(row.score)}</span>
        ${row.ghost?button('ghost',row.ghost,'Select ghost'):''}
      </li>`).join('')}</ol>`:'<p>No verified results in this category.</p>'}
      <h3>Friend ghost races</h3>
      ${friends.length?`<form class="mtb-invite"><label>Friend <select name="friend" required>
        <option value="">Choose a friend</option>
        ${friends.map(friend=>`<option value="${escape(friend.id)}">${escape(friend.username)}</option>`).join('')}
      </select></label><button class="btn">Invite to race</button></form>`:''}
      ${challenges.length?`<ul class="mtb-ranks">${challenges.map(race=>`<li>
        <div><strong>${escape(race.friend)} · ${courseName(race.track)}</strong>
          <small>${race.status==='accepted'?`You ${race.mine?time(race.mine):'—'} · Friend ${race.theirs?time(race.theirs):'—'}`
            :race.host?'Invite pending':'Invited you to race'}</small></div>
        ${race.status==='accepted'?button('private',race.id,'Ride against friend'):race.host?'':button('accept',race.id,'Accept')}
        ${button('cancel',race.id,'Close race')}</li>`).join('')}</ul>`:'<p>Accepted friends can race each other’s verified ghosts.</p>'}`;
    for(const control of content.querySelectorAll('button,select')) control.disabled=loading;
  }

  async function refresh() {
    if(!root.open || !arcadeOnline.hasSession() || !eligible()) { draw();return; }
    const seq=++generation;
    const fields=current();
    loading=true;status.textContent='Loading results…';draw();
    try {
      const result=await Promise.all([
        api(period,fields),api('challenges'),arcadeOnline.rankRpc('arcade_v7_social',{action:'list'},signal)
      ]);
      if(seq!==generation || signal.aborted) return;
      [ranks,challenges]=result;
      friends=(result[2]?.friends || []).filter(friend=>friend.state==='accepted');
      status.textContent='';
    } catch(error) { if(seq===generation && !signal.aborted) status.textContent=error.message; }
    finally { if(seq===generation && !signal.aborted) { loading=false;draw(); } }
  }

  root.addEventListener('toggle',refresh,{signal});
  root.addEventListener('change',event=>{
    if(event.target.matches('[data-mtb-period]')) { period=event.target.value;refresh(); }
  },{signal});
  root.addEventListener('click',async event=>{
    const target=event.target.closest('[data-competition]');
    if(!target || loading) return;
    const {competition:action,id}=target.dataset;
    if(action==='connect') { show('online');return; }
    if(action==='refresh') { refresh();return; }
    if(action==='race') { onRace(null);return; }
    loading=true;
    draw();
    try {
      if(action==='ghost') {
        const ghost=await api('ghost',{reference:id});
        if(!signal.aborted && ghost.track===selection().track.id && ghost.bike===selection().bike) {
          onGhost(ghost);
          status.textContent='Verified ghost selected. Start a ride to see it on the trail.';
        }
      } else if(action==='private') {
        const race=challenges.find(item=>item.id===id);
        if(race) {
          const ghost=race.ghost?await api('ghost',{reference:race.ghost}):null;
          if(!signal.aborted) onRace(race,ghost);
        }
      } else if(action==='accept' || action==='cancel') {
        await api(action,{reference:id});
        await refresh();
      }
    } catch(error) { if(!signal.aborted) status.textContent=error.message; }
    finally { loading=false;if(!signal.aborted) draw(); }
  },{signal});
  root.addEventListener('submit',async event=>{
    event.preventDefault();
    if(loading) return;
    const reference=new FormData(event.target).get('friend');
    loading=true;draw();
    try { await api('invite',{...current(),reference});await refresh(); }
    catch(error) { if(!signal.aborted) status.textContent=error.message; }
    finally { loading=false;if(!signal.aborted) draw(); }
  },{signal});
  draw();
  return {refresh};
}
