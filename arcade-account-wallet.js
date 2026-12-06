const arcadeAccountWallet = (() => {
  let current = null;
  let queue = Promise.resolve();
  const categories = ['Theme', 'Accent', 'Title', 'Chest style'];

  function apply(next) {
    current = next;
    if (next.opened) {
      const wallet = arcadeWallet.state();
      const previous = wallet.accountEquipment || {};
      for (const id of next.owned) {
        if (arcadeWallet.catalogue.some(item => item.id === id) && !wallet.owned.includes(id)) wallet.owned.push(id);
      }
      for (const category of categories) {
        if (previous[category] && !next.equipped[category] && wallet.equipped[category] === previous[category]) {
          arcadeWallet.unequip(category, false);
        }
        if (next.equipped[category] && previous[category] !== next.equipped[category]) {
          arcadeWallet.equip(next.equipped[category], false);
        }
      }
      wallet.accountEquipment = next.equipped;
      store.save();
    }
    arcadeWallet.update();
    window.dispatchEvent(new Event('arcade-wallet-status'));
    return current;
  }

  function call(action = 'get', fields = {}) {
    const request = queue.then(async () => apply(await arcadeOnline.rankRpc('arcade_v8_wallet', {action,...fields})));
    queue = request.catch(() => {});
    return request;
  }
  function refresh() {
    if (!navigator.onLine || !arcadeOnline.status()?.username || arcadeOnline.status()?.banned) return Promise.resolve(null);
    return call();
  }

  return {call, refresh, status:() => current};
})();
