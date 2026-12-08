const arcadeOwnerAnalytics = (() => {
  const {escape, rankRpc} = arcadeOnline;
  const columns = {profiles: 'Profiles created', wallets: 'Wallets opened', matches: 'Verified matches',
    gifts: 'Staff gifts', spent: 'Account coins spent'};
  const matchNames = {shootout: 'Hoops Shootout', moto: 'Moto Rush Challenge'};
  const number = new Intl.NumberFormat();
  const day = new Intl.DateTimeFormat(undefined, {month: 'short', day: 'numeric', timeZone: 'UTC'});

  function mount(root) {
    const panel = document.createElement('details');
    panel.className = 'v5-panel arcade-owner-players';
    panel.innerHTML = `<summary>Analytics</summary>
      <label>Reporting window <select><option value="7">Last 7 days</option><option value="14">Last 14 days</option></select></label>
      <button class="btn" type="button">Refresh analytics</button>
      <p>Verified match counts cover Hoops Shootout and Moto Rush Challenge. Days use UTC.</p>
      <p role="status"></p><div data-analytics-results></div>`;
    root.append(panel);
    const range = panel.querySelector('select'), status = panel.querySelector('[role=status]');
    const results = panel.querySelector('[data-analytics-results]');
    let sequence = 0, loaded = false;

    async function load() {
      const request = ++sequence;
      results.replaceChildren();
      status.textContent = 'Loading analytics…';
      try {
        const data = await rankRpc('arcade_v81_owner_analytics', {days: Number(range.value)});
        if (request !== sequence || !panel.isConnected) return;
        results.innerHTML = `<h3>Activity totals</h3>
          <ul>${Object.entries(columns).map(([key, label]) => `<li>${label} <strong>${number.format(data.totals[key])}</strong></li>`).join('')}
            <li>Open bug reports <strong>${number.format(data.open_reports)}</strong></li></ul>
          <h3>Verified matches by game</h3>
          ${data.games.length ? `<ul>${data.games.map(game =>
            `<li>${escape(matchNames[game.game] || game.game)} <strong>${number.format(game.games)}</strong> completed, ${number.format(game.draws)} tied</li>`).join('')}</ul>`
             : '<p>No verified matches in this window.</p>'}
          <div class="arcade-analytics-table" tabindex="0" role="region" aria-label="Daily activity table">
            <table><caption>Daily activity in UTC</caption>
              <thead><tr><th scope="col">Day</th>${Object.values(columns).map(label => `<th scope="col">${label}</th>`).join('')}</tr></thead>
              <tbody>${data.daily.map(row =>
                `<tr><th scope="row"><time datetime="${escape(row.day)}">${day.format(new Date(row.day))}</time></th>
                  ${Object.keys(columns).map(key => `<td>${number.format(row[key])}</td>`).join('')}</tr>`).join('')}
              </tbody>
            </table>
          </div>`;
        loaded = true;
        status.textContent = '';
      } catch (error) {
        if (request === sequence) status.textContent = error.message;
      }
    }

    panel.addEventListener('toggle', () => { if (panel.open && !loaded) load(); });
    range.addEventListener('change', load);
    panel.querySelector('button').addEventListener('click', load);
  }

  return {mount};
})();
