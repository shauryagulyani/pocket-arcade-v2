const arcadeEvents = (() => {
  const {escape, publicRpc, rankRpc} = arcadeOnline;
  const date = value => new Intl.DateTimeFormat(undefined, {dateStyle: 'medium', timeStyle: 'short'}).format(new Date(value));
  const localDate = value => {
    const time = new Date(value);
    return new Date(time.getTime() - time.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
  };

  const rendered = new WeakMap();
  let pending;

  async function showPublic(root) {
    if (!root || !arcadeOnline.ready) return;
    try {
      if (!pending) pending = publicRpc('arcade_v81_events', {}).finally(() => { pending = null; });
      const events = await pending;
      if (!root.isConnected) return;
      const markup = !events.length ? '' : `<section class="arcade-shelf" aria-labelledby="arcade-events-title">
        <div class="arcade-section-head"><h2 id="arcade-events-title">Arcade events</h2></div>
        <div class="arcade-game-grid">${events.map(event => {
          const live = Date.now() >= new Date(event.starts_at).getTime();
          const game = GAMES.find(entry => entry.id === event.game);
          const status = game && arcadeLibrary.game(game.id);
          const playable = game && !['unlisted','paused'].includes(status?.visibility)
            && !(store.d.settings.hiddenGames || []).includes(game.id);
          return `<article class="v5-panel">
            <strong>${live ? 'Live now' : 'Upcoming'}</strong>
            <h3>${escape(event.title)}</h3><p>${escape(event.description)}</p>
            <p>${live ? 'Ends' : 'Starts'} <time datetime="${escape(live ? event.ends_at : event.starts_at)}">${date(live ? event.ends_at : event.starts_at)}</time></p>
            ${live && playable ? `<button class="btn" data-play="${game.id}">Play ${escape(status?.title || game.name)}</button>` : ''}
          </article>`;
        }).join('')}</div></section>`;
      if (rendered.get(root) !== markup) {
        root.innerHTML = markup;
        rendered.set(root, markup);
      }
    } catch (_) {}
  }

  function mount(root) {
    const panel = document.createElement('details');
    panel.className = 'v5-panel arcade-owner-players';
    panel.innerHTML = `<summary>Event manager</summary>
      <label>Show events <select data-event-scope><option value="current">Scheduled and drafts</option><option value="archive">Past and archived</option></select></label>
      <button class="btn" type="button" data-event-new>New event</button>
      <div data-event-list></div>
      <button class="btn" type="button" data-event-older hidden>Load older events</button>
      <form class="arcade-event-editor" hidden>
        <label>Event title <input name="title" required minlength="3" maxlength="72"></label>
        <label>Event description <textarea name="description" required minlength="3" maxlength="320"></textarea></label>
        <label>Linked game <select name="game"><option value="">No linked game</option>${GAMES.map(game =>
          `<option value="${game.id}">${escape(game.name)}</option>`).join('')}</select></label>
        <label>Starts (local time) <input type="datetime-local" name="starts_at" required></label>
        <label>Ends (local time) <input type="datetime-local" name="ends_at" required></label>
        <label>Event status <select name="state"><option value="draft">Draft</option><option value="scheduled">Scheduled</option><option value="archived">Archived</option></select></label>
        <button class="btn" type="submit">Save event</button>
      </form>
      <p role="status"></p>`;
    root.append(panel);
    const scope = panel.querySelector('[data-event-scope]'), older = panel.querySelector('[data-event-older]');
    const list = panel.querySelector('[data-event-list]'), status = panel.querySelector('[role=status]');
    const form = panel.querySelector('form'), save = form.querySelector('button');
    const create = panel.querySelector('[data-event-new]');
    let rows = [], current = null, sequence = 0, loaded = false;

    function edit(event) {
      current = event;
      const start = new Date();
      start.setMinutes(start.getMinutes() + 10);
      const defaults = {title: '', description: '', game: '', starts_at: start.toISOString(),
        ends_at: new Date(start.getTime() + 86400000).toISOString(), state: 'draft'};
      for (const [key, value] of Object.entries(event || defaults)) {
        if (!form.elements[key]) continue;
        form.elements[key].value = key.endsWith('_at') ? localDate(value) : value ?? '';
      }
      form.hidden = false;
      form.elements.title.focus();
    }

    async function load(append = false, message = '') {
      const request = ++sequence;
      const last = append && rows.at(-1);
      older.hidden = true;
      status.textContent = 'Loading events…';
      try {
        const page = await rankRpc('arcade_v81_owner_events', {scope: scope.value,
          ...(last ? {before_start: last.starts_at, before_id: last.id} : {})});
        if (request !== sequence || !panel.isConnected) return;
        rows = append ? [...rows, ...page] : page;
        list.innerHTML = rows.map(event => `<p><button class="btn" data-event-id="${escape(event.id)}">${escape(event.title)}</button>
          <small>${escape(event.state)} · ${date(event.starts_at)}</small></p>`).join('');
        older.hidden = page.length < 20;
        loaded = true;
        status.textContent = message || (rows.length ? '' : 'No events in this view.');
      } catch (error) {
        if (request === sequence) status.textContent = error.message;
      }
    }

    panel.addEventListener('toggle', () => { if (panel.open && !loaded) load(); });
    scope.addEventListener('change', () => load());
    older.addEventListener('click', () => load(true));
    create.addEventListener('click', () => edit(null));
    list.addEventListener('click', event => {
      const id = event.target.closest('[data-event-id]')?.dataset.eventId;
      if (id && !save.disabled) edit(rows.find(row => row.id === id));
    });
    form.addEventListener('submit', async event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      const start = new Date(fields.starts_at), end = new Date(fields.ends_at);
      if (!(end > start) || end - start > 90 * 86400000) {
        status.textContent = 'Choose an end after the start and within 90 days.';
        return;
      }
      fields.starts_at = start.toISOString();
      fields.ends_at = end.toISOString();
      create.disabled = save.disabled = true;
      try {
        const saved = await rankRpc('arcade_v81_manage_event', {event_id: current?.id ?? null,
          fields, expected_revision: current?.revision || 0});
        if (panel.isConnected) {
          current = saved;
          await load(false, 'Event saved.');
        }
      } catch (error) {
        status.textContent = error.message;
      } finally {
        create.disabled = save.disabled = false;
      }
    });
  }

  return {mount, showPublic};
})();
