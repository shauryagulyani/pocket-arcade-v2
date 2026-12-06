const arcadeLegacyWallet = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;
  const call = (action, fields = {}) => rpc('arcade_v8_legacy_wallet',{action,...fields});
  const nameOf = id => arcadeWallet.catalogue.find(item => item.id === id)?.name || id;

  function ownerPanel(root) {
    const panel = document.createElement('section');
    panel.className = 'v5-panel legacy-wallet-review';
    panel.innerHTML = `<h2>Legacy wallet review</h2>
      <p>Record a one-time account credit for verified legacy progress. Device-earned coins and purchases remain usable on their original browser. Historical gift totals show what was issued.</p>
      <form data-legacy-lookup>
        <label>Exact username <input name="username" required maxlength="20" autocomplete="off"></label>
        <button class="btn">Look up player</button>
      </form>
      <p class="v5-status" role="status"></p><div data-legacy-player></div>`;
    root.append(panel);
    const status = panel.querySelector('[role=status]');
    const summary = panel.querySelector('[data-legacy-player]');
    let player, busy = false;

    function draw() {
      if (!player) return;
      summary.innerHTML = `<h3>${escape(player.username)}</h3>
        <p>Historical device coin gifts issued: ${player.deviceGiftTotal.toLocaleString()}</p>
        <p>Recorded cosmetic gifts: ${escape(player.recordedItems.map(nameOf).join(', ') || 'None')}</p>
        ${player.reviewed ? `<p>Credit recorded: ${player.coins} coins${player.items.length ? ' · '+escape(player.items.map(nameOf).join(', ')) : ''}.</p>
          <p>Reason: ${escape(player.reason)}</p>` : player.opened ? `<form data-legacy-credit>
          <label>Verified coin credit <input name="coins" required type="number" min="0" max="10000" value="0"></label>
          <label for="legacy-review-items">Verified cosmetics</label><select id="legacy-review-items" name="items" multiple size="4" aria-describedby="legacy-select-help">
            ${arcadeWallet.catalogue.map(item => `<option value="${item.id}">${escape(item.name)}</option>`).join('')}
          </select>
          <p id="legacy-select-help">Select any verified cosmetics, or leave the list empty.</p>
          <label>Evidence and approval reason <textarea name="reason" required minlength="10" maxlength="250"></textarea></label>
          <label><span><input type="checkbox" required> I verified this credit against trusted records.</span></label>
          <button class="btn">Record one-time credit</button>
        </form>` : '<p>This player needs to open their account wallet first.</p>'}`;
    }

    panel.addEventListener('submit',async event => {
      event.preventDefault();
      if (busy) return;
      const data = new FormData(event.target);
      const lookup = event.target.hasAttribute('data-legacy-lookup');
      if (!lookup && (!player || !confirm(`Record this one-time credit for ${player.username}?`))) return;
      busy = true;
      status.textContent = lookup ? 'Looking up player…' : 'Recording credit…';
      try {
        if (lookup) {
          player = null;
          summary.replaceChildren();
          player = await call('inspect',{username:data.get('username').trim()});
        } else {
          player = await call('credit',{username:player.username,details:{
            coins:Number(data.get('coins')),items:data.getAll('items'),reason:data.get('reason').trim()
          }});
        }
        draw();
        status.textContent = lookup ? '' : 'Credit recorded.';
      } catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    });
  }

  async function receipt(root) {
    try {
      const result = await call('receipt');
      if (result.reviewed) {
        root.hidden = false;
        root.textContent = [
          'Verified legacy credit', result.coins.toLocaleString()+' account coins', ...result.items.map(nameOf)
        ].join(' · ');
      }
    } catch { /* The legacy review endpoint may not be installed yet. */ }
  }

  return {ownerPanel,receipt};
})();
