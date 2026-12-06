const arcadeAnnouncements = (() => {
  const {escape,publicRpc,rankRpc} = arcadeOnline;
  const categories = {update:'Update',maintenance:'Maintenance',release:'Game release',event:'Event'};
  const dismissalKey = 'pocket-arcade:announcement-dismissals:v1';
  let dismissed = [];
  try {
    const stored = JSON.parse(localStorage.getItem(dismissalKey) || '[]');
    if (Array.isArray(stored)) dismissed = stored.filter(value=>typeof value==='string').slice(-60);
  } catch {}

  const key = entry => `${entry.id}:${entry.revision}`;
  const dateLabel = time => time ? new Date(time).toLocaleString() : '';
  function entryCard(entry, dismiss = false) {
    return `<article class="announcement-card">
      <small>${escape(categories[entry.category] || 'Announcement')}${entry.starts_at ? ' · '+escape(dateLabel(entry.starts_at)) : ''}</small>
      <h3>${escape(entry.title)}</h3><p>${escape(entry.message)}</p>
      ${dismiss ? `<button type="button" class="btn" data-dismiss-announcement="${escape(key(entry))}">Dismiss</button>` : ''}
    </article>`;
  }

  async function showPublic(node, surface) {
    if (!arcadeOnline.ready) return;
    try {
      const entries = await publicRpc('arcade_v8_announcements',{surface});
      if (!node.isConnected) return;
      const home = surface==='home';
      node.innerHTML = entries.filter(entry=>!home || !dismissed.includes(key(entry))).map(entry=>entryCard(entry,home)).join('');
      if (home) node.addEventListener('click',event=>{
        const dismiss = event.target.closest('[data-dismiss-announcement]');
        if (!dismiss) return;
        dismissed = [...dismissed,dismiss.dataset.dismissAnnouncement].slice(-60);
        try { localStorage.setItem(dismissalKey,JSON.stringify(dismissed)); } catch {}
        const card = dismiss.closest('.announcement-card');
        const next = (card.nextElementSibling || card.previousElementSibling)?.querySelector('button');
        card.remove();
        (next || node.parentElement.querySelector('[data-play]'))?.focus({preventScroll:true});
      });
    } catch {}
  }

  function localInput(time) {
    if (!time) return '';
    const date = new Date(time);
    return new Date(date.getTime()-date.getTimezoneOffset()*60000).toISOString().slice(0,16);
  }

  function ownerPanel(root) {
    const section = document.createElement('section');
    section.className = 'v5-panel arcade-announcements';
    section.innerHTML = `<h2>Announcements</h2>
      <details><summary>Manage announcements</summary>
        <form><label>Category <select name="category">${Object.entries(categories).map(([id,name])=>`<option value="${id}">${name}</option>`).join('')}</select></label>
          <label>Headline <input name="title" required minlength="3" maxlength="80"></label>
          <label>Message <textarea name="message" required minlength="3" maxlength="700"></textarea></label>
          <div class="announcement-dates">
            <label>Starts <input name="starts_at" type="datetime-local"><small>Blank starts on publication.</small></label>
            <label>Ends <input name="ends_at" type="datetime-local"><small>Blank stays on the homepage.</small></label>
          </div>
          <label><input name="changelog" type="checkbox"> Include in version history</label>
          <div class="announcement-actions">
            <button class="btn" name="intent" value="preview">Preview changes</button>
            <button class="btn" name="intent" value="save">Save draft</button>
            <button class="btn" type="button" data-announcement="reset" hidden>New draft</button>
          </div>
        </form>
        <p role="status" class="v5-status"></p>
        <section data-announcement-preview hidden aria-label="Announcement preview"></section>
        <div data-announcement-list></div>
      </details>`;
    root.append(section);
    const manage = section.querySelector('details');
    const form = section.querySelector('form');
    const status = section.querySelector('[role=status]');
    const list = section.querySelector('[data-announcement-list]');
    const preview = section.querySelector('[data-announcement-preview]');
    const reset = section.querySelector('[data-announcement=reset]');
    let entries = [], draft = null, loaded = false, busy = false;
    const call = (action,fields = {}) => rankRpc('arcade_v8_manage_announcements',{action,...fields});

    function fill(entry = null) {
      form.reset();
      draft = entry;
      if (entry) {
        for (const name of ['category','title','message']) form.elements[name].value = entry[name];
        for (const name of ['starts_at','ends_at']) form.elements[name].value = localInput(entry[name]);
        form.elements.changelog.checked = entry.changelog;
      }
      reset.hidden = !entry;
      preview.hidden = true;
    }

    function drawList() {
      list.innerHTML = entries.length ? entries.map(entry=>{
        const state = !entry.published ? 'Draft' : Date.parse(entry.starts_at)>Date.now() ? 'Scheduled' :
          entry.ends_at && Date.parse(entry.ends_at)<=Date.now() ? 'Expired' : 'Live';
        return `<article class="announcement-row"><strong>${escape(entry.title)}</strong><small>${state}</small>
          <button class="btn" data-announcement="preview" data-id="${entry.id}">Preview</button>
          <button class="btn" data-announcement="${entry.published?'unpublish':'edit'}" data-id="${entry.id}">${entry.published?'Unpublish':'Edit draft'}</button>
        </article>`;
      }).join('') : '<p>No announcements yet.</p>';
    }

    function showPreview(entry, saved) {
      preview.innerHTML = `<h3>Homepage preview</h3>${entryCard(entry)}
        ${saved && !entry.published ? `<button class="btn" data-announcement="publish" data-id="${entry.id}">Publish saved draft</button>` : ''}`;
      preview.hidden = false;
    }

    async function run(task) {
      if (busy) return;
      busy = true;
      status.textContent = 'Working…';
      try { await task(); }
      catch (error) { status.textContent = error.message; }
      finally { busy = false; }
    }

    async function load() {
      entries = await call('list');
      loaded = true;
      drawList();
    }

    manage.addEventListener('toggle',()=>{
      if (manage.open && !loaded) run(async()=>{ await load(); status.textContent = ''; });
    });
    form.addEventListener('submit',event=>{
      event.preventDefault();
      run(async()=>{
        const fields = Object.fromEntries(new FormData(form));
        fields.title = fields.title.trim();
        fields.message = fields.message.trim();
        if (fields.title.length<3 || fields.message.length<3) throw Error('Enter a headline and message.');
        for (const name of ['starts_at','ends_at']) fields[name] = fields[name] ? new Date(fields[name]).toISOString() : null;
        fields.changelog = form.elements.changelog.checked;
        if (fields.starts_at && fields.ends_at && fields.starts_at>=fields.ends_at) throw Error('End time must be after start time.');
        if (event.submitter?.value==='preview') { showPreview(fields,false); status.textContent = ''; return; }
        const saved = await call('save',{announcement_id:draft?.id || crypto.randomUUID(),expected_revision:draft?.revision || null,fields});
        fill(saved);
        showPreview(saved,true);
        await load();
        status.textContent = 'Draft saved.';
      });
    });
    section.addEventListener('click',event=>{
      const button = event.target.closest('[data-announcement]');
      if (!button || busy) return;
      const action = button.dataset.announcement;
      if (action==='reset') { fill(); form.elements.title.focus(); return; }
      const entry = entries.find(item=>item.id===button.dataset.id);
      if (!entry) return;
      if (action==='preview') { showPreview(entry,true); return; }
      if (action==='edit') { fill(entry); form.elements.title.focus(); return; }
      run(async()=>{
        const changed = await call(action,{announcement_id:entry.id,expected_revision:entry.revision});
        if (draft?.id===entry.id) fill(action==='publish'?null:changed);
        preview.hidden = true;
        await load();
        status.textContent = action==='publish' ? 'Announcement published.' : 'Announcement unpublished.';
      });
    });
  }

  return {showPublic,ownerPanel};
})();
