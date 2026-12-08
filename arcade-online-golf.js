const arcadeOnlineGolf = (() => {
  const {escape,rankRpc}=arcadeOnline;
  const courses=['Pine Ridge','Copper Mesa','Moon Bay'];
  const call=(action,fields={},signal)=>rankRpc('arcade_v81_golf',{action,...fields},signal);

  function render(root, roomId) {
    const abort=new AbortController(),events={signal:abort.signal};
    let listing,room,busy=false,refreshing=false,mutation=0;
    root.innerHTML=`<section class="arcade-online-golf v5-panel">
      <h2>Mini Golf Online</h2><p>Invite up to three friends. Play one hole per turn and compare your stroke totals.</p>
      <p data-online-golf-status role="status"></p><div data-online-golf-content></div>
    </section>`;
    const panel=root.querySelector('.arcade-online-golf');
    const content=panel.querySelector('[data-online-golf-content]');
    const message=panel.querySelector('[role=status]');
    function card(chosenFriend) {
      const mine=room.players.find(p=>p.mine),active=room.players.find(p=>p.seat===room.seat);
      const total=player=>player.scores.reduce((sum,value)=>sum+value,0);
      const lowest=Math.min(...room.players.map(total));
      const winner=room.players.filter(player=>total(player)===lowest).map(player=>escape(player.name)).join(', ');
      const joined=room.players.filter(player=>player.joined);
      return `<h3>${courses[room.course]} · ${room.holes} ${room.holes===1?'hole':'holes'}</h3>
        <p>${room.verified ? 'Server-verified scorecard' : 'Classic scorecard'}</p>
        ${room.phase==='finished'?`<p><strong>${winner}</strong> · ${lowest} strokes</p>`:
          room.phase==='play'?`<p>Hole ${room.hole+1} · ${escape(active.name)}’s turn</p>`:''}
        <ul class="online-golf-scores">${room.players.map(player=>`<li><strong>${escape(player.name)}${player.mine?' (you)':''}</strong>
          <span>${room.phase==='lobby'?(player.joined?(player.ready?'Ready':'Joined'):'Invited'):
           player.scores.length?`${total(player)} strokes · ${player.scores.join(' / ')}`:'Waiting for first turn'}</span></li>`).join('')}</ul>
        <div class="v5-actions">
          ${room.phase==='lobby'&&!mine.joined?'<button class="btn big" data-golf-room="join">Accept invitation</button>':''}
          ${room.phase==='lobby'&&mine.joined?`<button class="btn" data-golf-room="ready">${mine.ready?'Cancel ready':'Ready'}</button>`:''}
          ${room.phase==='lobby'&&room.host?`<button class="btn big" data-golf-room="start" ${joined.length<2||joined.some(p=>!p.ready)?'disabled':''}>Start round</button>`:''}
          ${room.phase==='play'&&active.mine?'<button class="btn big" data-golf-room="play">Play this hole</button>':''}
          <button class="btn" data-golf-room="list">All golf rooms</button>
          ${room.phase!=='finished'?`<button class="btn" data-golf-room="leave">${room.host?'Close room':room.phase==='play'?'End round':mine.joined?'Leave room':'Decline invitation'}</button>`:''}
        </div>
        ${room.phase==='lobby'&&room.host&&room.players.length<4&&listing?.friends.length?`<form data-golf-invite>
          <label>Friend <select name="friend" required><option value="">Choose a friend</option>${listing.friends.map(friend=>
            `<option value="${escape(friend.ref)}" ${friend.ref===chosenFriend?'selected':''}>${escape(friend.name)}</option>`).join('')}</select></label>
          <button class="btn">Invite to golf</button></form>`:''}`;
    }
    function draw(){
      if(abort.signal.aborted)return;
      if(!arcadeOnline.hasSession()){content.innerHTML='<button class="btn" data-golf-room="connect">Connect an account</button>';return;}
      if(room){content.innerHTML=card(content.querySelector('[data-golf-invite] select')?.value);return;}
      content.innerHTML=`<form data-golf-create><label>Course <select name="course">${courses.map((name,index)=>`<option value="${index}">${name}</option>`).join('')}</select></label>
        <label>Length <select name="holes"><option value="1">One hole</option><option value="6">Six holes</option></select></label>
        <button class="btn big">Create private round</button></form>
        <h3>Your rooms and invitations</h3><button class="btn" data-golf-room="list">Refresh</button>
        ${listing?.rooms.length?`<ul class="online-golf-scores">${listing.rooms.map(entry=>`<li><button class="btn" data-golf-room="open" data-id="${escape(entry.id)}">${courses[entry.course]} · ${escape(entry.host)}</button>
          <span>${!entry.joined?'Invited':entry.phase==='finished'?'Finished':entry.phase==='play'?'In progress':'Lobby'}</span></li>`).join('')}</ul>`:'<p>No golf rooms yet.</p>'}`;
    }
    async function run(task) {
      if(busy || abort.signal.aborted)return;
      busy=true;mutation++;message.textContent='';
      try{if(await task()!==false)draw();}
      catch(error){if(!abort.signal.aborted)message.textContent=error.message;}
      finally{busy=false;}
    }
    const rpc=(action,fields={})=>call(action,fields,abort.signal);
    async function list(){listing=await rpc('list');room=null;}
    panel.addEventListener('submit',event=>{
      event.preventDefault();
      const fields=new FormData(event.target);
      if(event.target.matches('[data-golf-create]'))run(async()=>{
        room=await rpc('create-verified',{course_index:Number(fields.get('course')),hole_count:Number(fields.get('holes'))});
        roomId=room.id;
      });
      if(event.target.matches('[data-golf-invite]'))run(async()=>{
        room=await rpc('invite',{room_id:room.id,friend_ref:fields.get('friend')});
        message.textContent='Invitation sent.';
      });
    },events);
    panel.addEventListener('click',event=>{
      const button=event.target.closest('[data-golf-room]');
      const action=button?.dataset.golfRoom;
      if(!action || busy)return;
      if(action==='connect'){show('online');return;}
      if(action==='list'){run(list);return;}
      if(action==='open'){run(async()=>{room=await rpc('get',{room_id:button.dataset.id});roomId=room.id;});return;}
      if(action==='play'){
        const current=room;
        show('golf-courses',{onlineGolf:{course:current.course,hole:current.hole,verified:current.verified,
          back:()=>show('golf-online',current.id),
          submit:(strokes,shots)=>current.verified
            ? rankRpc('arcade_v81_golf_score',{room_id:current.id,turn_revision:current.revision,shots})
            : call('score',{room_id:current.id,turn_revision:current.revision,strokes})}});
        return;
      }
      if(action==='leave' && room.phase==='play' && !confirm('End this unfinished round for everyone?'))return;
      run(async()=>{
        const reply=await rpc(action,{room_id:room.id,...(action==='ready'?{ready_state:!room.players.find(p=>p.mine).ready}:{})});
        if(action==='leave')await list();else room=reply;
      });
    },events);
    draw();
    if(arcadeOnline.hasSession())run(async()=>{
      await list();
      if(roomId)room=await rpc('get',{room_id:roomId});
    });
    const poll=setInterval(async()=>{
      if(busy || refreshing || !room || room.phase==='finished' || document.hidden || panel.contains(document.activeElement) && document.activeElement.matches('select'))return;
      const old=room, revision=mutation;
      refreshing=true;
      try {
        const current=await rpc('get',{room_id:old.id});
        if(abort.signal.aborted || mutation!==revision || JSON.stringify(current)===JSON.stringify(old))return;
        room=current;draw();
      } catch(error) {
        if(!abort.signal.aborted && mutation===revision)message.textContent=error.message;
      } finally {refreshing=false;}
    },3200);
    return ()=>{abort.abort();clearInterval(poll);};
  }
  return {render};
})();
