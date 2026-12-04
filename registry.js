// Shared by every game file. Must be loaded first in popup.html.
const GAMES = [];

// Each game file calls this once at the bottom to put itself in the menu.
function registerGame(def) {
  if (!GAMES.some(g => g.id === def.id)) GAMES.push(def);
}

// Games can ship their own CSS so they never need edits to popup.css.
function addStyle(id, css) {
  if (document.getElementById('style-' + id)) return;
  const s = document.createElement('style');
  s.id = 'style-' + id;
  s.textContent = css;
  document.head.appendChild(s);
}
