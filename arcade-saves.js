const arcadeSaves = (() => {
  const maxFileSize = 65536;
  const record = value => value && typeof value === 'object' && !Array.isArray(value);
  const integer = (value, min, max) => Number.isSafeInteger(value) && value >= min && value <= max;
  const tile = value => integer(value,2,131072) && (value & (value - 1)) === 0;
  const entries = (value, valid) => Object.fromEntries(record(value) ? Object.entries(value).filter(valid) : []);
  const stars = value => entries(value, ([key, count]) => /^(?:[0-9]|1[01])$/.test(key) && integer(count,1,3));
  const treasureCounts = value => entries(value, ([key, count]) =>
    /^(?:gold[0-4]|(?:car|gear|music|art)[0-3]|gizmo[0-4])$/.test(key) && integer(count,1,1000000000));

  function selectGames(source) {
    const games = {};
    if (integer(source.motoLevel,1,10)) games.motoLevel = source.motoLevel;
    const board = source.g2048;
    if (record(board) && Array.isArray(board.grid) && board.grid.length === 4 &&
      board.grid.every(row => Array.isArray(row) && row.length === 4 && row.every(value => value === 0 || tile(value))) &&
      board.grid.some(row => row.some(Boolean)) && integer(board.score,0,1000000000) && board.score % 4 === 0) {
      games.g2048 = {grid:board.grid.map(row => [...row]), score:board.score,
        rewardedTile:tile(board.rewardedTile) ? board.rewardedTile : Math.max(128,...board.grid.flat())};
    }
    const parking = source.parkingmaster;
    if (record(parking) && integer(parking.unlocked,0,11)) {
      games.parkingmaster = {unlocked:parking.unlocked, stars:stars(parking.stars)};
    }
    const practice = source['pirate-practice'];
    if (record(practice) && integer(practice.opens,0,1000000000)) {
      games['pirate-practice'] = {
        opens:practice.opens, counts:treasureCounts(practice.counts), week:integer(practice.week,0,3) ? practice.week : 0,
        animations:practice.animations !== false, popups:practice.popups !== false, events:practice.events !== false
      };
    }
    return games;
  }

  function snapshot() {
    return {format:1, games:selectGames(store.d.saves)};
  }

  function mergeCounts(current, previous) {
    const result = {...current};
    for (const [id,count] of Object.entries(previous)) result[id] = Math.max(count,result[id] || 0);
    return result;
  }

  function restore(payload) {
    if (!record(payload) || payload.format !== 1 || !record(payload.games)) throw Error('Choose a Pocket Arcade save file.');
    const games = selectGames(payload.games);
    if (!Object.keys(games).length) throw Error('This backup contains no supported game saves.');
    const local = store.d.saves;
    if (games.motoLevel) local.motoLevel = Math.max(local.motoLevel || 1,games.motoLevel);
    if (games.g2048) local.g2048 = {...games.g2048, restored:true};
    if (games.parkingmaster) {
      const parking = local.parkingmaster || {};
      local.parkingmaster = {
        unlocked:Math.max(parking.unlocked || 0,games.parkingmaster.unlocked),
        stars:mergeCounts(stars(parking.stars),games.parkingmaster.stars),
        rankedStars:stars(parking.rankedStars || parking.stars)
      };
    }
    if (games['pirate-practice']) {
      const practice = local['pirate-practice'] || {};
      const incoming = games['pirate-practice'];
      local['pirate-practice'] = {
        ...practice, ...incoming, opens:Math.max(practice.opens || 0,incoming.opens),
        counts:{...mergeCounts(treasureCounts(practice.counts),incoming.counts), ...(practice.counts?.token ? {token:practice.counts.token} : {})},
        restored:true
      };
    }
    store.save();
  }

  function exportFile() {
    const data = snapshot();
    if (!Object.keys(data.games).length) throw Error('Play a game with saved progress first.');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}));
    link.download = 'pocket-arcade-save.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href),500);
  }

  function render(root) {
    let remote = null, busy = false;
    root.innerHTML = `<p>Back up your 2048 board, Moto Rush levels, parking progress and Pirate Practice collection.
      Gameplay records and account benefits stay separate from save files.</p>
      <div class="v5-actions"><button class="btn" data-save="export">Export save file</button>
        <label>Import save file <input type="file" accept="application/json,.json" data-save-file></label></div>
      <div class="v5-actions">
        <button class="btn" data-save="put" disabled>Back up to cloud</button>
        <button class="btn" data-save="restore" disabled>Restore cloud backup</button>
        <button class="btn" data-save="${arcadeOnline.hasSession() ? 'get' : 'profile'}">${arcadeOnline.hasSession() ? 'Refresh cloud backup' : 'Connect an online profile'}</button>
      </div><p data-save-details></p><p role="status" class="v5-status"></p>`;

    const status = root.querySelector('[role=status]');
    const announce = message => { status.textContent = message; };
    const put = root.querySelector('[data-save=put]');
    const restoreButton = root.querySelector('[data-save=restore]');

    function controls() {
      put.disabled = busy || !remote;
      restoreButton.disabled = busy || !remote?.payload;
      root.querySelector('[data-save=get]')?.toggleAttribute('disabled',busy);
      root.querySelector('[data-save-details]').textContent = remote?.updatedAt
        ? 'Last cloud backup ' + new Date(remote.updatedAt).toLocaleString() : remote ? 'No cloud backup yet.' : '';
    }

    async function sync(action) {
      if (busy) return;
      busy = true;
      controls();
      announce(action === 'put' ? 'Saving backup…' : 'Checking cloud backup…');
      try {
        const payload = action === 'put' ? snapshot() : null;
        if (payload && !Object.keys(payload.games).length) throw Error('Play a game with saved progress first.');
        remote = await arcadeOnline.rankRpc('arcade_v7_save', action === 'put'
          ? {action,payload,expected_revision:remote.revision} : {action});
        announce(action === 'put' ? 'Cloud backup saved.' : '');
      } catch (error) { announce(error.message); }
      finally { busy = false; controls(); }
    }

    function importBackup(payload) {
      if (!confirm('Restore this backup? It may replace your current 2048 board.')) return;
      restore(payload);
      announce('Game progress restored.');
    }

    root.addEventListener('click', event => {
      const action = event.target.closest('button')?.dataset.save;
      if (!action) return;
      if (action === 'profile') return show('online');
      if (action === 'get' || action === 'put') return sync(action);
      try {
        if (action === 'export') exportFile();
        if (action === 'restore') importBackup(remote.payload);
      } catch (error) { announce(error.message); }
    });
    root.querySelector('[data-save-file]').addEventListener('change',async event => {
      const file = event.target.files[0];
      if (!file) return;
      try {
        if (file.size > maxFileSize) throw Error('Save file is too large.');
        let payload;
        try { payload = JSON.parse(await file.text()); }
        catch { throw Error('This save file is damaged or uses an unsupported format.'); }
        if (root.isConnected) importBackup(payload);
      } catch (error) { announce(error.message); }
      finally { event.target.value = ''; }
    });
    if (arcadeOnline.hasSession()) sync('get');
  }

  function offline() {
    const notice = document.getElementById('arcade-offline');
    let installed = Boolean(navigator.serviceWorker?.controller);
    function connection() {
      notice.hidden = navigator.onLine;
      notice.textContent = installed ? 'You’re offline. Single-player games are available.'
        : 'You’re offline. Visit online first to download the single-player games.';
    }
    window.addEventListener('online',connection);
    window.addEventListener('offline',connection);
    if ('serviceWorker' in navigator) {
      window.addEventListener('load',() => {
        navigator.serviceWorker.register('arcade-offline.js').then(() => navigator.serviceWorker.ready)
          .then(() => { installed = true; connection(); }).catch(() => {});
      },{once:true});
    }
    connection();
  }

  return {render, offline};
})();
