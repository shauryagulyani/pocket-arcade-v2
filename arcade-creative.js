const arcadeCreative = (() => {
  const {escape,rankRpc} = arcadeOnline;
  const {width,height,create,validate} = arcadeGolfMaps;
  const tools = {grass:'Grass',wall:'Wall',sand:'Sand',water:'Water',east:'Ramp east',south:'Ramp south',
    west:'Ramp west',north:'Ramp north',tee:'Tee',cup:'Cup'};
  const symbols = {grass:'',wall:'',sand:'',water:'',east:'→',south:'↓',west:'←',north:'↑',tee:'●',cup:'⚑'};
  let session = null;

  function render(root) {
    const library = store.d.creativeMaps ||= [];
    let mapId, draft, selected, brush, undo, redo;
    let copied = null, notice = '';
    let shares = null, sharing = false;
    const abort = new AbortController();
    const events = {signal:abort.signal};
    root.innerHTML = `<section class="arcade-creative">
      <div class="v5-sectionhero"><h2>Mini Golf Workshop</h2><p>Design, test and keep your own holes on this device.</p></div>
      <div class="creative-columns">
        <section class="v5-panel"><h3>My maps</h3><div data-creative-library></div>
          <button class="btn" data-creative="new">Create new map</button>
          <label>Import map <input type="file" accept=".json,application/json" data-creative-import></label>
          <details class="creative-sharing"><summary>Friends’ shared maps</summary>
            <p data-share-status role="status"></p><div data-share-content></div>
          </details>
        </section>
        <section class="v5-panel creative-editor">
          <label>Map name <input data-map-field="name" maxlength="50"></label>
          <label>Description <input data-map-field="description" maxlength="200"></label>
          <label>Environment <select data-map-field="environment">${arcadeGolfMaps.environments.map(biome=>
            `<option value="${biome}">${biome[0].toUpperCase()+biome.slice(1)}</option>`).join('')}</select></label>
          <div class="creative-tools" aria-label="Map tools">${Object.entries(tools).map(([value,label])=>
            `<button class="btn" data-brush="${value}" aria-pressed="false">${label}</button>`).join('')}</div>
          <div class="creative-board" aria-label="Golf map editing grid"></div>
          <div class="v5-actions">
            <button class="btn" data-creative="undo">Undo</button><button class="btn" data-creative="redo">Redo</button>
            <button class="btn" data-creative="copy">Copy tile</button><button class="btn" data-creative="paste">Paste tile</button>
            <button class="btn" data-creative="delete">Clear tile</button>
          </div>
          <div class="v5-actions creative-file-actions">
            <button class="btn big" data-creative="test">Test map</button><button class="btn" data-creative="save">Save draft</button>
            <button class="btn" data-creative="export">Export map</button>
          </div>
          <p class="v5-status" role="status"></p>
        </section>
      </div>
    </section>`;
    const panel = root.querySelector('.arcade-creative');
    const board = root.querySelector('.creative-board');
    const status = panel.querySelector('.creative-editor [role=status]');
    const sharingPanel = panel.querySelector('.creative-sharing');
    const shareStatus = panel.querySelector('[data-share-status]');
    const shareContent = panel.querySelector('[data-share-content]');
    const shareRpc = (action,fields = {}) => rankRpc('arcade_v8_shared_golf_maps',{action,...fields},abort.signal);

    function drawShares() {
      if (!sharingPanel.open) return;
      if (!arcadeOnline.hasSession()) {
        shareContent.innerHTML = '<button class="btn" data-share="connect">Connect an account</button>';
        return;
      }
      const saved = library.find(record=>record.id===mapId);
      const chosenFriend = shareContent.querySelector('select')?.value;
      shareContent.innerHTML = `<button class="btn" data-share="refresh" ${sharing?'disabled':''}>Refresh shared maps</button>
        ${shares ? `${saved && shares.friends.length ? `<form data-share-form>
          <p>Send the saved version of <strong>${escape(saved.map.name)}</strong>.</p>
          <label>Friend <select name="friend" required>
            <option value="">Choose a friend</option>${shares.friends.map(friend=>`<option value="${escape(friend.reference)}"
              ${friend.reference===chosenFriend?'selected':''}>${escape(friend.username)}</option>`).join('')}
          </select></label><button class="btn" ${sharing?'disabled':''}>Share saved map</button>
        </form>` : `<p>${saved?'Add a friend to share a map.':'Save a map to share it with a friend.'}</p>`}
        ${shares.maps.length ? shares.maps.map(map=>`<article class="creative-map-row creative-share-row">
          <strong>${escape(map.name)}</strong><small>${map.sent?'Shared with':'Shared by'} ${escape(map.username)}</small>
          ${map.description?`<p>${escape(map.description)}</p>`:''}
          <button class="btn" data-share="play" data-id="${escape(map.id)}" ${sharing?'disabled':''}>Play</button>
          <button class="btn" data-share="remove" data-id="${escape(map.id)}" ${sharing?'disabled':''}>${map.sent?'Stop sharing':'Remove'}</button>
        </article>`).join('') : '<p>No shared maps yet.</p>'}` : ''}`;
    }

    async function runShare(task) {
      if (sharing || abort.signal.aborted) return;
      sharing = true;
      shareStatus.textContent = 'Working…';
      drawShares();
      try { shareStatus.textContent = await task() || ''; }
      catch (error) { shareStatus.textContent = error.message; }
      finally { sharing = false; if (!abort.signal.aborted) drawShares(); }
    }

    async function loadShares() {
      shares = await shareRpc('list');
    }

    function load(data = create(), id = null) {
      mapId = id;
      draft = {...data,cells:[...data.cells]};
      selected = width*4+1;
      brush = 'wall';
      undo = [];
      redo = [];
      for (const field of panel.querySelectorAll('[data-map-field]')) field.value = draft[field.dataset.mapField];
      draw();
      drawShares();
    }

    function draw() {
      const focused = board.contains(document.activeElement);
      board.innerHTML = draft.cells.map((tile,index)=>`<button data-tile="${tile}" data-cell="${index}"
        aria-label="Column ${index%width+1}, row ${Math.floor(index/width)+1}, ${tools[tile]}"
        aria-current="${index===selected}" tabindex="${index===selected?0:-1}">${symbols[tile]}</button>`).join('');
      if (focused) board.children[selected].focus({preventScroll:true});
      panel.querySelectorAll('[data-brush]').forEach(button=>button.setAttribute('aria-pressed',button.dataset.brush===brush));
      panel.querySelector('[data-creative=undo]').disabled = !undo.length;
      panel.querySelector('[data-creative=redo]').disabled = !redo.length;
      panel.querySelector('[data-creative=paste]').disabled = !copied;
      const records = panel.querySelector('[data-creative-library]');
      records.innerHTML = library.length ? library.map(record=>`<div class="creative-map-row">
        <button class="btn" data-map-id="${escape(record.id)}" ${record.id===mapId?'aria-current="true"':''}>${escape(record.map.name)}</button>
        ${record.id===mapId && record.versions.length ? `<label>Version history <select data-map-version>
          <option value="">Current</option>${record.versions.map((version,index)=>
            `<option value="${index}">${new Date(version.savedAt).toLocaleString()}</option>`).join('')}
        </select></label>` : ''}</div>`).join('') : '<p>No saved maps yet.</p>';
      status.textContent = notice;
    }

    function paint(tile) {
      if (draft.cells[selected]===tile) return;
      undo.push([...draft.cells]);
      if (undo.length>50) undo.shift();
      redo = [];
      if (tile==='tee' || tile==='cup') {
        const prior = draft.cells.indexOf(tile);
        if (prior!==-1) draft.cells[prior] = 'grass';
      }
      draft.cells[selected] = tile;
    }

    function save(map) {
      const existing = library.find(record=>record.id===mapId);
      if (existing) {
        if (JSON.stringify(existing.map)!==JSON.stringify(map)) {
          existing.versions.unshift({map:existing.map,savedAt:existing.savedAt});
          existing.versions.splice(5);
        }
        existing.map = map;
        existing.savedAt = Date.now();
      } else {
        if (library.length>=16) throw Error('This device can keep up to 16 maps.');
        mapId = crypto.randomUUID();
        library.push({id:mapId,map,savedAt:Date.now(),versions:[]});
      }
      store.save();
      notice = 'Draft saved on this device.';
      drawShares();
    }

    function exportMap(map) {
      const link = document.createElement('a');
      link.href = URL.createObjectURL(new Blob([JSON.stringify(map,null,2)],{type:'application/json'}));
      link.download = 'pocket-arcade-golf-map.json';
      link.click();
      setTimeout(()=>URL.revokeObjectURL(link.href),500);
      notice = 'Map exported.';
    }

    panel.addEventListener('click',event=>{
      const button = event.target.closest('button');
      if (!button || button.closest('.creative-sharing')) return;
      const action = button.dataset.creative;
      notice = '';
      try {
        if (button.dataset.brush) { brush = button.dataset.brush; }
        if (button.dataset.cell!==undefined) { selected = Number(button.dataset.cell); paint(brush); }
        if (button.dataset.mapId) {
          const entry = library.find(record=>record.id===button.dataset.mapId);
          load(entry.map,entry.id);
          return;
        }
        if (action==='new') { load(); return; }
        if (action==='copy') { copied = draft.cells[selected]; notice = 'Tile copied.'; }
        if (action==='paste') paint(copied);
        if (action==='delete') paint('grass');
        if (action==='undo' && undo.length) { redo.push(draft.cells); draft.cells = undo.pop(); }
        if (action==='redo' && redo.length) { undo.push(draft.cells); draft.cells = redo.pop(); }
        if (action==='save') save(validate(draft));
        if (action==='export') exportMap(validate(draft));
        if (action==='test') {
          const map = validate(draft);
          session = {map,draftId:mapId};
          show('golf-courses',{customGolf:map});
          return;
        }
      } catch (error) { notice = error.message; }
      draw();
    },events);

    sharingPanel.addEventListener('toggle',()=>{
      if (!sharingPanel.open) return;
      drawShares();
      if (!shares && arcadeOnline.hasSession()) runShare(loadShares);
    },events);
    sharingPanel.addEventListener('submit',event=>{
      if (!event.target.matches('[data-share-form]')) return;
      event.preventDefault();
      const friend = event.target.elements.friend.value;
      const saved = library.find(record=>record.id===mapId);
      if (!friend || !saved) return;
      runShare(async()=>{
        await shareRpc('share',{reference:friend,source_id:saved.id,layout:validate(saved.map)});
        await loadShares();
        return 'Saved map shared.';
      });
    },events);
    sharingPanel.addEventListener('click',event=>{
      const button = event.target.closest('button[data-share]');
      if (!button) return;
      const action = button.dataset.share;
      if (action==='connect') { show('online'); return; }
      if (action==='refresh') { runShare(loadShares); return; }
      const reference = button.dataset.id;
      runShare(async()=>{
        const result = await shareRpc(action,{reference});
        if (abort.signal.aborted) return;
        if (action==='play') {
          session = {map:draft,draftId:mapId};
          show('golf-courses',{customGolf:validate(result)});
          return;
        }
        await loadShares();
        return 'Share removed.';
      });
    },events);

    panel.addEventListener('input',event=>{
      const field = event.target.dataset.mapField;
      if (field) draft[field] = event.target.value;
    },events);
    panel.addEventListener('change',async event=>{
      const field = event.target;
      if (field.matches('[data-map-version]') && field.value !== '') {
        const entry = library.find(record=>record.id===mapId);
        load(entry.versions[Number(field.value)].map,mapId);
        notice = 'Earlier version loaded in the editor.';
        draw();
      }
      const file = field.matches('[data-creative-import]') && field.files[0];
      if (!file) return;
      try {
        if (file.size>20000) throw Error('Map files must be smaller than 20 KB.');
        const map = validate(JSON.parse(await file.text()));
        if (!panel.isConnected) return;
        load(map);
        notice = 'Map imported. Test it or save a draft.';
      } catch (error) { notice = error instanceof SyntaxError ? 'The map file is not valid JSON.' : error.message; }
      field.value = '';
      if (panel.isConnected) draw();
    },events);
    board.addEventListener('keydown',event=>{
      const x = selected%width, y = Math.floor(selected/width);
      const offsets = {
        ArrowLeft:x>0?-1:0, ArrowRight:x<width-1?1:0,
        ArrowUp:y>0?-width:0, ArrowDown:y<height-1?width:0
      };
      if (!Object.hasOwn(offsets,event.key)) return;
      event.preventDefault();
      selected += offsets[event.key];
      draw();
    },events);
    load(session?.map || library[0]?.map,session?.draftId || library[0]?.id);
    session = null;
    return () => abort.abort();
  }
  return {render};
})();
