const arcadeLibrary = (() => {
  const {escape, publicRpc, rankRpc} = arcadeOnline;
  const categories = ['Arcade', 'Racing', 'Sports', 'Puzzle', 'Building', 'Adventure'];
  let state = {games: {}, maintenance: null};
  let pending;

  function apply(next) {
    if (JSON.stringify(next) === JSON.stringify(state)) return;
    state = next;
    const banner = document.getElementById('arcade-maintenance');
    banner.hidden = !state.maintenance?.active;
    banner.textContent = state.maintenance?.active ? state.maintenance.message : '';
    if (document.body.dataset.view === 'menu') arcadeHome.render(document.getElementById('app'), {preserveSearch: true});
  }

  function refresh() {
    if (!arcadeOnline.ready) return Promise.resolve();
    if (!pending) {
      pending = publicRpc('arcade_v81_library', {}).then(apply)
        .finally(() => { pending = null; });
    }
    return pending;
  }

  function mount(root) {
    const panel = document.createElement('details');
    panel.className = 'v5-panel arcade-owner-players';
    panel.innerHTML = `<summary>Game library and maintenance</summary>
      <h3>Game manager</h3>
      <label>Game <select data-library-game>${GAMES.map(game => `<option value="${game.id}">${escape(game.name)}</option>`).join('')}</select></label>
      <form data-library-editor>
        <label>Display title <input name="title" minlength="2" maxlength="50" placeholder="Original title"></label>
        <label>Description <textarea name="description" minlength="2" maxlength="180" placeholder="Original description"></textarea></label>
        <label>Category <select name="category"><option value="">Original category</option>${categories.map(category => `<option>${category}</option>`).join('')}</select></label>
        <label>Artwork <select name="artwork"><option value="default">Original artwork</option><option value="icon">Game icon</option></select></label>
        <label>Availability <select name="visibility"><option value="listed">Listed</option><option value="unlisted">Unlisted</option><option value="paused">Paused in Play</option></select></label>
        <label><input type="checkbox" name="featured"> Feature on Play</label>
        <label><input type="checkbox" name="is_new"> Add to New releases</label>
        <button class="btn" type="submit">Save game settings</button>
      </form>
      <h3>Online maintenance</h3>
      <p>Pause account operations covered by the maintenance switch. Local games stay available.</p>
      <form data-library-maintenance>
        <label><input type="checkbox" name="active"> Enable online maintenance</label>
        <label>Player message <input name="message" required minlength="3" maxlength="160"></label>
        <button class="btn" type="submit">Save maintenance settings</button>
      </form>
      <button class="btn" type="button" data-library-refresh>Reload settings</button>
      <p role="status"></p>`;
    root.append(panel);
    const picker = panel.querySelector('[data-library-game]');
    const form = panel.querySelector('[data-library-editor]');
    const maintenance = panel.querySelector('[data-library-maintenance]');
    const status = panel.querySelector('[role=status]');
    let gameRevision = 0, maintenanceRevision = 0, loaded = false;

    function renderGame() {
      const settings = state.games[picker.value] || {};
      gameRevision = settings.revision || 0;
      for (const [key, fallback] of Object.entries({title:'', description:'', category:'', artwork:'default', visibility:'listed'})) {
        form.elements[key].value = settings[key] || fallback;
      }
      form.elements.featured.checked = !!settings.featured;
      form.elements.is_new.checked = !!settings.is_new;
    }

    function renderSettings() {
      renderGame();
      const settings = state.maintenance;
      maintenanceRevision = settings?.revision || 0;
      maintenance.elements.active.checked = !!settings?.active;
      maintenance.elements.message.value = settings?.message || 'Pocket Arcade online is temporarily in maintenance.';
    }

    async function run(task, success) {
      panel.querySelectorAll('button').forEach(button => { button.disabled = true; });
      status.textContent = 'Working…';
      try {
        await task();
        renderSettings();
        loaded = true;
        status.textContent = success;
      } catch (error) {
        status.textContent = error.message;
      } finally {
        panel.querySelectorAll('button').forEach(button => { button.disabled = false; });
      }
    }

    const reload = () => run(refresh, 'Settings loaded.');
    const save = async (action, fields, revision) => {
      if (pending) await pending.catch(() => {});
      apply(await rankRpc('arcade_v81_manage_library', {action, fields, expected_revision: revision}));
    };
    picker.addEventListener('change', renderGame);
    panel.addEventListener('toggle', () => { if (panel.open && !loaded) reload(); });
    panel.querySelector('[data-library-refresh]').addEventListener('click', reload);
    form.addEventListener('submit', event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      fields.game = picker.value;
      fields.featured = form.elements.featured.checked;
      fields.is_new = form.elements.is_new.checked;
      run(() => save('game', fields, gameRevision), 'Game settings saved.');
    });
    maintenance.addEventListener('submit', event => {
      event.preventDefault();
      const {active, message} = maintenance.elements;
      if (active.checked && !state.maintenance?.active && !confirm('Enable online maintenance?')) return;
      run(() => save('maintenance', {active: active.checked, message: message.value}, maintenanceRevision), 'Maintenance settings saved.');
    });
    renderSettings();
  }

  return {mount, refresh, game: id => state.games[id]};
})();
