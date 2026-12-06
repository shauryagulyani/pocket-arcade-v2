const arcadeRematch = (() => {
  const markup = `<section class="mp-panel" data-rematch-panel hidden>
    <h3>Play again</h3><p role="status"></p>
    <div class="mp-actions"><button class="btn big" data-rematch="ready">Rematch</button>
      <button class="btn" data-rematch="cancel" hidden>Withdraw rematch</button>
      <button class="btn big" data-rematch="open" hidden>Open rematch lobby</button>
      <button class="btn" data-rematch="rooms">Return to room browser</button></div>
  </section>`;

  function mount(panel,lobbyId) {
    const controller = new AbortController();
    const status = panel.querySelector('[role=status]');
    const readyButton = panel.querySelector('[data-rematch=ready]');
    const cancelButton = panel.querySelector('[data-rematch=cancel]');
    const openButton = panel.querySelector('[data-rematch=open]');
    let busy = false;

    async function update(action) {
      if (panel.hidden || busy || controller.signal.aborted) return;
      busy = true;
      try {
        const state = await arcadeOnline.rankRpc('arcade_v8_rematch',{action,lobby_id:lobbyId},controller.signal);
        if (controller.signal.aborted) return;
        if (state.room) { show('multiplayer',state.room); return; }
        readyButton.hidden = state.you || state.created;
        readyButton.textContent = state.opponent ? 'Accept rematch' : 'Rematch';
        cancelButton.hidden = !state.you || state.created;
        openButton.hidden = !state.created;
        status.textContent = state.created ? 'Both players accepted. Open the lobby and ready up.'
          : state.you ? 'Waiting for your opponent to accept.'
            : state.opponent ? 'Your opponent requested a rematch.' : '';
      } catch (error) {
        if (!controller.signal.aborted && action!=='get') status.textContent = error.message;
      } finally { busy = false; }
    }

    panel.addEventListener('click',event=>{
      const action = event.target.closest('[data-rematch]')?.dataset.rematch;
      if (action==='rooms') show('multiplayer');
      else if (action) update(action);
    },{signal:controller.signal});

    const timer = setInterval(()=>{ if (!document.hidden) update('get'); },2500);
    return {
      show(eligible) {
        const before = panel.hidden;
        panel.hidden = !lobbyId || !eligible;
        if (before && !panel.hidden) update('get');
      },
      dispose() { clearInterval(timer); controller.abort(); }
    };
  }

  return {markup,mount};
})();
