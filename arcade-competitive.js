const arcadeCompetitive=(()=>{
  const {escape,rankRpc}=arcadeOnline;
  const trails={pinewood:'Pinewood Valley',redstone:'Redstone Canyon',adelaide:'Adelaide Hills',
    frozen:'Frozen Summit',gravity:'Gravity Park',midnight:'Midnight Ridge'};
  const trail=id=>escape(trails[id] || id);
  const seconds=score=>score==null?'DNF':(score/1000).toFixed(3)+' s';
  const date=value=>escape(new Date(value).toLocaleString());
  const button=(action,label,id='')=>'<button class="btn" data-comp-action="'+action+'" data-id="'+escape(id)+'">'+label+'</button>';
  const opts=records=>Object.entries(records).map(([id,label])=>'<option value="'+id+'">'+escape(label)+'</option>').join('');
  const api=async (name,fields,signal)=>{
    const value=await rankRpc(name,fields,signal);
    if(value?.error) throw Error(value.error);
    return value;
  };
  function render(el,type,entry) {
    const events=type==='tournaments', signal=new AbortController();
    const options={signal:signal.signal};
    if(!arcadeOnline.hasSession()) {
      el.innerHTML='<section class="v5-panel"><p>Connect an account to open '+(events?'private tournaments':'your competitive career')+'.</p>'+
        button('account','Account settings')+'</section>';
      el.querySelector('button').onclick=()=>show('online');
      return ()=>signal.abort();
    }
    const localStart=new Date(Date.now()-new Date().getTimezoneOffset()*60000+300000).toISOString().slice(0,16);
    el.innerHTML='<section class="v5-panel arcade-competitive">'+(events?
      `<div class="v5-actions">${button('refresh','Refresh tournaments')}${button('clubs','Private clubs')}</div>
      <details><summary>Schedule a tournament</summary><form data-comp-form="create">
        <label>Name<input name="label" required minlength="3" maxlength="42"></label>
        <label>Trail<select name="course">${opts(trails)}</select></label>
        <label>Scheduled start (local time)<input name="opens" type="datetime-local" value="${localStart}" required></label>
        <label>Capacity<select name="seats">${opts({2:'2 riders',4:'4 riders',6:'6 riders',8:'8 riders'})}</select></label>
        <label>Qualifiers per heat<select name="qualifying">${opts({2:'Top two',3:'Top three'})}</select></label>
        <label><input type="checkbox" name="club_event"> Club tournament</label>
        <button class="btn">Create tournament</button>
      </form></details>
      <form data-comp-form="join"><label>Tournament code<input name="event_code" autocomplete="off" spellcheck="false"
        maxlength="16" minlength="16" pattern="[a-fA-F0-9]{16}" required></label><button class="btn">Join tournament</button></form>
      <div data-comp-list></div>`:
      `<div class="v5-actions">${button('own','My career')}${button('season','Competitive season')}</div>
      <form data-comp-form="find"><label>Player name<input name="player_name" maxlength="32" required></label>
        <button class="btn">Find career</button></form>`)
      +'<article data-comp-detail></article><p data-comp-status role="status"></p></section>';
    const status=el.querySelector('[data-comp-status]'), detail=el.querySelector('[data-comp-detail]');
    const list=el.querySelector('[data-comp-list]');
    let state,busy=false;
    const say=text=>{status.textContent=text;};
    const rpc=(action,fields)=>api(events?'arcade_v84_events':'arcade_v84_career',{action,...fields},options.signal);
    function drawEvents(entries) {
      list.innerHTML=entries.length?'<ul class="mtb-ranks">'+entries.map(event=>
        '<li><div><strong>'+escape(event.title)+'</strong><small>'+trail(event.track)+' · '+date(event.scheduled)+'</small></div>'+
        button('get',event.joined||event.host?'Open':'View',event.id)+'</li>').join('')+'</ul>':'<p>No tournaments yet.</p>';
    }
    function drawEvent(event) {
      if(!event) {detail.replaceChildren();return;}
      const signup=event.phase==='signup';
      const heatOpen=['qualifier','final'].includes(event.phase);
      const canRide=heatOpen && event.heats.some(heat=>heat.stage===event.phase&&heat.results.some(rider=>rider.mine));
      detail.innerHTML=`<h3>${escape(event.title)}</h3>
        <p>${trail(event.track)} · ${date(event.scheduled)} · ${escape(event.phase)}</p>
        <p>${event.entrants.length} / ${event.capacity} riders · Top ${event.qualifying} per heat</p>
        ${event.code?`<p>Share code <code>${escape(event.code)}</code></p>`:''}
        <ul>${event.entrants.map(name=>`<li>${escape(name)}</li>`).join('')}</ul><div class="v5-actions">
          ${signup&&!event.mine?button('enter','Register',event.id):''}
          ${signup&&event.mine&&!event.host?button('leave','Withdraw',event.id):''}
          ${signup&&event.host?button('open','Open qualifiers',event.id)+button('cancel','Cancel tournament',event.id):''}
          ${heatOpen&&event.host?button('advance',event.phase==='qualifier'?'Open final':'Confirm winners',event.id):''}
          ${button('get','Refresh standings',event.id)}
        </div>
        ${canRide?`<form data-comp-form="seat"><label>Race bike<select name="bike_id">
          ${opts({hardtail:'Hardtail',trail:'Trail',sprint:'Sprint',enduro:'Enduro',downhill:'Downhill'})}</select></label>
          <button class="btn">Open my heat</button></form>`:''}
        ${event.champions.length?`<h4>Champions</h4><p>${event.champions.map(escape).join(', ')}</p>`:''}
        ${event.heats.map(heat=>`<h4>${heat.stage==='final'?'Final':'Qualifier '+heat.number}</h4>
          ${heat.stage===event.phase?button('watch','Watch '+(heat.stage==='final'?'final':'heat '+heat.number),heat.room):''}
          <ol class="mtb-ranks">${heat.results.map(result=>`<li><strong>${escape(result.name)}</strong>
            <span>${result.score===null?heat.stage===event.phase?'Awaiting a verified finish':'DNF':seconds(result.score)}</span></li>`).join('')}</ol>`).join('')}`;
    }
    function drawCareer(data) {
      detail.innerHTML=`<h3>${escape(data.name)}</h3>
        <p>${data.finishes} verified live finishes · ${arcadeProgress.masteryLevel(data.mastery)} · ${data.mastery} MTB mastery XP</p>
        ${data.own?`<form data-comp-form="visibility"><label>Career visibility
          <select name="visibility">${['private','friends','public'].map(id=>`<option ${id===data.visibility?'selected':''}>${id}</option>`).join('')}</select></label>
          <button class="btn">Save visibility</button></form>`:''}
        <h4>Season records</h4>${data.seasons.length?`<ul class="mtb-ranks">${data.seasons.map(season=>`<li>
          <strong>${escape(season.name)}</strong><span>${escape(season.division)} · ${season.matches} races · ${season.wins} wins
          · ${Math.round(100*season.wins/Math.max(1,season.matches))}% win rate</span></li>`).join('')}</ul>`:'<p>Ranked finishes appear here.</p>'}
        <h4>Personal records</h4><ul class="mtb-ranks">${data.records.map(item=>`<li><strong>${trail(item.track)}</strong> ${seconds(item.live_time)}</li>`).join('')}</ul>
        <h4>Trophy cabinet</h4>${data.trophies.length?`<ul class="mtb-ranks">${data.trophies.map(item=>`<li>
          <strong>${escape(item.title)}</strong> ${trail(item.track)} · ${seconds(item.score)}</li>`).join('')}</ul>`:'<p>Tournament wins appear here.</p>'}
        <h4>Achievement showcase</h4>
        ${data.achievements?.length?`<ul>${data.achievements.map(id=>`<li>${escape(arcadeProgress.title(id) || id)}</li>`).join('')}</ul>`:
          '<p>Earn arcade achievements to fill your showcase.</p>'}
        ${data.own?`<h4>Ranked match history</h4><ul class="mtb-ranks">${data.history.map(match=>`<li>
          <strong>${trail(match.track)}</strong><span>${seconds(match.score)} · ${match.after-match.before>0?'+':''}${match.after-match.before} rating</span></li>`).join('')}</ul>
          <h4>Verified replay centre</h4>${data.replays.length?`<ul class="mtb-ranks">${data.replays.map(replay=>`<li>
            <div><strong>${trail(replay.track)}</strong><small>${escape(replay.category)} · ${seconds(replay.score)}</small></div>
            ${button('replay','Watch replay',replay.id)}</li>`).join('')}</ul>`:'<p>Saved verified runs appear here.</p>'}`:''}`;
    }
    async function run(action,fields={}) {
      if(busy) return;
      busy=true;say('Loading…');
      try {
        const response=await rpc(action,fields);
        if(options.signal.aborted) return;
        if(action==='seat') {show('mtb-downhill',{mtbLive:true,eventId:state.id,heatRoom:response.room});return;}
        if(action==='replay') {show('mtb-downhill',{careerReplay:response});return;}
        if(events) {
          if(action==='list') drawEvents(response);
          else {
            state=response;drawEvent(response);drawEvents(await rpc('list'));
          }
        } else drawCareer(response);
        say(action==='visibility'?'Career visibility saved.':'');
      } catch(error) {if(!options.signal.aborted) say(error.message);}
      finally {busy=false;}
    }
    el.addEventListener('click',event=>{
      const target=event.target.closest('[data-comp-action]');
      if(!target) return;
      const {compAction:action,id}=target.dataset;
      if(action==='clubs'||action==='season') {show(action);return;}
      if(action==='watch') {show('mtb-downhill',{mtbLive:true,eventId:state.id,watchRoom:id});return;}
      if(action==='refresh'||action==='own') {run(events?'list':'get');return;}
      if(action==='cancel'&&!confirm('Cancel this tournament?')) return;
      run(action==='enter'?'join':action,{reference:id});
    },options);
    el.addEventListener('submit',event=>{
      const action=event.target.dataset.compForm;
      if(!action) return;
      event.preventDefault();
      const fields=Object.fromEntries(new FormData(event.target));
      if(action==='create') {
        fields.seats=Number(fields.seats);fields.qualifying=Number(fields.qualifying);
        fields.club_event=Boolean(fields.club_event);fields.opens=new Date(fields.opens).toISOString();
      }
      if(action==='seat') fields.reference=state.id;
      run(action,fields);
    },options);
    if(events && entry?.eventId) run('get',{reference:entry.eventId});
    else run(events?'list':'get');
    return ()=>signal.abort();
  }

  function mountClub(el) {
    const owner=new AbortController();
    const pane=document.createElement('details');
    pane.className='v5-panel';pane.innerHTML='<summary>Club MTB challenge and standings</summary><div></div>';
    el.append(pane);
    pane.addEventListener('toggle',async()=>{
      if(!pane.open) return;
      const body=pane.querySelector('div');
      try {
        const result=await api('arcade_v84_club_board',{},owner.signal);
        if(owner.signal.aborted) return;
        body.innerHTML=`<p>Weekly club finish challenge · ${result.progress} / ${result.target}</p>
          <ul class="mtb-ranks">${result.riders.map(rider=>`<li><strong>${escape(rider.rider)}</strong> · ${rider.finishes} finishes</li>`).join('')}</ul>
          ${button('events','Club tournaments')}`;
        body.querySelector('button').onclick=()=>show('tournaments');
      } catch(error) { if(!owner.signal.aborted) body.textContent=error.message; }
    },{signal:owner.signal});
    return ()=>owner.abort();
  }
  function mountOwner(root) {
    const abort=new AbortController();
    const options={signal:abort.signal};
    const panel=document.createElement('details');
    panel.className='v5-panel arcade-competitive';
    panel.innerHTML=`<summary>Competitive season and tournament management</summary>
      <h3>Schedule a season</h3>
      <form data-owner-comp="schedule">
        <label>Season key<input name="season_ref" pattern="[a-z0-9]+(?:-[a-z0-9]+)*" minlength="3" maxlength="24" required></label>
        <label>Name<input name="label" minlength="3" maxlength="48" required></label>
        <label>Starts (local)<input name="opens" type="datetime-local" required></label>
        <label>Ends (local)<input name="closes" type="datetime-local" required></label>
        <button class="btn">Schedule season</button>
      </form>
      <ul data-owner-seasons class="mtb-ranks"></ul>
      <h3>Active tournaments</h3>
      <form data-owner-comp="search"><label>Title or organizer<input name="search_term" type="search" maxlength="80"></label>
        <button class="btn">Search</button></form>
      <ul data-owner-events class="mtb-ranks"></ul><p role="status"></p>`;
    root.append(panel);
    let term='',busy=false;
    const rpc=(name,fields={})=>api('arcade_v84_'+name,fields,abort.signal);
    function drawSeasons(rows) {
      panel.querySelector('[data-owner-seasons]').innerHTML=rows.map(s=>`<li><strong>${escape(s.name)}</strong>
        <span>${date(s.starts_at)} to ${date(s.ends_at)}</span></li>`).join('');
    }
    async function drawEvents() {
      const rows=await rpc('event_admin',term?{search_term:term}:{});
      panel.querySelector('[data-owner-events]').innerHTML=rows.length?rows.map(event=>`<li><div>
        <strong>${escape(event.title)}</strong><small>${escape(event.organizer)} · ${escape(event.phase)} · ${date(event.scheduled)}</small>
        </div><button class="btn" data-event-cancel="${escape(event.id)}">Cancel</button></li>`).join(''):'<li>No matching active tournaments.</li>';
    }
    async function run(task) {
      if(busy) return;
      busy=true;
      const status=panel.querySelector('[role=status]');
      try {status.textContent='Loading…';status.textContent=await task()||'';}
      catch(error) {if(!abort.signal.aborted) status.textContent=error.message;}
      finally {busy=false;}
    }
    panel.addEventListener('toggle',()=>{if(panel.open)run(async()=>{
      drawSeasons(await rpc('season_manage'));
      await drawEvents();
    });},options);
    panel.addEventListener('submit',event=>{
      const form=event.target;
      event.preventDefault();
      const fields=Object.fromEntries(new FormData(form));
      if(form.dataset.ownerComp==='search') {
        term=fields.search_term.trim();run(drawEvents);
      } else run(async()=>{
        fields.opens=new Date(fields.opens).toISOString();
        fields.closes=new Date(fields.closes).toISOString();
        drawSeasons(await rpc('season_manage',{action:'schedule',...fields}));
        form.reset(); return 'Season scheduled.';
      });
    },options);
    panel.addEventListener('click',event=>{
      const id=event.target.closest('[data-event-cancel]')?.dataset.eventCancel;
      if(id&&confirm('Cancel this tournament and close its racing rooms?')) run(async()=>{
        await rpc('event_moderate',{reference:id});
        await drawEvents();return 'Tournament cancelled.';
      });
    },options);
    return ()=>abort.abort();
  }
  return {render,mountClub,mountOwner};
})();
