const arcadeReports = (() => {
  const {escape,rankRpc:rpc} = arcadeOnline;
  const categories = {gameplay:'Gameplay',controls:'Controls',online:'Online',appearance:'Appearance',other:'Other'};
  const states = ['new','investigating','confirmed','in progress','fixed','closed'];
  const label = value => value[0].toUpperCase()+value.slice(1);
  const gameName = id => GAMES.find(game=>game.id===id)?.name || (id==='website'?'Website':id);

  function render(root, review = false, gameId = 'website') {
    let active = true, busy = false;
    root.innerHTML = `<section class="v5-panel arcade-reports">
      <h2>${review?'Bug reports':'Report a bug'}</h2>
      ${review ? '<p>Recent submissions. Status changes are recorded with the acting account and reason.</p>' :
        arcadeOnline.hasSession() ? `<form data-report-form="submit">
          <label>Game <select name="game">${['website',...GAMES.map(game=>game.id)].map(id=>
            `<option value="${id}" ${id===gameId?'selected':''}>${escape(gameName(id))}</option>`).join('')}</select></label>
          <label>Category <select name="category">${Object.entries(categories).map(([id,name])=>
            `<option value="${id}">${name}</option>`).join('')}</select></label>
          <label>What happened? <textarea name="description" required minlength="10" maxlength="1600"></textarea></label>
          <label>Steps to reproduce <textarea name="steps" maxlength="1600"></textarea></label>
          <label><input name="consent" type="checkbox"> Include screen size category</label>
          <p>Keep passwords and personal details out of your report.</p><button class="btn big">Send report</button>
        </form><h3>Your recent reports</h3>` : '<button class="btn" data-report-connect>Connect an account</button>'}
      <p role="status" class="v5-status"></p><div data-report-list></div>
    </section>`;
    const section = root.querySelector('.arcade-reports');
    const status = section.querySelector('[role=status]');
    const list = section.querySelector('[data-report-list]');
    const tell = message => { if (active) status.textContent = message; };

    async function load() {
      const rows = await rpc('arcade_v8_report',{action:review?'review':'mine'});
      if (!active) return;
      list.innerHTML = rows.length ? rows.map(row=>`<details class="report-row">
        <summary><strong>${escape(gameName(row.game))} · ${categories[row.category]}</strong>
          <span>${escape(label(row.status))}</span></summary>
        <p>${escape(row.description)}</p>${row.steps ? `<p>${escape(row.steps)}</p>` : ''}
        <small>${escape(row.version)}${row.device ? ' · '+escape(row.device)+' screen' : ''}
          ${review && row.username ? ' · '+escape(row.username):''} · ${new Date(row.updatedAt).toLocaleString()}</small>
        ${review ? `<form data-report-form="status" data-id="${escape(row.id)}">
          <label>Status <select name="status">${states.map(state=>`<option ${state===row.status?'selected':''}>${state}</option>`).join('')}</select></label>
          <label>Reason <input name="reason" required minlength="3" maxlength="250"></label>
          <button class="btn">Save status</button></form>` : ''}</details>`).join('') : '<p>No reports yet.</p>';
    }

    section.addEventListener('click',event=>{
      if (event.target.closest('[data-report-connect]')) show('online');
    });
    section.addEventListener('submit',async event=>{
      const form = event.target;
      if (!form.dataset.reportForm) return;
      event.preventDefault();
      if (busy) return;
      const action = form.dataset.reportForm;
      if (action==='status' && !confirm('Save this report status and reason?')) return;
      const fields = Object.fromEntries(new FormData(form));
      if (action==='submit') {
        fields.version = '8.0-preview';
        if (fields.consent) fields.device = matchMedia('(max-width: 760px)').matches ? 'compact' : 'wide';
        delete fields.consent;
      }
      busy = true;
      tell('Saving…');
      try {
        await rpc('arcade_v8_report',{action,fields,...(form.dataset.id?{report_id:form.dataset.id}:{})});
        if (action==='submit') form.reset();
        await load();
        tell(action==='submit'?'Report sent.':'Status updated.');
      } catch (error) { tell(error.message); }
      finally { busy = false; }
    });
    if (arcadeOnline.hasSession()) load().catch(error=>tell(error.message));
    return () => { active = false; };
  }

  function mount() {
    const entry = document.querySelector('[data-route=owner]');
    const status = () => { entry.hidden = !arcadeOnline.status()?.owner || arcadeOnline.status().banned; };
    window.addEventListener('arcade-account-status',status);
    status();
  }
  return {render,mount};
})();
