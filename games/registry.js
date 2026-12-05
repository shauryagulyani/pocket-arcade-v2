// Shared by every game file. Load this before game definitions.
const GAMES = [];

// Each game file calls this once at the bottom to put itself in the menu.
function registerGame(def) {
  const index = GAMES.findIndex(game => game.id === def.id);
  if (index === -1) GAMES.push(def);
  else if (GAMES[index].load) GAMES[index] = def;
}

function registerLazyGame(metadata, path) {
  let pending;
  GAMES.push({...metadata, load() {
    if (pending) return pending;
    const script = document.createElement('script');
    script.src = path;
    pending = new Promise((resolve,reject) => {
      script.onload = () => {
        const implementation = GAMES.find(game => game.id === metadata.id);
        if (typeof implementation?.fn === 'function') resolve(implementation);
        else reject(Error('Game script did not register.'));
      };
      script.onerror = () => reject(Error('Game script could not load.'));
      document.head.append(script);
    }).catch(error => {
      script.remove();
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
