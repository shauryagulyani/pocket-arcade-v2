function mtbDownhill(root,entry) {
  const rules=mtbDownhillCore;
  const colours={pearl:0xf8ead7,teal:0x5ce9bf,coral:0xff835f,violet:0xc49efa};
  const decals={stripe:'Reflective stripe',diamond:'Trail diamond',plain:'Plain'};
  const wheels={alloy:0x919da4,graphite:0x404751,gold:0xd6a851};
  const forks={black:0x252b30,silver:0xb4bac3,copper:0xbc704b};
  const grips={black:0x22262d,clay:0xbc5d42,mint:0x65cca5};
  const tyres={trail:'Trail tread',reinforced:'Reinforced · wide',tanwall:'Tan wall · wide'};
  const pedals={flat:'Flat',clipless:'Clipless'};
  const handlingModes={arcade:'Arcade',simulation:'Simulation'};
  const jerseys={navy:0x305078,pine:0x387857,ochre:0xbd7535};
  const modes={time:'Time trial',style:'Stunt run',free:'Free ride',rivals:'Race AI',verified:'Verified race',live:'Live race'};
  const views={chase:'Third person',chest:'Chest camera',first:'First person',cinematic:'Cinematic'};
  const tracks=[...rules.environments,...rules.practiceRoutes,...rules.trails];
  const save=store.d.saves.mtbDownhill ||= {records:{},bike:'trail',colour:'teal',decal:'stripe',ghost:true};
  save.records ||= {};
  if(!Object.hasOwn(rules.bikes,save.bike)) save.bike='trail';
  for(const [key,values] of Object.entries({colour:colours,decal:decals,wheels,forks,grips,tyre:tyres,pedals,handling:handlingModes,jersey:jerseys,view:views})) {
    if(!Object.hasOwn(values,save[key])) save[key]=Object.keys(values)[0];
  }
  const seasonBike=arcadeSeasonStyle.status()?.equipped?.bike;
  const seasonColour=seasonBike?Number.parseInt(arcadeSeasonStyle.accent(seasonBike.accent).slice(1),16):null;
  const appearance=()=>({bike:save.bike,colour:seasonColour ?? colours[save.colour],decal:seasonBike?'diamond':save.decal,wheels:wheels[save.wheels],
    fork:forks[save.forks],grips:grips[save.grips],jersey:jerseys[save.jersey],
    tyre:save.tyre==='tanwall'?0x946d47:0x252a31,wideTyre:save.tyre!=='trail',
    pedals:save.pedals==='clipless'?0xc1bfc0:0x2c333d,clipless:save.pedals==='clipless'});
  const bindings=arcadeGameBindings.resolve('mtb-downhill');
  const abort=new AbortController(), events={signal:abort.signal};
  const keys=new Set(), held=new Map();
  const fixed=1/rules.tickRate;
  const history=rules.rewindBuffer(), previous=rules.create(), pose=rules.create();
  let renderer, graphics, resize, engine, track=tracks.find(track=>track.id===save.track) ?? tracks[0], bike=rules.bikes[save.bike];
  let run=rules.create(), phase='loading', mode='time', frame=0, last=0, elapsed=0, dirty=true;
  let samples=[], sampleTime=0, best, buttons=[], previousLanded=0, previousGate=0, previousPenalty=0;
  let hopQueued=false, trickQueued=false, wasRewinding=false, historyTick=0, lastHit=0, wasAirborne=false;
  let pad=null, padId=null, hudAt=0, noise=null, audioAt=0, software=false;
  let autoScale=1, sampleFrames=0, sampleDuration=0, fastWindows=0;
  let splits=[], recording=[], replayAt=0, replayPlaying=false, replaySample=0, activeHandling='arcade';
  const replayPose=rules.create(), driveInput={}, aiPoses=[];
  let selectedGhost, race, verifying=false, preparing=false, ai=[], aiFinishTicks=0, orbit=0;
  const presets={arcade:'Arcade setting',auto:'Auto',low:'Low',medium:'Medium',high:'High',ultra:'Ultra'};
  const distances={0:'Preset',85:'85 m',120:'120 m',165:'165 m',205:'205 m'};
  const shadows={preset:'Preset',off:'Off',contact:'Contact',dynamic:'Dynamic'};
  const scales={low:.67,medium:1,high:1.25,ultra:1.5};
  const choice=()=>save.graphics && save.graphics!=='arcade' ? save.graphics : store.d.settings.graphicsPreset || 'auto';
  const auto=()=>choice()==='auto';
  const quality=()=>({
    preset:auto() ? (software || navigator.hardwareConcurrency<=4 ? 'low' : 'medium') : choice(),
    distance:Object.hasOwn(distances,save.distance)?Number(save.distance):0,
    shadow:Object.hasOwn(shadows,save.shadow)?save.shadow:'preset'
  });
  const records=()=>activeHandling==='simulation' && track.dynamics
    ?(save.simulationRecords ||= {}):track.dynamics?(save.modernRecords ||= {}):save.records;
  const stored=()=>records()[track.id]?.[save.bike];
  const styleRecords=()=>activeHandling==='simulation'?(save.simulationStyle ||= {}):(save.modernStyle ||= {});
  const styleBest=()=>styleRecords()[track.id]?.[save.bike] || 0;
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  const fov=()=>Number.isFinite(save.fov)?clamp(save.fov,54,100):72;
  const sensitivity=()=>Number.isFinite(save.sensitivity)?clamp(save.sensitivity,.55,1.5):1;
  const reduced=()=>save.reduced ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.innerHTML=`<section class="speed-trials mtb-downhill">
    <div class="speed-heading"><h2 class="mtb-location" data-mtb-location></h2><button class="btn" data-mtb="camera" aria-label="Change camera">Third person</button></div>
    <div class="speed-hud">
      <div><small>Time</small><strong data-mtb-time>0:00.00</strong></div>
      <div><small>Speed</small><strong data-mtb-speed>0 km/h</strong></div>
      <div><small>Checkpoint</small><strong data-mtb-gate>0 / 4</strong></div>
      <div><small data-mtb-style-label>Style</small><strong data-mtb-style>0</strong></div>
    </div>
    <div class="speed-viewport"><canvas tabindex="0" aria-label="MTB Downhill mountain bike trail"></canvas>
      <output class="mtb-frame" data-mtb-frame aria-live="off" hidden></output><div class="speed-overlay"></div></div>
    <div class="speed-actions">
      <button class="btn" data-mtb="pause" disabled>Pause</button><button class="btn" data-mtb="respawn" disabled>Respawn +2.5s</button>
      <button class="btn" data-mtb-hold="rewind" hidden>Hold to rewind</button>
      <button class="btn" data-mtb="garage" disabled>Riding hub</button>
    </div>
    <div class="speed-touch mtb-touch" aria-label="Touch riding controls">
      <button class="btn" data-mtb-hold="left" aria-label="Steer left">←</button><button class="btn" data-mtb-hold="right" aria-label="Steer right">→</button>
      <button class="btn" data-mtb-hold="brake">Brake</button><button class="btn" data-mtb-hold="drive">Pedal</button>
      <button class="btn" data-mtb-hold="hop">Hop</button><button class="btn" data-mtb-hold="trick">Trick</button>
    </div>
    <div class="mtb-live-actions" data-mtb-replay-controls hidden>
      <button class="btn" data-mtb="replay-toggle">Pause replay</button>
      <label>Replay time <input type="range" min="0" max="0" value="0" step=".1" data-mtb-seek></label>
      <output data-mtb-replay-time></output><button class="btn" data-mtb="replay-close">Back to results</button>
    </div>
    <p class="v5-status" role="status" data-mtb-status></p>
    <details class="mtb-competition" data-mtb-live></details>
    <details class="mtb-competition" data-mtb-competition></details>
    <details data-mtb-settings><summary>Ride settings and controls</summary>
      <label>Field of view <input type="range" min="54" max="100" data-mtb-fov><output data-mtb-fov-value></output></label>
      <label>Steering sensitivity <input type="range" min="55" max="150" step="5" data-mtb-steering><output data-mtb-steering-value></output></label>
      <label><input type="checkbox" data-mtb-reduced> Reduce camera shake</label>
      <label><input type="checkbox" data-mtb-haptics> Controller vibration</label>
      <p>Brake before tight bends. Hop over rocks, then tap trick while rising. Hold a direction for a 360; release it for a front flip.
      Clean landings within six seconds build a combo. Free ride lets you rewind the last four seconds.</p>
      <p>Use the D-pad to select garage options. Remap these actions in Arcade Settings.</p><ul class="mtb-bindings"></ul>
    </details>
  </section>`;
  const $=selector=>root.querySelector(selector);
  const canvas=$('canvas'), viewport=$('.speed-viewport'), overlay=$('.speed-overlay');
  const status=$('[data-mtb-status]');
  const hud=['time','speed','gate','style'].map(id=>$('[data-mtb-'+id+']'));
  const replayControls=$('[data-mtb-replay-controls]'),seek=$('[data-mtb-seek]');
  const navDirections=[[12,'up'],[13,'down'],[14,'left'],[15,'right']];
  activeHandling=track.dynamics?save.handling:'arcade';
  const say=text=>{ status.textContent=text; };
  const options=(values,selected)=>Object.entries(values).map(([id,label])=>
    `<option value="${id}" ${id===selected?'selected':''}>${label}</option>`).join('');
  const named=values=>Object.fromEntries(Object.keys(values).map(id=>[id,id[0].toUpperCase()+id.slice(1)]));
  const field=(label,id,values,selected)=>`<label>${label}<select data-mtb-${id}>${options(values,selected)}</select></label>`;
  const competitionRoot=$('[data-mtb-competition]');
  const competition=mtbCompetition(competitionRoot,{
    signal:abort.signal,
    selection:()=>({track,bike:save.bike}),
    onRace:startVerified,
    onGhost:ghost=>{selectedGhost=ghost;}
  });
  const liveRoot=$('[data-mtb-live]');
  const live=mtbLive(liveRoot,{
    signal:abort.signal,
    eventId:entry?.eventId,
    watchRoom:entry?.watchRoom,
    selected:()=>({track,bike:save.bike}),
    onSpectate:spectateRace,
    canRide:()=>!!graphics && ['garage','finish'].includes(phase) && !preparing && !verifying,
    onStart:startLive,
    onRound:()=>{if(mode==='live'||phase==='spectate') act('garage');}
  });
  if(entry?.mtbLive) liveRoot.open=true;
  const competitive=()=>mode==='verified'||mode==='live';
  $('[data-mtb-settings]').insertAdjacentHTML('beforeend',`<fieldset class="mtb-graphics"><legend>Trail graphics</legend>
    ${field('Quality preset','quality',presets,save.graphics || 'arcade')}
    ${field('Render distance','distance',distances,save.distance ?? 0)}
    ${field('Shadows','shadow',shadows,save.shadow || 'preset')}
    <label><input type="checkbox" data-mtb-fps ${save.fps?'checked':''}> Show FPS and frame time</label>
    </fieldset>`);
  for(const [id,binding] of Object.entries(bindings)) {
    const item=document.createElement('li');
    item.textContent=binding.name+' — '+binding.codes.map(code=>code.replace(/^Key/,'')).join(' / ')
      +' · '+arcadeGameBindings.buttonLabel(binding.button)+(id==='left'||id==='right'?' or left stick':'');
    $('.mtb-bindings').append(item);
  }
  function settingsValues() {
    $('[data-mtb-fov]').value=fov();
    $('[data-mtb-fov-value]').value=fov()+'°';
    $('[data-mtb-steering]').value=Math.round(sensitivity()*100);
    $('[data-mtb-steering-value]').value=Math.round(sensitivity()*100)+'%';
    $('[data-mtb-reduced]').checked=reduced();
    $('[data-mtb-haptics]').checked=save.haptics!==false;
  }
  settingsValues();
  $('[data-mtb=camera]').textContent=views[save.view];
  refreshHUD();

  function refreshHUD(state=run) {
    hud[0].textContent=phase==='spectate'?'Watching':mode==='free'?'Free ride':rules.timeText(run.time);
    hud[1].textContent=Math.round(state.speed*3.6)+' km/h';
    hud[2].textContent=state.checkpoint+' / '+rules.segments;
    $('[data-mtb-style-label]').textContent=mode==='rivals'||mode==='live'?'Position':'Style';
    hud[3].textContent=mode==='live'?live.standing():mode==='rivals' ? (1+ai.filter(rider=>rider.state.s>run.s || rider.state.done && rider.state.time<run.time).length)+' / 3' : run.tricks;
    const segment=rules.sector(track,state.s);
    const location=phase==='garage'?'Riding hub':segment ? segment.name+' · '+segment.surface : track.name;
    if($('[data-mtb-location]').textContent!==location) $('[data-mtb-location]').textContent=location;
  }

  function draw() {
    const active=phase==='ride';
    root.querySelector('.mtb-downhill').classList.toggle('mtb-hub',phase==='garage');
    overlay.hidden=active||phase==='replay'||phase==='spectate';
    replayControls.hidden=phase!=='replay';
    competitionRoot.hidden=phase!=='garage';
    $('[data-mtb=pause]').disabled=!active||mode==='live';
    $('[data-mtb=respawn]').disabled=!active||competitive();
    $('[data-mtb=respawn]').textContent=mode==='time'?'Respawn +2.5s':'Respawn';
    $('[data-mtb-hold=rewind]').hidden=!active||mode!=='free';
    $('[data-mtb=garage]').disabled=!['ride','pause','finish'].includes(phase);
    $('.mtb-touch').classList.toggle('race-active',active);
    if(phase==='loading') overlay.innerHTML='<p>Loading trail…</p>';
    if(phase==='error') overlay.innerHTML='<section class="speed-card"><p>MTB Rider 3D needs WebGL 2.</p><button class="btn" data-mtb="classic">Play MTB Rider Classic</button></section>';
    if(phase==='garage') {
      activeHandling=track.dynamics?save.handling:'arcade';
      const {verified,live:liveMode,...casual}=modes;
      const available=track.dynamics ? casual : {time:modes.time};
      const oldRecord=track.dynamics && save.records[track.id]?.[save.bike];
      const explored=rules.environments.filter(item=>save.progress?.[item.id]?.rides>0).length;
      overlay.innerHTML=`<section class="speed-card mtb-hub-card"><div class="mtb-trail-intro"><h3>${track.name}</h3>
        <p>${track.area} · ${track.rating} · ${track.length} m</p>
        ${track.sectors?`<p class="mtb-sector-list">${track.sectors.map(item=>item.name).join(' · ')}</p>`:''}</div>
        <div class="mtb-garage-fields">
        ${field('Trail','trail',Object.fromEntries(tracks.map(item=>[item.id,item.name])),track.id)}
        ${field('Mode','mode',available,mode)}
        ${field('Bike','bike',Object.fromEntries(Object.entries(rules.bikes).map(([id,item])=>[id,item.name])),save.bike)}
        ${field('Frame','colour',named(colours),save.colour)}
        ${track.dynamics?field('Handling','handling',handlingModes,save.handling):''}</div>
        ${track.practice?'<p class="mtb-sector-list">Offline alternate route · Local records</p>':''}
        <details ${overlay.querySelector('.mtb-custom')?.open?'open':''} class="mtb-custom"><summary>Bike and rider cosmetics</summary><div class="mtb-garage-fields">
          ${field('Wheels','wheels',named(wheels),save.wheels)}${field('Grips','grips',named(grips),save.grips)}
          ${field('Fork finish','forks',named(forks),save.forks)}
          ${field('Tyres','tyre',tyres,save.tyre)}${field('Pedals','pedals',pedals,save.pedals)}
          ${field('Jersey','jersey',named(jerseys),save.jersey)}${field('Decal','decal',decals,save.decal)}
        </div><label>Inspect bike <input type="range" min="-160" max="160" step="5" value="${orbit}" data-mtb-orbit></label></details>
        ${mode==='time'?`<p>Personal best ${stored()?.time ? rules.timeText(stored().time) : '—'} · Gold ${rules.timeText(track.gold)}</p>
        ${oldRecord?.time?`<p class="mtb-sector-list">Earlier handling record ${rules.timeText(oldRecord.time)}</p>`:''}
        <label class="speed-ghost"><input type="checkbox" data-mtb-ghost ${save.ghost?'checked':''}> Show personal-best ghost</label>`
        :mode==='style'?`<p>Personal best ${styleBest()} style points</p>`:mode==='rivals'?'<p>Race Ridge and Aspen. Each rider chooses a line through rocks and jumps.</p>':'<p>Practice each section with checkpoint recovery and rewind.</p>'}
        <p class="mtb-progress">Routes completed ${explored} / ${rules.environments.length}
          ${save.progress?.[track.id]?.medal?' · '+save.progress[track.id].medal:''}</p>
        <button class="btn big" data-mtb="start">Start ${modes[mode].toLowerCase()}</button></section>`;
    }
    if(phase==='pause') overlay.innerHTML='<section class="speed-card"><h3>Paused</h3><button class="btn big" data-mtb="resume">Resume</button> <button class="btn" data-mtb="start">Restart trail</button></section>';
    if(phase==='finish') {
      const medal=mode==='time'?medalFor(run.time):'';
      overlay.innerHTML=`<section class="speed-card"><h3>${medal ? medal+' medal' : 'Trail complete'}</h3>
        <p class="speed-finish-time">${rules.timeText(run.time)}</p><p>${run.landed} landed · ${run.tricks} style points</p>
        ${mode==='rivals'?'<div data-mtb-ai-results>'+offlineResults()+'</div>':''}
        <p>${run.penalty ? run.penalty+' respawns' : 'No respawns'} · ${run.collisions} hits</p>
        ${splits.length?'<details><summary>Checkpoint splits</summary><ol>'+splits.map(time=>'<li>'+rules.timeText(time)+'</li>').join('')+'</ol></details>':''}
        ${recording.length>1?'<button class="btn" data-mtb="replay">Watch replay</button>':''}
        ${competitive()?'<p data-mtb-race-result>'+(race?.score?'Verified result '+rules.timeText(race.score/1000):'')+
          '</p><button class="btn" data-mtb="submit-race" hidden>Retry verification</button>':''}
        ${mode==='live'?'':'<button class="btn big" data-mtb="start">Ride again</button>'} <button class="btn" data-mtb="garage">Choose trail</button></section>`;
    }
    refreshHUD();
    live.refresh();
    dirty=true;
  }
  const medalFor=time=>time<=track.gold?'Gold':time<=track.gold*1.3?'Silver':time<=track.gold*1.7?'Bronze':'';

  function renderSize() {
    if(!renderer || !graphics) return;
    const w=Math.max(1,viewport.clientWidth),h=Math.max(1,viewport.clientHeight);
    const inspecting=phase==='garage' && orbit!==0;
    const scale=inspecting?(software?.86:1.25):auto()?autoScale:1.5;
    const cap=inspecting?scale:scales[choice()] ?? (auto()?scales[quality().preset]:undefined);
    arcadePerformance.sizeRenderer(renderer,w,h,scale,cap);
    graphics.resize(w,h);dirty=true;
  }
  function rebuild(reset=true) {
    graphics?.dispose();
    graphics=mtbDownhillRender.build(engine,renderer,track,appearance(),quality());
    if(reset) {
      run=rules.create();
      Object.assign(previous,run);
    }
    renderSize();refreshHUD();
  }
  function clear() { keys.clear();held.clear();hopQueued=trickQueued=false; }

  function startSound() {
    if(noise) return;
    const context=audio();
    if(!context) return;
    const source=context.createBufferSource(), filter=context.createBiquadFilter(), gain=context.createGain();
    const windFilter=context.createBiquadFilter(), wind=context.createGain();
    const ambientFilter=context.createBiquadFilter(), ambient=context.createGain();
    const length=context.sampleRate*2;
    source.buffer=context.createBuffer(1,length,context.sampleRate);
    const wave=source.buffer.getChannelData(0);
    for(let i=1;i<length;i++) wave[i]=wave[i-1]*.77+(Math.random()*2-1)*.23;
    source.loop=true;
    filter.type='lowpass';
    windFilter.type='bandpass';
    windFilter.Q.value=.48;
    ambientFilter.type='bandpass';ambientFilter.Q.value=.55;
    gain.gain.value=wind.gain.value=ambient.gain.value=0;
    source.connect(filter).connect(gain).connect(context.destination);
    source.connect(windFilter).connect(wind).connect(context.destination);
    source.connect(ambientFilter).connect(ambient).connect(context.destination);
    source.start();
    noise={source,filter,gain,context,windFilter,wind,ambientFilter,ambient};
  }
  function rideSound(active) {
    if(!noise) return;
    const now=noise.context.currentTime;
    const surface=rules.sector(track,run.s)?.surface || '';
    const gravel=/gravel|sand|roots/.test(surface);
    const snow=/ice|snow/.test(surface);
    const enabled=active && store.d.settings.sound!==false && !wasRewinding;
    noise.filter.frequency.setTargetAtTime((snow?240:gravel?575:318)+run.speed*28,now,.095);
    noise.windFilter.frequency.setTargetAtTime(315+run.speed*45,now,.14);
    const ambientTone=track.area==='Snow'?370:track.area==='Canyon'?270:track.area==='Night'?780:540;
    noise.ambientFilter.frequency.setTargetAtTime(ambientTone+Math.sin(now*.8)*70,now,.3);
    noise.ambient.gain.setTargetAtTime(enabled?(track.area==='Canyon'?.047:.028)*(1+Math.sin(now*.55)*.23):0,now,.32);
    const level=enabled && !run.hop ? Math.min(.25,run.speed*(gravel?.012:.006)+run.slip*.12) : 0;
    noise.gain.gain.setTargetAtTime(level,now,.1);
    noise.wind.gain.setTargetAtTime(enabled?Math.min(.23,run.speed*run.speed*.00047):0,now,.14);
    if(enabled && !run.hop && run.speed>3 && run.drive<.13 && now>audioAt) {
      tone(860+run.speed*12,.023,'triangle',.017);
      audioAt=now+Math.max(.08,.38-run.speed*.014);
    }
  }
  function pulse(duration,strength) {
    if(save.haptics===false) return;
    pad?.vibrationActuator?.playEffect?.('dual-rumble',{duration,strongMagnitude:strength,
      weakMagnitude:strength*.6})?.catch(()=>{});
  }
  function offlineResults() {
    const finishers=[{name:'You',state:run},...ai].filter(rider=>rider.state.done).sort((a,b)=>a.state.time-b.state.time);
    const rows=finishers.map(rider=>`<li>${rider.name} · ${rules.timeText(rider.state.time)}</li>`);
    rows.push(...ai.filter(rider=>!rider.state.done).map(rider=>`<li>${rider.name} · ${aiFinishTicks>=rules.maxTicks?'DNF':'Still on trail'}</li>`));
    return '<ol class="mtb-ai-results">'+rows.join('')+'</ol>';
  }
  function startRun() {
    activeHandling=competitive()||!track.dynamics?'arcade':save.handling;
    ai=mode==='rivals'?mtbRivals.create():[];aiFinishTicks=0;
    aiPoses.length=0;
    for(const rider of ai) aiPoses.push(rider.state);
    splits=[];recording=[];replaySample=0;

    run=rules.create();best=stored();samples=[track.dynamics?[0,0,0,0,0,0]:[0,0,0,0]];
    if(mode!=='free') recording.push({...run});
    sampleTime=previousLanded=previousGate=previousPenalty=0;
    lastHit=historyTick=0;wasRewinding=wasAirborne=false;history.clear();
    Object.assign(previous,run);
    startSound();
    elapsed=0;phase='ride';renderSize();clear();say(competitive()?'Verified controls recording.':'');draw();canvas.focus({preventScroll:true});
  }
  async function startVerified(challenge,ghost) {
    if(preparing || !graphics) return;
    if(live.locked()) { say('Cancel ready or leave the live room before starting a solo ride.');return; }
    preparing=true;
    const next=challenge?tracks.find(item=>item.id===challenge.track):track;
    const bikeId=challenge?.bike ?? save.bike;
    try {
      if(!next?.dynamics || next.practice || !Object.hasOwn(rules.bikes,bikeId)) throw Error('Choose a current trail and bike.');
      say('Requesting race ticket…');
      const ticket=await arcadeOnline.rankRpc('arcade_v82_mtb',{action:'issue',course:next.id,bike_id:bikeId,
        reference:challenge?.id ?? null},abort.signal);
      if(abort.signal.aborted || !['garage','finish'].includes(phase)) return;
      if(ticket?.version!==rules.modernVersion || typeof ticket.id!=='string') throw Error('This race requires a newer trail version.');
      if(track!==next) { track=next;rebuild(); }
      bike=rules.bikes[bikeId];save.bike=bikeId;save.track=track.id;store.save();
      graphics.setAppearance(appearance());
      if(challenge) selectedGhost=ghost;
      race={ticket:ticket.id,challenge,controls:[],ticks:0,invalid:false};
      mode='verified';startRun();
    } catch(error) { if(!abort.signal.aborted) say(error.message); }
    finally { preparing=false; }
  }
  function startLive(room,bikeId) {
    const next=rules.environments.find(item=>item.id===room.track);
    if(!next || !Object.hasOwn(rules.bikes,bikeId) || !graphics) return false;
    if(track!==next) { track=next;rebuild(); }
    bike=rules.bikes[bikeId];
    graphics.setAppearance({...appearance(),bike:bikeId});
    race={ticket:room.ticket,controls:[],ticks:0,invalid:false};
    mode='live';
    startRun();
    viewport.scrollIntoView({block:'center',behavior:'instant'});
    return true;
  }
  function spectateRace(room) {
    const next=rules.environments.find(item=>item.id===room.track);
    if(!next || !graphics || phase==='ride') return;
    if(track!==next) { track=next;rebuild(); }
    phase='spectate';clear();draw();
    say('Watching the rider you selected.');
    viewport.scrollIntoView({block:'center',behavior:'instant'});
  }
  function updateReplay(snap=true) {
    seek.value=replayAt;
    $('[data-mtb-replay-time]').value=rules.timeText(replayAt);
    const toggle=$('[data-mtb=replay-toggle]');
    const label=replayPlaying?'Pause replay':'Play replay';
    if(toggle.textContent!==label) toggle.textContent=label;
    if(snap) dirty=true;
  }
  function sampleReplay(time) {
    let low=0,high=recording.length-1;
    while(high-low>1) {
      const middle=(low+high)>>>1;
      if(recording[middle].time<=time) low=middle;else high=middle;
    }
    const from=recording[low],to=recording[high];
    if(time>=to.time) return to;
    if(from.penalty!==to.penalty) return from;
    return rules.interpolate(from,to,(time-from.time)/Math.max(.001,to.time-from.time),replayPose);
  }
  async function submitRace() {
    if(verifying || !competitive() || !race || phase!=='finish') return;
    const pending=race,liveRun=mode==='live';
    const result=$('[data-mtb-race-result]');
    const retry=$('[data-mtb=submit-race]');
    if(race.invalid || race.ticks>rules.maxTicks) {
      result.textContent='Race recording expired. Start a new verified run.';
      return;
    }
    verifying=true;
    retry.hidden=true;
    result.textContent='Verifying your race…';
    try {
      const response=await arcadeOnline.verifyMtb({ticket:pending.ticket,controls:pending.controls,...(liveRun?{mode:'live'}:{})},abort.signal);
      if(!Number.isSafeInteger(response.score)) throw Error('Invalid verification response.');
      pending.score=response.score;
      if(race===pending && result.isConnected) result.textContent='Verified result '+rules.timeText(response.score/1000);
    } catch(error) {
      if(race===pending && result.isConnected) {
        result.textContent=error.message;
        retry.hidden=error.status===422;
      }
    } finally { verifying=false; }
  }
  function act(action) {
    if(action==='classic') { show('mtbrider');return; }
    if(action==='camera') {
      const order=Object.keys(views);
      save.view=order[(order.indexOf(save.view)+1)%order.length];
      $('[data-mtb=camera]').textContent=views[save.view];
      $('[data-mtb=camera]').setAttribute('aria-label','Change camera. Current view: '+views[save.view]);
      store.save();dirty=true;
      if(phase==='ride') canvas.focus({preventScroll:true});
      return;
    }
    if(!graphics) return;
    if(action==='replay' && phase==='finish' && recording.length>1) {
      phase='replay';replayAt=0;replayPlaying=true;
      seek.max=recording.at(-1).time;draw();updateReplay();return;
    }
    if(action==='replay-toggle' && phase==='replay') {
      if(replayAt>=Number(seek.max)) replayAt=0;
      replayPlaying=!replayPlaying;updateReplay();return;
    }
    if(action==='replay-close' && phase==='replay') {
      if(entry?.careerReplay) {show('career');return;}
      phase='finish';draw();return;
    }
    if(action==='start') {
      if(mode==='live') return;
      if(live.locked()) { say('Cancel ready or leave the live room before starting a solo ride.');return; }
      if(mode==='verified') startVerified(race?.challenge,selectedGhost);
      else if(!preparing) startRun();
    }
    if(action==='pause' && phase==='ride' && mode!=='live') {
      if(race && mode==='verified') race.invalid=true;
      phase='pause';clear();draw();overlay.querySelector('[data-mtb=resume]').focus({preventScroll:true});
    }
    if(action==='resume' && phase==='pause') { phase='ride';draw();canvas.focus({preventScroll:true}); }
    if(action==='garage') {
      phase='garage';run=rules.create();Object.assign(previous,run);renderSize();
      if(competitive()) {mode='time';bike=rules.bikes[save.bike];graphics.setAppearance(appearance());}
      live.observe(null);ai=[];aiPoses.length=0;
      race=null;
      clear();say('');refreshHUD();draw();$('[data-mtb-trail]').focus({preventScroll:true});
      competition.refresh();
    }
    if(action==='respawn' && phase==='ride' && !competitive()) { rules.resetAtGate(run,track);Object.assign(previous,run);dirty=true; }
    if(action==='submit-race') submitRace();
  }
  function finish() {
    phase='finish';clear();
    if(recording.length && recording.at(-1).time!==run.time) recording.push({...run});
    if(mode==='time' && track===rules.pinewood && activeHandling==='arcade') arcadeRanks.record('mtb-downhill',Math.round(run.time*1000));
    if(mode==='time' && (!best?.time || run.time<best.time)) {
      const round=n=>Math.round(n*1000)/1000;
      const personal=records()[track.id] ||= {};
      personal[save.bike]={version:track.dynamics ?? rules.version,time:round(run.time),frames:samples.length<2400 ?
        [...samples,ghostSample(run)] : []};
      store.save();say('New personal best.');
      sfx.win();
    }
    if(mode==='style' && run.tricks>styleBest()) {
      const styles=styleRecords();
      (styles[track.id] ||= {})[save.bike]=run.tricks;
      store.save();say('New stunt record.');sfx.win();
    }
    if(track.dynamics && !competitive()) {
      const progress=(save.progress ||= {});
      const result=progress[track.id] ||= {rides:0,clean:0};
      result.rides++;
      if(run.penalty===0 && run.collisions===0) result.clean++;
      if(mode==='time') {
        const levels=['','Bronze','Silver','Gold'];
        const medal=medalFor(run.time);
        if(levels.indexOf(medal)>levels.indexOf(result.medal || '')) result.medal=medal;
      }
      store.save();
    }
    refreshHUD();
    draw();overlay.querySelector('button').focus({preventScroll:true});
    if(competitive()) submitRace();
  }
  function ghostSample(run) {
    const sample=[run.time,run.s,run.offset,run.hop];
    if(track.dynamics) sample.push(run.lean,run.yaw);
    return sample.map(n=>Math.round(n*1000)/1000);
  }

  function input() {
    pad=Array.from(navigator.getGamepads?.() || []).find(item=>item?.mapping==='standard');
    const value=index=>pad?.buttons[index]?.value || 0;
    if(pad?.id!==padId) {
      if(padId && !pad && phase==='ride') { act('pause');say('Controller disconnected.'); }
      padId=pad?.id;
      buttons.length=0;
      if(pad) for(const button of pad.buttons) buttons.push(button.value>.55);
    }
    const edge=index=>value(index)>.55 && !buttons[index];
    const edgeAction=action=>edge(bindings[action].button);
    const before=phase;
    if(edgeAction('pause')) act(phase==='pause'?'resume':'pause');
    else if(edgeAction('camera')) act('camera');
    else if(phase==='ride' && edgeAction('respawn')) act('respawn');
    else if(['garage','pause','finish','error'].includes(phase)) {
      const move=navDirections.find(([index])=>edge(index));
      if(move) arcadeControllerNav.move(move[1],overlay);
      else if(edgeAction('start')) {
        const target=document.activeElement;
        if(overlay.contains(target) && target.matches('button,summary,input[type=checkbox]')) target.click();
        else if(phase==='pause') act('resume');
        else if(phase!=='error' && !overlay.contains(target)) act('start');
      }
    }
    if(pad) for(let i=0;i<pad.buttons.length;i++) buttons[i]=pad.buttons[i].value>.55;
    const hold=action=>{
      for(const touch of held.values()) if(touch===action) return true;
      return false;
    };
    const drive=id=>bindings[id].codes.some(code=>keys.has(code)) || hold(id) ? 1 : value(bindings[id].button);
    const left=drive('left')>.5,right=drive('right')>.5;
    const raw=arcadeControllerNav.axis(pad,0);
    const deadzone=arcadeControllerNav.deadzone(.18);
    const filtered=raw ? Math.sign(raw)*(Math.max(0,Math.abs(raw)-deadzone)/(1-deadzone))**1.23 : 0;
    driveInput.steer=left||right?Number(right)-Number(left):clamp(filtered*sensitivity(),-1,1);
    driveInput.drive=drive('drive');driveInput.brake=drive('brake');
    driveInput.hop=before==='ride' && (hopQueued || drive('hop')>.55);
    driveInput.trick=before==='ride' && (trickQueued || drive('trick')>.55);
    driveInput.rewind=mode==='free'&&drive('rewind')>.55;
    return driveInput;
  }
  function tick(now) {
    frame=0;
    if(document.hidden) return;
    const raw=last?(now-last)/1000:0;
    const delta=Math.min(.25,raw);
    last=now;
    const rivals=live.step();
    const action=input();
    const riding=phase==='ride';
    if(riding) {
      elapsed+=delta;
      if(elapsed>=fixed) hopQueued=trickQueued=false;
      if(wasRewinding!==action.rewind) {
        wasRewinding=action.rewind;
        say(wasRewinding?'Rewinding…':'');
      }
      while(elapsed>=fixed && !run.done) {
        Object.assign(previous,run);
        elapsed-=fixed;
        if(action.rewind) {
          if(++historyTick%3===0) history.back(run);
          continue;
        }
        if(mode==='free' && ++historyTick%4===0) history.save(run);
        let controls=action;
        if(competitive() && race && !race.invalid) {
          race.ticks++;
          race.invalid=race.ticks>rules.maxTicks;
          if(!race.invalid) controls=rules.recordInput(race.controls,action);
        }
        rules.step(run,controls,track,bike,fixed,activeHandling);
        if(ai.length) mtbRivals.step(ai,track,fixed,activeHandling,run);
        if(recording.length && recording.length<3600 && run.time-replaySample>=.08) {
          recording.push({...run});replaySample=run.time;
        }
        if(run.checkpoint>splits.length && mode!=='free') splits.push(run.time);
        if(mode==='time' && run.time-sampleTime>=.09 && samples.length<2400) {
          samples.push(ghostSample(run));
          sampleTime=run.time;
        }
      }
      if(!action.rewind) {
        if(run.penalty>previousPenalty) {
          dirty=true;say(mode==='time'?'Checkpoint restored. 2.5 seconds added.':'Checkpoint restored.');sfx.hit();pulse(180,.62);
        } else if(run.landed>previousLanded) {
          say(run.lastTrick+' landed'+(run.combo>1?' · '+run.combo+'-trick combo.':'.'));sfx.score();pulse(75,.35);
        } else if(run.collisions>lastHit) {
          say(run.crashTime?'Crash. Returning to checkpoint.':'Impact.');
          tone(78,.17,'triangle',.13);sfx.hit();pulse(run.crashTime?170:100,.55);
        }
        else if(run.checkpoint>previousGate) { say('Checkpoint clear.');sfx.score(); }
        else if(wasAirborne && run.hop===0) { tone(92,.085,'triangle',.10);pulse(60,.23); }
        else if(!wasAirborne && run.hop>0) tone(250,.07,'triangle',.06);
      }
      previousPenalty=run.penalty;previousGate=run.checkpoint;previousLanded=run.landed;
      lastHit=run.collisions;wasAirborne=run.hop>0;
      if(mode==='live') live.observe(run);
      if(run.done) finish();
      if(now>=hudAt) { refreshHUD();hudAt=now+90; }
      if(raw) { sampleDuration+=raw;sampleFrames++; }
      if(sampleDuration>=(software && auto()?.85:1.5)) {
        const fps=sampleFrames/sampleDuration;
        const counter=$('[data-mtb-frame]');
        counter.hidden=!save.fps;
        counter.value=Math.round(fps)+' FPS · '+(1000/fps).toFixed(1)+' ms · '+canvas.width+'×'+canvas.height;
        if(auto()) {
          const limit=scales[quality().preset];
          const old=autoScale;
          fastWindows=fps>=58?fastWindows+sampleDuration:0;
          if(fps<49) autoScale=Math.max(.40,Math.min(limit,autoScale*(fps<27?.76:.91)));
          else if(fastWindows>=6) { autoScale=Math.min(limit,autoScale*1.08);fastWindows=0; }
          if(Math.abs(autoScale-old)>.002) renderSize();
        }
        sampleDuration=sampleFrames=0;
      }
    }
    if(!riding) $('[data-mtb-frame]').hidden=true;
    if(phase==='finish' && ai.some(rider=>!rider.state.done) && aiFinishTicks<rules.maxTicks) {
      for(let i=0;i<24;i++) mtbRivals.step(ai,track,fixed,activeHandling,run);
      aiFinishTicks+=24;
      if(aiFinishTicks%240===0 || ai.every(rider=>rider.state.done)) $('[data-mtb-ai-results]').innerHTML=offlineResults();
    }
    if(phase==='replay' && replayPlaying) {
      replayAt=Math.min(Number(seek.max),replayAt+delta);
      replayPlaying=replayAt<Number(seek.max);updateReplay(false);
    }
    const spectator=phase==='spectate'?live.subject():null;
    if(spectator && now>=hudAt) { refreshHUD(spectator);hudAt=now+90; }
    if(graphics && (riding || dirty || spectator || phase==='replay' && replayPlaying)) {
      const state=spectator || (phase==='replay'?sampleReplay(replayAt):
        riding && !wasRewinding && !run.done ? rules.interpolate(previous,run,elapsed/fixed,pose) : run);
      const ghostRun=activeHandling==='arcade' && selectedGhost?.track===track.id && selectedGhost.bike===save.bike?selectedGhost.recording:best;
      const ghost=riding && ['time','verified'].includes(mode) && save.ghost ? rules.ghostAt(ghostRun,state.time) : null;
      graphics.render(state,ghost,{view:save.view,fov:fov(),reduced:reduced(),delta,snap:dirty||wasRewinding,orbit:phase==='garage'?orbit:0,
        rivals:phase==='spectate'?live.otherRiders():mode==='live'?rivals:aiPoses});
      dirty=false;
    }
    rideSound(phase==='ride');
    frame=requestAnimationFrame(tick);
  }

  const ridingActions=['drive','brake','left','right','hop','trick','rewind'];
  document.addEventListener('keydown',event=>{
    if(event.ctrlKey || event.metaKey || event.altKey) return;
    const matches=id=>bindings[id].codes.includes(event.code);
    if(!event.repeat && matches('pause') && ['ride','pause'].includes(phase)) {
      event.preventDefault();act(phase==='pause'?'resume':'pause');return;
    }
    if(event.target.closest('input,select,textarea,button,summary')) return;
    if(phase==='ride') {
      if(!event.repeat && matches('camera')) { event.preventDefault();act('camera');return; }
      if(!event.repeat && matches('respawn')) { event.preventDefault();act('respawn');return; }
      if(ridingActions.some(matches)) {
        event.preventDefault();keys.add(event.code);
        if(!event.repeat && matches('hop')) hopQueued=true;
        if(!event.repeat && matches('trick')) trickQueued=true;
      }
    } else if(!event.repeat && matches('start') && ['garage','finish'].includes(phase)) {
      event.preventDefault();act('start');
    }
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  window.addEventListener('blur',clear,events);
  document.addEventListener('visibilitychange',()=>{
    clear();
    if(document.hidden) {
      if(phase==='ride' && mode==='live') {
        race.invalid=true;
        say('Live recording interrupted by the hidden tab.');
      } else act('pause');
      rideSound(false);cancelAnimationFrame(frame);frame=0;
    }
    else if(graphics && !frame) { last=0;frame=requestAnimationFrame(tick); }
  },events);
  root.addEventListener('pointerdown',event=>{
    const target=event.target.closest('[data-mtb-hold]');
    if(phase!=='ride' || !target) return;
    event.preventDefault();
    target.setPointerCapture(event.pointerId);
    held.set(event.pointerId,target.dataset.mtbHold);
    if(target.dataset.mtbHold==='hop') hopQueued=true;
    if(target.dataset.mtbHold==='trick') trickQueued=true;
  },events);
  for(const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event=>held.delete(event.pointerId),events);
  root.addEventListener('click',event=>{
    const action=event.target.closest('[data-mtb]')?.dataset.mtb;
    if(action) act(action);
  },events);
  root.addEventListener('input',event=>{
    const field=event.target;
    if(field.matches('[data-mtb-seek]')) {replayAt=Number(field.value);replayPlaying=false;updateReplay();return;}
    if(field.matches('[data-mtb-fov]')) save.fov=Number(field.value);
    else if(field.matches('[data-mtb-steering]')) save.sensitivity=Number(field.value)/100;
    else if(field.matches('[data-mtb-orbit]')) {
      const inspected=orbit!==0;
      orbit=Number(field.value);
      if(inspected!==(orbit!==0)) renderSize();
      dirty=true;return;
    }
    else return;
    settingsValues();dirty=true;
  },events);

  import(new URL('build-webgl/vendor/three/three.module.js',document.baseURI)).then(THREE=>{
    if(abort.signal.aborted) return;
    engine=THREE;
    renderer=new THREE.WebGLRenderer({...arcadePerformance.rendererOptions(canvas),antialias:false});
    const gl=renderer.getContext(), info=gl.getExtension('WEBGL_debug_renderer_info');
    software=!!info && /SwiftShader|llvmpipe|softpipe|software rasterizer/i.test(gl.getParameter(info.UNMASKED_RENDERER_WEBGL));
    if(software && auto()) autoScale=.45;
    const archived=entry?.careerReplay;
    const replayTrack=archived && rules.environments.find(item=>item.id===archived.track);
    if(replayTrack && rules.bikes[archived.bike] && archived.recording?.frames?.length>1) {
      track=replayTrack;
      rebuild();
      graphics.setAppearance({...appearance(),bike:archived.bike});
      recording=archived.recording.frames.map(([time,s,offset,hop,lean,yaw],index,frames)=>{
        const prior=frames[Math.max(0,index-1)];
        const speed=Math.max(0,Math.min(26,(s-prior[1])/Math.max(.05,time-prior[0])));
        return {...rules.create(),time,s,offset,hop,lean,yaw,speed,wheel:s/.4,crank:s*.9,
          pitch:Math.atan(rules.slope(track,s)),checkpoint:track.sectors.filter(segment=>s>=segment.end).length};
      });
      run=recording.at(-1);
      phase='replay';replayPlaying=true;seek.max=run.time;
      $('[data-mtb=replay-close]').textContent='Back to career';
      draw();updateReplay();
    } else {
      rebuild();phase='garage';draw();
    }
    resize=new ResizeObserver(renderSize);resize.observe(viewport);
    root.addEventListener('change',event=>{
      const field=event.target;
      if(field.matches('[data-mtb-trail]')) {
        track=tracks.find(item=>item.id===field.value) || tracks[0];
        if(!track.dynamics) mode='time';
        save.track=track.id;store.save();
        rebuild();draw();$('[data-mtb-trail]').focus({preventScroll:true});
        competition.refresh();
      }
      if(field.matches('[data-mtb-mode]')) {
        mode=field.value;draw();refreshHUD();$('[data-mtb-mode]').focus({preventScroll:true});
      }
      if(field.matches('[data-mtb-bike]')) {
        save.bike=field.value;bike=rules.bikes[save.bike];store.save();graphics.setAppearance(appearance());
        draw();$('[data-mtb-bike]').focus({preventScroll:true});
        competition.refresh();
      }
      if(field.matches('[data-mtb-handling]')) {
        save.handling=field.value;store.save();draw();$('[data-mtb-handling]').focus({preventScroll:true});
      }
      const part=['colour','wheels','forks','grips','tyre','pedals','jersey','decal'].find(key=>field.hasAttribute('data-mtb-'+key));
      if(part) { save[part]=field.value;store.save();graphics.setAppearance(appearance());dirty=true; }
      if(field.matches('[data-mtb-ghost]')) { save.ghost=field.checked;store.save(); }
      if(field.matches('[data-mtb-reduced]')) { save.reduced=field.checked;store.save();dirty=true; }
      if(field.matches('[data-mtb-haptics]')) { save.haptics=field.checked;store.save(); }
      if(field.matches('[data-mtb-fps]')) { save.fps=field.checked;store.save(); }
      if(field.matches('[data-mtb-quality],[data-mtb-distance],[data-mtb-shadow]')) {
        if(field.matches('[data-mtb-quality]')) { save.graphics=field.value;autoScale=software&&auto()?.45:1; }
        if(field.matches('[data-mtb-distance]')) save.distance=field.value;
        if(field.matches('[data-mtb-shadow]')) save.shadow=field.value;
        store.save();rebuild(false);
      }
      if(field.matches('[data-mtb-fov],[data-mtb-steering]')) store.save();
    },events);
    if(!document.hidden) frame=requestAnimationFrame(tick);
  }).catch(error=>{ if(!abort.signal.aborted) { console.warn('Could not initialise MTB Rider 3D',error);phase='error';draw(); } });
  draw();
  return ()=>{
    abort.abort();cancelAnimationFrame(frame);resize?.disconnect();
    if(noise) { noise.source.stop();for(const key of ['source','filter','gain','windFilter','wind','ambientFilter','ambient']) noise[key].disconnect(); }
    graphics?.dispose();renderer?.dispose();renderer?.forceContextLoss();
  };
}

registerGame({id:'mtb-downhill',name:'MTB Rider 3D',icon:'🚵',desc:'Six downhill environments · time trials, stunts and free ride',order:4.5,
  localOnly:true,fmt:milliseconds=>mtbDownhillCore.timeText(milliseconds/1000),fn:mtbDownhill});
