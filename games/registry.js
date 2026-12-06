// Shared by every game file. Load this before game definitions.
const GAMES = [];

// Each game file calls this once at the bottom to put itself in the menu.
function registerGame(def) {
  const index = GAMES.findIndex(game => game.id === def.id);
  if (index === -1) GAMES.push(def);
  else if (GAMES[index].load) GAMES[index] = def;
}

function registerLazyGame(metadata, path, deps = []) {
  let pending;
  const loaded = new Set();
  GAMES.push({...metadata, load() {
    if (pending) return pending;
    function load(src) {
      return new Promise((resolve,reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.onload = () => { loaded.add(src); resolve(); };
        script.onerror = () => { script.remove(); reject(Error('Game script could not load.')); };
        document.head.append(script);
      });
    }
    pending = Promise.allSettled(deps.filter(src => !loaded.has(src)).map(load)).then(results => {
      const failed = results.find(result => result.status === 'rejected');
      if (failed) throw failed.reason;
      return load(path);
    }).then(() => {
      const implementation = GAMES.find(game => game.id === metadata.id);
      if (typeof implementation?.fn !== 'function') throw Error('Game script did not register.');
      return implementation;
    }).catch(error => {
      pending = null;
      throw error;
    });
    return pending;
  }});
}

// Games can ship their own CSS so they never need edits to popup.css.
function addStyle(id, css) {
  if (document.getElementById('style-' + id)) return;
  const s = document.createElement('style');
  s.id = 'style-' + id;
  s.textContent = css;
  document.head.appendChild(s);
}
