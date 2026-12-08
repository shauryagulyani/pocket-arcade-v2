function blockWorld(root) {
  const rules=blockWorldCore, {blocks,biomes,chunkSize,width}=rules;
  const storeWorld=store.d.saves.blockWorld ||= {worlds:[],renderDistance:2};
  const abort=new AbortController(), events={signal:abort.signal};
  const keys=new Set(), holds=new Map();
  const biomesSky={meadow:0xa4d5ec,mesa:0xf1c59e,frost:0xbacff1};
  const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
  let world, record, renderer, scene, camera, material, marker, three, resize;
  let pawn=[0,0,0], vertical=0, yaw=0, pitch=-.32, flight=false, hotbar=1;
  let frame=0,last=0,saveTimer=0,openSequence=0,look,activeChunk='',padBefore=[];
  let shared=null, multiverse=null, sharing=false, refreshing=false, sharingDraft=null;
  const cloud=(action,fields={})=>arcadeOnline.rankRpc('arcade_v81_block_world',{action,...fields},abort.signal);
  const chunks=new Map();

  root.innerHTML=`<section class="block-world">
    <div class="world-library" data-world-library>
      <header class="v5-sectionhero"><h2>Block World</h2><p>Build your own world from a seed, then save it on this device or export it.</p></header>
      <div class="world-library-grid">
        <section class="v5-panel"><h3>New world</h3><form data-world-create>
          <label>World name <input name="name" required minlength="2" maxlength="45" placeholder="Hilltop camp"></label>
          <label>Terrain <select name="biome">${Object.entries(biomes).map(([key,name])=>`<option value="${key}">${name}</option>`).join('')}</select></label>
          <label>Seed <input name="seed" type="number" step="1" min="0" max="2147483647" placeholder="Random seed"></label>
          <button class="btn big">Create world</button>
        </form><label>Import world <input type="file" accept=".json,application/json" data-world-import></label></section>
        <section class="v5-panel"><h3>Saved worlds</h3><div data-world-list></div></section>
      </div>
      <details class="creative-sharing v5-panel" data-block-online><summary>Private co-op worlds</summary>
        <p data-block-cloud-status role="status"></p><div data-block-cloud></div></details>
      <p class="v5-status" role="status" data-world-library-status></p>
    </div>
    <div class="world-play" data-world-play hidden>
      <header class="world-play-header"><div><small data-world-biome></small><h2 data-world-name></h2></div>
        <div class="v5-actions"><button class="btn" data-world-action="export">Export</button>
        <button class="btn" data-world-action="library">World list</button></div></header>
      <div class="world-viewport"><canvas tabindex="0" aria-label="First-person view of the block world"></canvas><div class="world-crosshair" aria-hidden="true"></div></div>
      <div class="world-hotbar" aria-label="Block inventory">${blocks.slice(1).map((block,index)=>`<button class="btn" data-world-block="${index+1}"
        style="--block:#${block.color.toString(16).padStart(6,'0')}" aria-label="${block.name}" aria-pressed="false"><span></span><small>${index+1}</small></button>`).join('')}</div>
      <div class="world-tools">
        <button class="btn" data-world-action="look">Mouse look</button><button class="btn" data-world-action="place">Place block</button>
        <button class="btn" data-world-action="remove">Remove block</button><button class="btn" data-world-action="flight">Enable flight</button>
        <button class="btn" data-world-action="spawn">Return to spawn</button><label>Render distance <select data-world-distance>
          <option value="1">Near</option><option value="2">Medium</option><option value="3">Far</option></select></label>
      </div>
      <div class="world-touch" aria-label="Touch movement"><button class="btn" data-world-hold="left" aria-label="Step left">←</button>
        <button class="btn" data-world-hold="forward">Forward</button><button class="btn" data-world-hold="right" aria-label="Step right">→</button>
        <button class="btn" data-world-hold="back">Back</button><button class="btn" data-world-hold="jump">Jump / up</button>
        <button class="btn" data-world-hold="down">Down</button></div>
      <p class="v5-status" role="status" data-world-status></p>
      <details><summary>Controls</summary><p>Move with WASD, look with the mouse or arrow keys, and jump with Space.
        Press E to place, Q to remove and F to toggle flight. Hold Shift to fly down. Choose blocks with 1–8.
        Drag the view on touchscreens. On a standard gamepad use both sticks to move and look, A or Cross to jump,
        Y or Triangle to toggle flight, shoulder buttons to cycle blocks and the triggers to place or remove.</p></details>
    </div>
  </section>`;

  const $=selector=>root.querySelector(selector);
  const play=$('[data-world-play]'), library=$('[data-world-library]'), canvas=$('canvas');
  const viewport=$('.world-viewport');
  const announce=text=>$('[data-world-status]').textContent=text;
  const libraryNotice=text=>$('[data-world-library-status]').textContent=text;
  const escape=arcadeOnline.escape;
  const onlineList=$('[data-block-online]');
  const cloudContent=$('[data-block-cloud]');
  const cloudNotice=text=>$('[data-block-cloud-status]').textContent=text;
  const viewDistance=$('[data-world-distance]');
  viewDistance.value=[1,2,3].includes(storeWorld.renderDistance)?storeWorld.renderDistance:2;

  function list() {
    $('[data-world-list]').innerHTML=storeWorld.worlds.length ? storeWorld.worlds.map(entry=>`<article class="world-row">
      <div><strong>${escape(entry.data.name)}</strong><small>${escape(biomes[entry.data.biome])} · ${entry.data.edits.length} edited blocks</small></div>
      <div class="v5-actions"><button class="btn" data-world-action="open" data-id="${escape(entry.id)}">Open</button>
        <button class="btn" data-world-action="share" data-id="${escape(entry.id)}">Share</button>
        <button class="btn" data-world-action="delete" data-id="${escape(entry.id)}">Delete</button></div></article>`).join('')
      :'<p>No worlds saved yet.</p>';
  }

  function friendPicker(friends) {
    return `<label>Friend <select name="friend" required><option value="">Choose a friend</option>${friends.map(friend =>
      `<option value="${escape(friend.ref)}">${escape(friend.name)}</option>`).join('')}</select></label>`;
  }

  function onlineWorld(entry) {
    const editors=entry.editors || [];
    const available=multiverse.friends.filter(friend=>!editors.some(editor=>editor.ref===friend.ref));
    const label=entry.mine ? editors.length ? `Invited friends: ${editors.length}/3`
      : entry.shared ? 'Shared with a friend' : 'Private online world' : 'Shared by '+escape(entry.owner);
    return `<li>
      <strong>${escape(entry.name)}</strong><small>${label}</small>
      <button class="btn" data-world-action="open-cloud" data-id="${escape(entry.id)}">Open online world</button>
      ${entry.mine && Array.isArray(entry.editors) && editors.length<3 && available.length ?
        `<form data-block-invite data-world="${escape(entry.id)}">${friendPicker(available)}
          <button class="btn">Invite editor</button></form>` : ''}
      ${editors.length ? `<ul aria-label="Invited editors">${editors.map(editor=>`<li>${escape(editor.name)}
        <button class="btn" data-world-action="unshare" data-id="${escape(entry.id)}" data-friend="${escape(editor.ref)}"
          aria-label="Remove ${escape(editor.name)}">Remove</button></li>`).join('')}</ul>` : ''}
      ${entry.mine && entry.shared && !Array.isArray(entry.editors) ?
        `<button class="btn" data-world-action="unshare" data-id="${escape(entry.id)}">Stop sharing</button>` : ''}
    </li>`;
  }

  function drawCloud() {
    if(!onlineList.open)return;
    if(!arcadeOnline.hasSession()){
      cloudContent.innerHTML='<button class="btn" data-world-action="connect">Connect an account</button>';
      return;
    }
    cloudContent.innerHTML=`<button class="btn" data-world-action="refresh-cloud">Refresh worlds</button>
      ${sharingDraft && multiverse?.friends.length?`<form data-block-share>
        <p>Invite a friend to edit an online copy of <strong>${escape(sharingDraft.data.name)}</strong>.</p>
        ${friendPicker(multiverse.friends)}
        <button class="btn">Share online world</button></form>`:
        sharingDraft && multiverse?'<p>Add a friend before sharing a world.</p>':''}
      ${multiverse?.worlds.length?`<ul class="online-golf-scores">${multiverse.worlds.map(onlineWorld).join('')}</ul>`:
        multiverse?'<p>No online worlds yet.</p>':''}`;
  }

  async function cloudAction(task) {
    if(sharing || abort.signal.aborted)return;
    sharing=true;cloudNotice('Working…');
    try {cloudNotice(await task() || '');}
    catch(error){if(!abort.signal.aborted)cloudNotice(error.message);}
    finally {sharing=false;if(!abort.signal.aborted)drawCloud();}
  }
  async function fetchCloud(){multiverse=await cloud('list');}
  onlineList.addEventListener('toggle',()=>{
    drawCloud();
    if(onlineList.open && !multiverse && arcadeOnline.hasSession())cloudAction(fetchCloud);
  },events);
  onlineList.addEventListener('submit',event=>{
    const form=event.target;
    if(!form.matches('[data-block-share],[data-block-invite]'))return;
    event.preventDefault();
    const friend=new FormData(form).get('friend');
    if(form.dataset.world){
      cloudAction(async()=>{
        await cloud('invite',{world_id:form.dataset.world,friend_ref:friend});
        await fetchCloud();return 'Friend invited.';
      });
      return;
    }
    const draft=sharingDraft;
    cloudAction(async()=>{
      await cloud('share',{source_id:draft.id,friend_ref:friend,layout:rules.clean(draft.data)});
      sharingDraft=null;await fetchCloud();return 'Online world shared.';
    });
  },events);

  function save() {
    clearTimeout(saveTimer);
    if (!world || !record || shared) return;
    record.data=rules.snapshot(world);
    store.save();
  }

  function newRecord(data) {
    if (storeWorld.worlds.length>=12) throw Error('This device can keep up to 12 block worlds.');
    const entry={id:crypto.randomUUID(),data:rules.clean(data)};
    storeWorld.worlds.push(entry);
    store.save();
    return entry;
  }

  function clearChunks() {
    for (const mesh of chunks.values()) { scene.remove(mesh); mesh.geometry.dispose(); }
    chunks.clear();
  }

  function refreshChunks(force=false) {
    const cx=Math.floor(pawn[0]/chunkSize), cz=Math.floor(pawn[2]/chunkSize), range=Number(viewDistance.value);
    const center=cx+':'+cz+':'+range;
    if (!force && center===activeChunk) return;
    activeChunk=center;
    const needed=new Set();
    for (let x=Math.max(0,cx-range);x<=Math.min(width/chunkSize-1,cx+range);x++)
      for (let z=Math.max(0,cz-range);z<=Math.min(width/chunkSize-1,cz+range);z++) {
        const key=x+':'+z; needed.add(key);
        if (chunks.has(key)) continue;
        const vertices=rules.meshChunk(world,x,z);
        const geometry=new three.BufferGeometry();
        geometry.setAttribute('position',new three.Float32BufferAttribute(vertices.positions,3));
        geometry.setAttribute('normal',new three.Float32BufferAttribute(vertices.normals,3));
        geometry.setAttribute('color',new three.Float32BufferAttribute(vertices.colors,3));
        const mesh=new three.Mesh(geometry,material);
        scene.add(mesh);chunks.set(key,mesh);
      }
    for (const [key,mesh] of chunks) if (!needed.has(key)) {
      scene.remove(mesh);mesh.geometry.dispose();chunks.delete(key);
    }
    scene.fog.near=Math.max(8,range*chunkSize-5);
    scene.fog.far=range*chunkSize+12;
  }

  function rebuildAround(x,z, immediate=true) {
    const x0=Math.floor(x/chunkSize),z0=Math.floor(z/chunkSize);
    const neighbors=[[x0,z0]];
    if (x%chunkSize===0) neighbors.push([x0-1,z0]);
    if (x%chunkSize===chunkSize-1) neighbors.push([x0+1,z0]);
    if (z%chunkSize===0) neighbors.push([x0,z0-1]);
    if (z%chunkSize===chunkSize-1) neighbors.push([x0,z0+1]);
    for (const [a,b] of neighbors) {
      const key=a+':'+b, mesh=chunks.get(key);
      if (mesh) { scene.remove(mesh);mesh.geometry.dispose();chunks.delete(key); }
    }
    if(immediate)refreshChunks(true);
  }

  function renderSize() {
    if (!renderer || play.hidden) return;
    const width=Math.max(1,viewport.clientWidth),height=Math.max(1,viewport.clientHeight);
    arcadePerformance.sizeRenderer(renderer,width,height);
    camera.aspect=width/height;
    camera.updateProjectionMatrix();
  }

  function setup() {
    renderer=new three.WebGLRenderer(arcadePerformance.rendererOptions(canvas));
    scene=new three.Scene();
    camera=new three.PerspectiveCamera(68,1,.06,88);
    camera.rotation.order='YXZ';
    scene.add(new three.HemisphereLight(0xeaf6ff,0xa08f6d,2.7));
    const sun=new three.DirectionalLight(0xffe7c5,1.28);
    sun.position.set(26,46,14);scene.add(sun);
    material=new three.MeshLambertMaterial({vertexColors:true});
    const indicator=new three.BoxGeometry(1.015,1.015,1.015);
    const edges=new three.EdgesGeometry(indicator);indicator.dispose();
    marker=new three.LineSegments(edges,new three.LineBasicMaterial({color:0xfff0a7}));
    scene.add(marker);
    resize=new ResizeObserver(renderSize);
    resize.observe(viewport);
  }

  async function open(entry,cloudRoom=null) {
    const revision=++openSequence;
    libraryNotice('Opening world…');
    try {
      if (!three) three=await import(new URL('build-webgl/vendor/three/three.module.js',document.baseURI));
      if (abort.signal.aborted || revision!==openSequence) return;
      if (!renderer) setup();
      world=rules.create(entry.data); record=entry;shared=cloudRoom;
      pawn=rules.spawn(world); yaw=.28; pitch=-.48; vertical=0; flight=false;
      clearChunks();
      const sky=biomesSky[world.info.biome];
      scene.background=new three.Color(sky); scene.fog=new three.Fog(sky,10,30);
      $('[data-world-name]').textContent=world.info.name;
      $('[data-world-biome]').textContent=biomes[world.info.biome]+' · Seed '+world.info.seed;
      $('[data-world-action=flight]').textContent='Enable flight';
      library.hidden=true;play.hidden=false;
      renderSize();refreshChunks(true);select(hotbar);announce(shared?'Shared world. Edits sync automatically.':'World saved on this device.');
      canvas.focus({preventScroll:true});
      last=0;
      if (!frame && !document.hidden) frame=requestAnimationFrame(loop);
    } catch (error) { libraryNotice(error.message); }
  }

  function closeWorld() {
    save();
    world=record=shared=null; ++openSequence;
    clearTimeout(saveTimer);
    cancelAnimationFrame(frame);frame=0;
    if (scene) clearChunks();
    if (document.pointerLockElement===canvas) document.exitPointerLock();
    keys.clear();holds.clear();look=null;
    play.hidden=true;library.hidden=false;libraryNotice('');
    list();
    if(onlineList.open && arcadeOnline.hasSession())cloudAction(fetchCloud);
  }

  function select(type) {
    hotbar=(type+blocks.length-2)%(blocks.length-1)+1;
    root.querySelectorAll('[data-world-block]').forEach(button=>
      button.setAttribute('aria-pressed',String(Number(button.dataset.worldBlock)===hotbar)));
  }

  function aim() {
    const cp=Math.cos(pitch), origin=[pawn[0],pawn[1]+1.61,pawn[2]];
    const direction=[-Math.sin(yaw)*cp,Math.sin(pitch),-Math.cos(yaw)*cp];
    return rules.trace(world,origin,direction);
  }

  function loadShared(reply) {
    if(reply.unchanged || reply.revision<shared.revision)return;
    const next=new Map(rules.clean(reply.map).edits);
    const addresses=new Set([...world.edits.keys(),...next.keys()]);
    let changed=false;
    for(const address of addresses) {
      const block=next.get(address) ?? world.base[address];
      if(world.cells[address]===block)continue;
      world.cells[address]=block;
      const x=address%width, z=Math.floor(address/width)%width;
      rebuildAround(x,z,false);changed=true;
    }
    world.edits=next;shared.revision=reply.revision;
    if(changed) {
      if(rules.obstructed(world,pawn)){pawn=rules.spawn(world);vertical=0;}
      refreshChunks(true);
    }
  }

  async function editShared(cell,value) {
    if(sharing)return;
    const active=shared, voxel=rules.index(...cell);
    sharing=true;
    try {
      const reply=await cloud('edit',{world_id:active.id,expected_revision:active.revision,
        voxel,block:world.base[voxel]===value?null:value});
      if(shared!==active || abort.signal.aborted)return;
      loadShared(reply);
      if(reply.conflict)announce('Your friend edited the world. Aim again and retry.');
      else {announce(value?blocks[value].name+' placed.':'Block removed.');sfx.pop();}
    } catch(error){if(shared===active && !abort.signal.aborted)announce(error.message);}
    finally{sharing=false;}
  }

  const cloudPoll=setInterval(async()=>{
    if(!shared || sharing || refreshing || document.hidden)return;
    const active=shared;
    refreshing=true;
    try {
      const reply=await cloud('get',{world_id:active.id,expected_revision:active.revision});
      if(shared===active && !abort.signal.aborted)loadShared(reply);
    } catch(error){
      if(shared===active && !abort.signal.aborted)announce(error.message);
    } finally{refreshing=false;}
  },1400);

  function edit(placing) {
    if (!world) return;
    const target=aim();
    const cell=placing?target?.adjacent:target?.cell;
    if (!cell) { announce('Aim at a block within reach.');return; }
    if (placing && rules.overlap(pawn,...cell)) { announce('Move out of the way to place that block.');return; }
    if(shared){editShared(cell,placing?hotbar:0);return;}
    try {
      if (!rules.set(world,...cell,placing?hotbar:0)) { announce('That block cannot be edited.');return; }
      rebuildAround(cell[0],cell[2]);clearTimeout(saveTimer);saveTimer=setTimeout(save,120);
      announce(placing?blocks[hotbar].name+' placed.':'Block removed.');
      sfx.pop();
    } catch (error) { announce(error.message); }
  }

  function pointerLock() {
    if (!world || !canvas.requestPointerLock) return;
    try { canvas.requestPointerLock()?.catch(()=>announce('Drag the view or use the arrow keys to look around.')); }
    catch { announce('Drag the view or use the arrow keys to look around.'); }
  }

  function switchFlight() {
    flight=!flight; vertical=0;
    $('[data-world-action=flight]').textContent=flight?'Disable flight':'Enable flight';
    announce(flight?'Flight enabled.':'Flight disabled.');
  }

  function gamepad(dt) {
    const pad=Array.from(navigator.getGamepads?.()||[]).find(item=>item?.mapping==='standard');
    const button=index=>pad?.buttons[index]?.value||0;
    const axis=index=>arcadeControllerNav.axis(pad,index);
    const edge=index=>button(index)>.55 && !padBefore[index];
    if (edge(4)) select(hotbar-1);
    else if (edge(5)) select(hotbar+1);
    else if (edge(6)) edit(false);
    else if (edge(7)) edit(true);
    else if (edge(3)) switchFlight();
    else if (edge(9)) { closeWorld(); return null; }
    yaw-=axis(2)*dt*2; pitch=clamp(pitch-axis(3)*dt*1.55,-1.49,1.49);
    padBefore=Array.from(pad?.buttons||[],b=>b.value>.55);
    return {forward:-axis(1),side:axis(0),jump:button(0)>.55,down:button(1)>.55};
  }

  function loop(now) {
    frame=0;
    if (!world || document.hidden) return;
    const dt=last?Math.min(.045,(now-last)/1000):0;
    last=now;
    const p=gamepad(dt);if (!p) return;
    const input=name=>[...holds.values()].includes(name);
    const forward=(keys.has('KeyW')||input('forward')?1:0)-(keys.has('KeyS')||input('back')?1:0) || p.forward;
    const side=(keys.has('KeyD')||input('right')?1:0)-(keys.has('KeyA')||input('left')?1:0) || p.side;
    const jump=keys.has('Space')||input('jump')||p.jump;
    const down=keys.has('ShiftLeft')||keys.has('ShiftRight')||input('down')||p.down;
    yaw+=((keys.has('ArrowLeft')?1:0)-(keys.has('ArrowRight')?1:0))*dt*2.0;
    pitch=clamp(pitch+((keys.has('ArrowUp')?1:0)-(keys.has('ArrowDown')?1:0))*dt*1.6,-1.49,1.49);
    if (flight) vertical=(Number(jump)-Number(down))*5.6;
    else {
      const grounded=rules.obstructed(world,[pawn[0],pawn[1]-.07,pawn[2]]);
      if (grounded && jump && vertical<=0) vertical=5.6;
      else if (grounded && vertical<0) vertical=-.4;
      else vertical=Math.max(-13,vertical-dt*16);
    }
    const pace=(flight?7.4:4.9)*dt/Math.max(1,Math.hypot(forward,side));
    const blocked=rules.move(world,pawn,[
      (Math.cos(yaw)*side-Math.sin(yaw)*forward)*pace,vertical*dt,
      (-Math.sin(yaw)*side-Math.cos(yaw)*forward)*pace
    ]);
    if (blocked[1]) vertical=0;
    refreshChunks();
    camera.position.set(pawn[0],pawn[1]+1.61,pawn[2]);
    camera.rotation.set(pitch,yaw,0,'YXZ');
    const target=aim();
    marker.visible=!!target;
    if (target) marker.position.set(...target.cell.map(coord=>coord+.5));
    renderer.render(scene,camera);
    frame=requestAnimationFrame(loop);
  }

  function exportWorld() {
    save();
    const link=document.createElement('a');
    link.href=URL.createObjectURL(new Blob([JSON.stringify(rules.snapshot(world))],{type:'application/json'}));
    link.download='pocket-arcade-block-world.json';link.click();setTimeout(()=>URL.revokeObjectURL(link.href),500);
  }

  root.addEventListener('submit',event=>{
    if (!event.target.hasAttribute('data-world-create')) return;
    event.preventDefault();
    const fields=new FormData(event.target);
    try {
      const seed=fields.get('seed')===''?Math.floor(Math.random()*2147483647):Number(fields.get('seed'));
      const entry=newRecord({format:1,name:fields.get('name'),biome:fields.get('biome'),seed,edits:[]});
      list();open(entry);event.target.reset();
    } catch (error) { libraryNotice(error.message); }
  },events);
  root.addEventListener('change',async event=>{
    if (event.target===viewDistance) { storeWorld.renderDistance=Number(viewDistance.value);store.save(); }
    if (!event.target.hasAttribute('data-world-import')) return;
    const file=event.target.files[0];
    if (!file) return;
    try {
      if (file.size>160000) throw Error('World files must be under 160 KB.');
      const data=JSON.parse(await file.text());
      if (abort.signal.aborted) return;
      newRecord(data);list();libraryNotice('World imported.');
    } catch (error) { libraryNotice(error instanceof SyntaxError?'Choose a valid Block World file.':error.message); }
    finally { event.target.value=''; }
  },events);
  root.addEventListener('click',event=>{
    const button=event.target.closest('button');
    if (!button) return;
    if (button.dataset.worldBlock) { select(Number(button.dataset.worldBlock));canvas.focus({preventScroll:true});return; }
    const action=button.dataset.worldAction;
    if (action==='open' || action==='delete') {
      const entry=storeWorld.worlds.find(entry=>entry.id===button.dataset.id);
      if (!entry) return;
      if (action==='open') open(entry);
      else if (confirm('Delete this saved world from this device?')) {
        storeWorld.worlds.splice(storeWorld.worlds.indexOf(entry),1);store.save();list();libraryNotice('World deleted.');
      }
    }
    if(action==='share'){
      sharingDraft=storeWorld.worlds.find(entry=>entry.id===button.dataset.id);
      onlineList.open=true;drawCloud();
      if(!multiverse && arcadeOnline.hasSession())cloudAction(fetchCloud);
      onlineList.scrollIntoView({block:'nearest'});
    }
    if(action==='connect')show('online');
    if(action==='refresh-cloud')cloudAction(fetchCloud);
    if(action==='open-cloud')cloudAction(async()=>{
      const reply=await cloud('get',{world_id:button.dataset.id});
      if(!abort.signal.aborted)await open({id:reply.id,data:reply.map},{id:reply.id,revision:reply.revision});
    });
    if(action==='unshare' && confirm('Remove your friend’s access to this world?')){
      cloudAction(async()=>{
        await cloud('unshare',{world_id:button.dataset.id,...(button.dataset.friend?{friend_ref:button.dataset.friend}:{})});
        await fetchCloud();return 'Friend access removed.';
      });
    }
    if (!world) return;
    if (action==='library') closeWorld();
    if (action==='export') exportWorld();
    if (action==='look') pointerLock();
    if (action==='flight') switchFlight();
    if (action==='spawn') { pawn=rules.spawn(world);vertical=0; }
    if (action==='place' || action==='remove') edit(action==='place');
  },events);
  document.addEventListener('keydown',event=>{
    if (!world || event.metaKey || event.altKey || event.ctrlKey || event.target.closest('input,textarea,select')) return;
    if (event.code==='Escape') { keys.clear(); holds.clear();return; }
    if (event.code==='KeyF' && !event.repeat) switchFlight();
    if ((event.code==='KeyE'||event.code==='KeyQ') && !event.repeat) edit(event.code==='KeyE');
    if (/^Digit[1-8]$/.test(event.code)) select(Number(event.code.slice(-1)));
    if (event.code==='KeyR' && !event.repeat) { pawn=rules.spawn(world);vertical=0; }
    if (['KeyW','KeyA','KeyS','KeyD','ShiftLeft','ShiftRight','Space','ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.code)) {
      if (event.code==='Space' && event.target.closest('button,summary')) return;
      event.preventDefault();keys.add(event.code);
    }
  },events);
  document.addEventListener('keyup',event=>keys.delete(event.code),events);
  document.addEventListener('mousemove',event=>{
    if (!world || document.pointerLockElement!==canvas) return;
    yaw-=event.movementX*.0025;pitch=clamp(pitch-event.movementY*.0025,-1.49,1.49);
  },events);
  canvas.addEventListener('contextmenu',event=>event.preventDefault(),events);
  canvas.addEventListener('pointerdown',event=>{
    if (!world) return;
    if (event.pointerType==='mouse' && document.pointerLockElement===canvas) {
      if (event.button===0 || event.button===2) edit(event.button===2);
    } else {
      canvas.setPointerCapture(event.pointerId);
      look={id:event.pointerId,x:event.clientX,y:event.clientY};
    }
  },events);
  canvas.addEventListener('pointermove',event=>{
    if (look?.id!==event.pointerId || document.pointerLockElement===canvas) return;
    yaw-=(event.clientX-look.x)*.005;pitch=clamp(pitch-(event.clientY-look.y)*.005,-1.49,1.49);
    look.x=event.clientX;look.y=event.clientY;
  },events);
  root.addEventListener('pointerdown',event=>{
    const button=event.target.closest('[data-world-hold]');
    if (button && world) { event.preventDefault();button.setPointerCapture(event.pointerId);holds.set(event.pointerId,button.dataset.worldHold); }
  },events);
  for (const type of ['pointerup','pointercancel','lostpointercapture']) root.addEventListener(type,event=>{
    holds.delete(event.pointerId);if (look?.id===event.pointerId) look=null;
  },events);
  document.addEventListener('visibilitychange',()=>{
    keys.clear();holds.clear();
    if (document.hidden) { cancelAnimationFrame(frame);frame=0;save(); }
    else if (world && !frame) { last=0;frame=requestAnimationFrame(loop); }
  },events);
  window.addEventListener('blur',()=>{ keys.clear();holds.clear(); },events);
  list();
  return ()=>{
    abort.abort();clearInterval(cloudPoll);closeWorld();resize?.disconnect();
    marker?.geometry.dispose();marker?.material.dispose();material?.dispose();
    renderer?.dispose();renderer?.forceContextLoss();
  };
}

registerGame({id:'block-world',name:'Block World',icon:'🧊',desc:'3D creative sandbox · saved worlds',order:6.5,localOnly:true,fmt:String,fn:blockWorld});
