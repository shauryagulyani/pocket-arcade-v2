const arcadeInstall = (() => {
  const serviceWorker = navigator.serviceWorker;
  let registration, promptEvent, downloaded = false, applying = false;
  let busy = false, note = '';
  let installerSettings = null;
  const standaloneMode = matchMedia('(display-mode: standalone)');

  function standalone() {
    return standaloneMode.matches || !!navigator.standalone;
  }

  function updateUI() {
    const notice = document.getElementById('arcade-offline');
    notice.hidden = navigator.onLine;
    notice.textContent = downloaded ? 'Offline. Downloaded single-player games are available.'
      : 'Offline downloads are unavailable. Reconnect to download the games.';
    const refresh = document.getElementById('arcade-update');
    refresh.hidden = !registration?.waiting;
    refresh.disabled = applying;
    if (!installerSettings?.isConnected) return;
    installerSettings.querySelector('[data-install=prompt]').hidden = !promptEvent || standalone();
    installerSettings.querySelector('[data-install=download]').disabled = busy || !navigator.onLine || !registration?.active || downloaded;
    installerSettings.querySelector('[data-install=remove]').disabled = busy || !registration?.active || !downloaded;
    installerSettings.querySelector('[data-install-status]').textContent = note ||
      (downloaded ? 'Offline games downloaded.' : 'Offline games require a download.');
  }

  function command(action) {
    const worker = registration?.active;
    if (!worker) return Promise.resolve(false);
    return new Promise((resolve,reject) => {
      const channel = new MessageChannel();
      const timeout = setTimeout(() => {
        channel.port1.close();
        reject(Error('Offline storage did not respond. Try again.'));
      },20000);
      channel.port1.onmessage = event => {
        clearTimeout(timeout);
        channel.port1.close();
        if (event.data.ok) resolve(event.data.downloaded);
        else reject(Error('Offline storage could not be updated.'));
      };
      worker.postMessage({action},[channel.port2]);
    });
  }

  async function check() {
    try { downloaded = await command('status'); }
    catch { /* Keep the last confirmed status while the worker is unavailable. */ }
    updateUI();
  }

  async function manage(action) {
    if (busy) return;
    busy = true;
    note = action==='download'?'Downloading games…':'Removing offline downloads…';
    updateUI();
    try {
      downloaded = await command(action);
      note = '';
    } catch (error) { note = error.message; }
    finally { busy = false; updateUI(); }
  }

  function render(root) {
    installerSettings = root;
    root.innerHTML = `<h3>Install and offline play</h3>
      <p>On Windows or Android, use Install app in the browser menu when available. On iPhone and iPad, open Safari, tap Share, then Add to Home Screen.</p>
      <div class="v5-actions"><button class="btn" data-install="prompt" hidden>Install Pocket Arcade</button>
        <button class="btn" data-install="download">Download offline games</button><button class="btn" data-install="remove">Remove offline downloads</button></div>
      <p class="v5-status" role="status" data-install-status></p>`;
    root.addEventListener('click',async event=>{
      const action = event.target.closest('[data-install]')?.dataset.install;
      if (action==='prompt' && promptEvent) {
        const install = promptEvent;
        promptEvent = null;
        updateUI();
        try { await install.prompt(); }
        catch { note = 'Use your browser menu to install the arcade.'; updateUI(); }
      }
      if (action==='download' || action==='remove') manage(action);
    });
    updateUI();
  }

  async function register() {
    try {
      registration = await serviceWorker.register('arcade-offline.js');
      function watch(worker) {
        worker?.addEventListener('statechange',() => {
          if (worker.state === 'installed') updateUI();
        });
      }
      watch(registration.installing);
      registration.addEventListener('updatefound',()=>watch(registration.installing));
      await serviceWorker.ready;
      await check();
    } catch { note = 'This browser could not set up offline storage.'; updateUI(); }
  }

  function mount() {
    window.addEventListener('beforeinstallprompt',event=>{
      event.preventDefault();
      promptEvent = event;
      updateUI();
    });
    window.addEventListener('appinstalled',()=>{ promptEvent=null; updateUI(); });
    window.addEventListener('online',check);
    window.addEventListener('offline',updateUI);
    document.getElementById('arcade-update').onclick = () => {
      if (!registration?.waiting || applying) return;
      if (GAMES.some(game=>game.id===document.body.dataset.view) && !confirm('Reload and leave the current game?')) return;
      applying = true;
      updateUI();
      registration.waiting.postMessage({action:'activate'});
    };
    serviceWorker?.addEventListener('controllerchange',()=>{
      if (applying) location.reload();
      else check();
    });
    if (serviceWorker) {
      if (document.readyState==='complete') register();
      else window.addEventListener('load',register,{once:true});
    }
    updateUI();
  }
  return {mount,render};
})();
