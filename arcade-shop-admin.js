const arcadeShopSettings = (() => {
  const {escape, publicRpc, rankRpc} = arcadeOnline;
  let catalogue = {};
  let pending;

  function apply(next) {
    if (JSON.stringify(next) === JSON.stringify(catalogue)) return;
    catalogue = next;
    window.dispatchEvent(new Event('arcade-shop-settings'));
  }

  function refresh() {
    if (!arcadeOnline.ready) return Promise.resolve();
    if (!pending) {
      pending = publicRpc('arcade_v81_shop_catalogue', {}).then(apply)
        .finally(() => { pending = null; });
    }
    return pending;
  }

  function mount(root) {
    const panel = document.createElement('details');
    panel.className = 'v5-panel arcade-owner-players';
    panel.innerHTML = `<summary>Shop editor</summary>
      <p>Edit listings for existing cosmetics. Account coin prices apply to online purchases. Players keep access to owned cosmetics.</p>
      <label>Cosmetic <select data-shop-admin-item>${arcadeWallet.catalogue.map(item =>
        `<option value="${item.id}">${escape(item.name)} · ${item.type}</option>`).join('')}</select></label>
      <form>
        <label>Display name <input name="name" maxlength="48" minlength="2" placeholder="Original name"></label>
        <label>Description <textarea name="description" maxlength="160" minlength="2"></textarea></label>
        <label>Account coin price <input name="price" type="number" min="1" max="10000" step="1"></label>
        <label><input name="listed" type="checkbox"> List in shop</label>
        <label><input name="featured" type="checkbox"> Feature in shop</label>
        <button type="submit" class="btn" disabled>Save cosmetic listing</button>
      </form>
      <button type="button" class="btn" data-shop-admin-reload>Reload catalogue</button>
      <p role="status"></p>`;
    root.append(panel);
    const item = panel.querySelector('select');
    const form = panel.querySelector('form');
    const status = panel.querySelector('[role=status]');
    const save = form.querySelector('button');
    const reload = panel.querySelector('[data-shop-admin-reload]');
    let revision = 0, loaded = false;

    function render() {
      const listing = catalogue[item.value];
      if (!listing) return;
      revision = listing.revision;
      form.elements.name.value = listing.name || '';
      form.elements.description.value = listing.description || '';
      form.elements.price.value = listing.price ?? '';
      form.elements.price.disabled = listing.price === null;
      form.elements.price.required = listing.price !== null;
      form.elements.listed.checked = listing.listed;
      form.elements.featured.checked = listing.featured;
    }

    async function run(task, message) {
      item.disabled = save.disabled = reload.disabled = true;
      status.textContent = 'Working…';
      try {
        await task();
        loaded = !!catalogue[item.value];
        render();
        status.textContent = message;
      } catch (error) {
        status.textContent = error.message;
      } finally {
        item.disabled = reload.disabled = false;
        save.disabled = !loaded;
      }
    }

    const load = () => run(refresh, 'Catalogue loaded.');
    item.addEventListener('change', render);
    reload.addEventListener('click', load);
    panel.addEventListener('toggle', () => { if (panel.open && !loaded) load(); });
    form.addEventListener('submit', event => {
      event.preventDefault();
      const fields = Object.fromEntries(new FormData(form));
      fields.price = form.elements.price.disabled ? null : Number(fields.price);
      fields.listed = form.elements.listed.checked;
      fields.featured = form.elements.featured.checked;
      run(async () => apply(await rankRpc('arcade_v81_manage_shop', {item_id: item.value, fields, expected_revision: revision})),
        'Cosmetic listing saved.');
    });
  }

  return {mount, refresh, item: id => catalogue[id]};
})();
