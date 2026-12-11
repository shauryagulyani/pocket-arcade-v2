function mtbLive(root,{signal,selected,canRide,onStart,onRound}) {
  const rules=mtbDownhillCore;
  const escape=arcadeOnline.escape;
  root.innerHTML='<summary>Live MTB racing</summary><div data-mtb-live-controls></div><div data-mtb-live-roster></div><p class="v5-status" role="status" data-mtb-live-message></p>';
  const controls=root.querySelector('[data-mtb-live-controls]');
  const roster=root.querySelector('[data-mtb-live-roster]');
  const status=root.querySelector('[data-mtb-live-message]');
  const button=(action,label,disabled)=>`<button class="btn" data-live-action="${action}" ${disabled?'disabled':''}>${label}</button>`;
  async function api(action,args={}) {
    const requestSignal=typeof AbortSignal.any==='function' && typeof AbortSignal.timeout==='function'
      ?AbortSignal.any([signal,AbortSignal.timeout(4500)]):signal;
    const result=await arcadeOnline.rankRpc('arcade_v83_mtb_live',{action,...args},requestSignal);
    if(result?.error) throw Error(result.error);
    return result;
  }
  let room,latency,clock=0,timer,opened=false,busy=false,pollDone=null,joinedRound='',seenRound='';
  let sequence=0,localRun,armed=false,external=false,friends=[],invites=[],party=null;
  const rivals=new Map();
  let ordered=[];
  const roundKey=value=>value?.id+':'+value?.round;
  const me=value=>value?.riders.find(rider=>rider.me);
  const livePhase=()=>['countdown','racing'].includes(room?.phase);
  const rendered=new WeakMap();
  const setMarkup=(element,markup)=>{
    if(rendered.get(element)!==markup) { rendered.set(element,markup);element.innerHTML=markup; }
  };
  const signedIn=()=>arcadeOnline.hasSession();
  const chosen=()=>({course:selected().track.id,bike_id:selected().bike});
  const formatTime=score=>rules.timeText(score/1000);
  const connected=()=>room.riders.filter(rider=>rider.connected);

  function updateControls() {
    if(!root.open) return;
    if(!arcadeOnline.ready) {
      setMarkup(controls,'<p>Live rooms require an online arcade server. Offline rides are available in the riding hub.</p>');
    } else if(!signedIn()) {
      setMarkup(controls,`<p>Connect a named arcade profile to join live rooms.</p>${button('connect','Open account settings')}`);
    } else if(!room) {
      const disabled=!selected().track.dynamics || !canRide();
      setMarkup(controls,`<div class="mtb-live-actions">
        ${button('queue','Find public race',disabled)}${button('create','Create private race',disabled)}
        ${button('browse','Refresh invitations')}
        </div><form data-mtb-live-join><label>Private race code
        <input name="code" required maxlength="12" pattern="[0-9a-fA-F]{12}" autocomplete="off" spellcheck="false">
        </label><button class="btn" ${disabled?'disabled':''}>Join by code</button></form>
        ${invites.map(invite=>`<p>${escape(invite.sender)} invited you to ${escape(trackName(invite.track))}
          <button class="btn" data-live-action="accept" data-id="${escape(invite.id)}" ${disabled?'disabled':''}>Accept invitation</button></p>`).join('')}`);
    } else {
      const lobby=room.phase==='lobby', results=room.phase==='results';
      const first=connected();
      const ready=me(room)?.ready;
      const inviteForm=lobby && friends.length?`<form data-mtb-live-invite><label>Invite friend
        <select name="friend">${friends.map(friend=>`<option value="${escape(friend.id)}">${escape(friend.username)}</option>`).join('')}</select>
        </label><button class="btn">Send invitation</button></form>`:'';
      setMarkup(controls,`<p><strong>${escape(trackName(room.track))}</strong> · ${room.visibility==='public'?'Public race':'Private race'} · Round ${room.round}
        ${room.visibility==='private'&&lobby?` · Code <code>${escape(room.code)}</code>`:''}</p>
        <div class="mtb-live-actions">
        ${lobby?button(ready?'unready':'ready',ready?'Cancel ready':'Ready',!canRide()):''}
        ${lobby&&room.host?button('start','Start race',first.length<2||!first.every(rider=>rider.ready)):''}
        ${results&&room.host?button('rematch','Set up rematch'):''}
        ${lobby&&room.visibility==='private'?button('copy','Copy code'):''}
        ${lobby&&room.visibility==='private'&&room.host&&party?.leader&&party.members.length>=2
          ?button('invite-party','Invite ready party',!party.members.every(member=>member.ready)):''}
        ${button('leave','Leave live room')}</div>${inviteForm}`);
    }
    if(!room) setMarkup(roster,'');
  }
  function trackName(id) { return rules.environments.find(track=>track.id===id)?.name ?? id; }
  function updateRoster() {
    if(!root.open || !room) return;
    const title=room.phase==='lobby'?`${room.riders.length} / 8 riders`:room.phase==='results'?'Official results':'Live positions';
    const rows=ordered.map((rider,index)=>{
      const detail=rider.score!==null?formatTime(rider.score):
        room.phase==='results'?'DNF':
          room.phase==='lobby'?(rider.ready?'Ready':'Waiting'):
            rider.pose?`Checkpoint ${rider.pose[6]} / 4`:'Waiting for position';
      return `<li><div><strong>${room.phase==='lobby'?'':index+1+'. '}${escape(rider.name)}${rider.me?' (you)':''}</strong>
        <small>${escape(rules.bikes[rider.bike]?.name || '')}${rider.host?' · Host':''}${rider.connected?'':' · Disconnected'}</small></div>
        <span>${detail}</span></li>`;
    }).join('');
    setMarkup(roster,`<p><strong>${title}</strong> <span data-mtb-latency></span></p><ol class="mtb-ranks">${rows}</ol>`);
    const indicator=roster.querySelector('[data-mtb-latency]');
    const text=Number.isFinite(latency)?` · ${Math.round(latency)} ms RTT`:' · Reconnecting';
    if(indicator.textContent!==text) indicator.textContent=text;
  }
  function rank() {
    ordered=[...room.riders].sort((a,b)=>{
      if(room.phase==='lobby') return Number(b.host)-Number(a.host);
      const scores=(a.score ?? Infinity)-(b.score ?? Infinity);
      if(scores) return scores;
      if(room.phase==='results') return a.name.localeCompare(b.name);
      return (b.pose?.[6] ?? -1)-(a.pose?.[6] ?? -1) || (b.pose?.[1] ?? -1)-(a.pose?.[1] ?? -1);
    });
  }
  function apply(next,t0) {
    const received=performance.now(),key=roundKey(next);
    if(next && key!==seenRound) {
      if(room) onRound();
      seenRound=key;
      localRun=null;
      sequence=0;
      rivals.clear();
      armed=next.phase==='lobby'||next.phase==='countdown';
    }
    room=next;
    if(!next) { rivals.clear();ordered=[];updateControls();return; }
    const rtt=received-t0;
    latency=latency===undefined?rtt:latency*.7+rtt*.3;
    clock=Date.parse(next.server)-received+rtt/2;
    external=next.phase==='racing'&&key!==joinedRound&&!armed;
    const visible=new Set();
    for(const rider of next.riders) {
      if(rider.me || !rider.pose || !rider.connected || rider.score!==null) continue;
      visible.add(rider.key);
      const [serial,s,offset,hop,lean,yaw]=rider.pose;
      const target={s:s/10,offset:offset/30,hop:hop/10,lean:lean/100,yaw:yaw/100};
      const current=rivals.get(rider.key);
      if(!current) rivals.set(rider.key,{state:{...target},target,serial});
      else if(current.serial!==serial) {
        if(Math.abs(current.state.s-target.s)>25) Object.assign(current.state,target);
        current.target=target;
        current.serial=serial;
      }
    }
    for(const key of rivals.keys()) if(!visible.has(key)) rivals.delete(key);
    rank();updateControls();updateRoster();
    if(external) status.textContent='This round is already under way. You can join the next round.';
  }
  function packet() {
    if(document.hidden || !localRun || room.phase!=='racing' || localRun.done) return undefined;
    const n=(value,scale,min,max)=>Math.max(min,Math.min(max,Math.round(value*scale)));
    return [++sequence,n(localRun.s,10,0,11000),n(localRun.offset,30,-450,450),
      n(localRun.hop,10,0,180),n(localRun.lean,100,-160,160),n(localRun.yaw,100,-160,160),localRun.checkpoint];
  }
  function schedule(delay) {
    clearTimeout(timer);
    if(!signal.aborted && (root.open || room)) timer=setTimeout(poll,delay);
  }
  async function browse() {
    const [pending,social,currentParty]=await Promise.all([api('invites'),
      arcadeOnline.rankRpc('arcade_v7_social',{action:'list'},signal),
      arcadeOnline.rankRpc('arcade_v8_party',{action:'get'},signal).catch(()=>null)]);
    invites=pending;party=currentParty;
    friends=(social?.friends || []).filter(friend=>friend.state==='accepted');
  }
  async function poll() {
    if(busy || pollDone || signal.aborted || !signedIn()) return;
    let complete;
    pollDone=new Promise(done=>{complete=done;});
    const sent=performance.now();
    try {
      if(room) {
        const next=await api('sync',{reference:room.id,packet:packet()});
        if(!signal.aborted) {
          if(status.textContent==='Connection interrupted. Reconnecting…') status.textContent='';
          apply(next,sent);
        }
      } else {
        const next=await api('resume',chosen());
        if(!signal.aborted) apply(next,sent);
        if(!opened) { await browse();opened=true;updateControls(); }
      }
    } catch(error) {
      if(signal.aborted) return;
      if(room && error.code==='P0001') {onRound();apply(null,sent);status.textContent=error.message;}
      else if(room) { latency=undefined;updateRoster();status.textContent='Connection interrupted. Reconnecting…'; }
      else status.textContent=error.message;
    } finally {
      pollDone=null;complete();
      if(room) schedule(livePhase()?250:1600);
    }
  }

  async function command(action,args={}) {
    if(busy) return;
    busy=true;
    await pollDone;
    if(signal.aborted) return;
    clearTimeout(timer);
    status.textContent='';
    const sent=performance.now();
    try {
      if(action==='browse') { await browse();updateControls();return; }
      const next=await api(action,args);
      if(signal.aborted) return;
      if(action==='invite') status.textContent='Invitation sent.';
      if(action==='invite-party') status.textContent='Party invitations sent.';
      if(action==='leave') {onRound();localRun=null;armed=false;}
      apply(next,sent);
    } catch(error) {
      if(!signal.aborted) status.textContent=error.message;
    } finally {
      busy=false;
      if(room) schedule(livePhase()?250:900);
      else if(action==='leave' && !signal.aborted) updateControls();
    }
  }
  root.addEventListener('toggle',()=>{if(root.open) {updateControls();updateRoster();poll();}},{signal});
  root.addEventListener('click',event=>{
    const control=event.target.closest('[data-live-action]');
    if(!control) return;
    const action=control.dataset.liveAction;
    if(action==='connect') {show('online');return;}
    if(action==='copy' && room) {
      const copied=()=>{status.textContent='Race code copied.';};
      const manual=()=>{status.textContent='Select and copy the race code shown above.';};
      if(navigator.clipboard) navigator.clipboard.writeText(room.code).then(copied,manual);
      else manual();
      return;
    }
    if(['browse','create','queue'].includes(action)) {command(action,action==='browse'?{}:chosen());return;}
    if(action==='accept') {command(action,{...chosen(),reference:control.dataset.id});return;}
    if(!room) return;
    if(action==='leave' && livePhase() && !confirm('Leave this live race?')) return;
    command(action,{reference:room.id,...(action==='ready'?{bike_id:chosen().bike_id}:{})});
  },{signal});
  root.addEventListener('submit',event=>{
    const form=event.target;
    if(!form.matches('[data-mtb-live-join],[data-mtb-live-invite]')) return;
    event.preventDefault();
    if(form.hasAttribute('data-mtb-live-join')) command('join',{...chosen(),room_code:form.elements.code.value});
    else if(room) command('invite',{reference:room.id,friend_ref:form.elements.friend.value});
  },{signal});
  signal.addEventListener('abort',()=>clearTimeout(timer),{once:true});
  return {
    refresh:updateControls,
    standing() {
      const place=ordered.findIndex(rider=>rider.me);
      return place<0?'—':(place+1)+' / '+ordered.length;
    },
    observe(run) {localRun=run;},
    step(delta) {
      if(room && livePhase() && armed && room.ticket && roundKey(room)!==joinedRound && canRide()) {
        const left=Date.parse(room.start)-performance.now()-clock;
        if(left>0) {
          const text='Race starts in '+Math.ceil(left/1000)+'…';
          if(status.textContent!==text) status.textContent=text;
        } else {
          if(onStart(room,me(room).bike)) {
            joinedRound=roundKey(room);
            status.textContent='Go!';
          }
        }
      }
      const blend=1-Math.exp(-delta*12);
      const positions=[];
      for(const {state,target} of rivals.values()) {
        for(const key of ['s','offset','hop','lean','yaw']) state[key]+=(target[key]-state[key])*blend;
        positions.push(state);
      }
      return positions;
    },
    locked:()=>!!me(room)?.ready && ['lobby','countdown','racing'].includes(room.phase)
  };
}
