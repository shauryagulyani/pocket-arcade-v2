const arcadeHome = (() => {
  const genres = {
    Arcade: ['obstacle-royale', 'snake', 'dino', 'flappy', 'brickbreaker', 'cubejump', 'tetris'],
    Racing: ['speed-trials', 'mtb-downhill', 'moto', 'driftmasters', 'mtbrider', 'parkingmaster'],
    Sports: ['street-hoops','rocket-arena', 'hoops', 'minigolf', 'golf-courses', 'pong'],
    Puzzle: ['chess', 'checkers', 'g2048', 'memory', 'higherlower', 'maze', 'geoguess'],
    Building: ['block-world','buildbattle'],
    Multiplayer: ['street-hoops','buildbattle', 'chess', 'checkers', 'hoops', 'pong', 'snake', 'minigolf', 'moto', 'dino', 'brickbreaker', 'cubejump'],
    Adventure: ['pirate-practice', 'pirate', 'pirateCollection', 'raredive']
  };
  const artwork = new Set(['obstacle-royale', 'mtb-downhill', 'block-world', 'rocket-arena', 'speed-trials', 'buildbattle', 'moto', 'hoops', 'parkingmaster', 'minigolf', 'golf-courses', 'driftmasters', 'dino', 'brickbreaker']);
  const releases = ['street-hoops','obstacle-royale', 'mtb-downhill', 'block-world', 'rocket-arena', 'speed-trials', 'golf-courses', 'buildbattle', 'parkingmaster', 'pirate-practice', 'checkers'];
  const stories = {
    buildbattle: 'Design a practice arena, edit your structures and master the build. Jump into a private match when you’re ready.',
    parkingmaster: 'Take on 12 precision driving challenges and earn stars for clean parking.',
    'pirate-practice': 'Explore the treasure collection and try your luck with virtual chests.'
  };
  const versions = [
    ['V8.2 · Pinewood Valley', 'Ride a new 3D trail in time trials, stunt runs and free ride. Choose a bike, adjust riding controls and race your best time.'],
    ['V7.0 · Stage 9', 'A new game library, username friend requests, direct invitations, XP and daily rewards, cosmetic previews, save backups and offline play.'],
    ['Stage 8.3', 'Account usernames, updated rankings, private multiplayer rooms and expanded Build Battle controls.'],
    ['Stage 8.2', 'Improved ramp placement, stacking and collision in Build Battle.']
  ];
  const releaseNotes = [
    ['MTB Rider 3D', 'Explore six trails with revamped bikes and riding physics, ride offline against AI, or race up to eight riders online. Verified time trials, ghosts and race replays are available with an account.'],
    ['Competitive seasons', 'Queue for ranked MTB, enter private tournaments, check your career stats and earn 50 free Summit Circuit rewards. Clubs can run their own tournaments and compete on weekly MTB standings.'],
    ['Arcade gameplay', 'Practice with configurable opponents and editing courses in Build Battle 3D. Try new drift circuits, handling setups and tandem sessions in Drift Masters, plus updated putting, parking and arcade drills.'],
    ['Controls and access', 'Use the existing game library offline after downloading the game pack. MTB has graphics presets and adjustable cameras, and the competitive screens support controller navigation.']
  ];
  const genre = id => arcadeLibrary.game(id)?.category || Object.keys(genres).find(name => name !== 'Multiplayer' && genres[name].includes(id)) || 'Arcade';
  const esc = value => arcadeOnline.escape(value);
  const library = () => store.d.library ||= {recent: store.d.last ? [store.d.last] : [], favourites: [], plays: {}};

  function recordPlay(id) {
    const state = library();
    state.recent = [id, ...state.recent.filter(game => game !== id)].slice(0, 12);
    state.plays[id] = (state.plays[id] || 0) + 1;
    store.save();
  }

  function render(el, {preserveSearch = false} = {}) {
    const filterBeforeRefresh = preserveSearch && el.querySelector('[data-filter][aria-pressed="true"]')?.dataset.filter;
    const searchBeforeRefresh = preserveSearch && el.querySelector('#game-search')?.value;
    const state = library();
    const games = GAMES.flatMap(game => {
      const settings = arcadeLibrary.game(game.id);
      if (settings?.visibility === 'unlisted' || (store.d.settings.hiddenGames || []).includes(game.id)) return [];
      return [{...game, name: settings?.title || game.name, desc: settings?.description || game.desc, settings}];
    });
    const find = id => games.find(game => game.id === id);
    const playable = games.filter(game => game.settings?.visibility !== 'paused');
    const featured = playable.find(game => game.settings?.featured) || playable.find(game => game.id === 'buildbattle') || playable[0];
    const hasArtwork = game => artwork.has(game.id) && game.settings?.artwork !== 'icon';
    const isFavourite = id => state.favourites.includes(id);
    let filter = filterBeforeRefresh || 'All';
    let query = (searchBeforeRefresh || '').trim().toLowerCase();

    function card(game) {
      const group = genre(game.id);
      const paused = game.settings?.visibility === 'paused';
      return `<article class="arcade-game-card" data-genre="${group}">
        <button class="arcade-game-launch" data-play="${game.id}" aria-label="Play ${esc(game.name)}" ${paused ? 'disabled' : ''}>
          <span class="arcade-game-art">
            ${hasArtwork(game) ? `<img src="assets/${game.id}.webp" alt="" width="400" height="240" loading="lazy" decoding="async">`
              : `<span class="arcade-game-icon" aria-hidden="true">${game.icon}</span>`}
          </span>
          <span class="arcade-game-meta"><small>${group}</small><strong>${esc(game.name)}</strong><span>${paused ? 'Temporarily paused' : esc(game.desc)}</span></span>
          <span class="arcade-game-arrow" aria-hidden="true">→</span>
        </button>
        <button class="arcade-favourite" data-favourite="${game.id}" aria-label="Favourite ${esc(game.name)}" aria-pressed="${isFavourite(game.id)}">
          <span aria-hidden="true">${isFavourite(game.id) ? '♥' : '♡'}</span>
        </button>
      </article>`;
    }

    function shelf(title, entries, detail = '') {
      if (!entries.length) return '';
      return `<section class="arcade-shelf"><div class="arcade-section-head"><h2>${title}</h2>${detail ? `<span>${detail}</span>` : ''}</div>
        <div class="arcade-game-grid">${entries.map(card).join('')}</div></section>`;
    }

    el.innerHTML = `<div class="arcade-home">
      ${featured ? `<section class="arcade-hero" aria-label="Featured game"
        ${hasArtwork(featured) ? `style="--hero-art:url('assets/${featured.id === 'buildbattle' ? 'arcade-social' : featured.id}.webp')"` : ''}>
        <div class="arcade-hero-content"><span class="arcade-feature-label">Featured game</span>
          <h1>${esc(featured.name)}</h1><p>${esc(featured.settings?.description || stories[featured.id] || featured.desc)}</p>
          <button class="arcade-primary" data-play="${featured.id}">Play now <span aria-hidden="true">→</span></button>
        </div>
      </section>` : ''}
      <section class="arcade-season-announcement" aria-labelledby="summit-title">
        <div><h2 id="summit-title">Summit Circuit</h2>
          <p>Enter ranked MTB races and earn 50 free season rewards through verified play and challenges.</p></div>
        <button class="arcade-primary" data-home-season>View Summit Circuit</button>
      </section>
      <div data-announcements aria-live="polite"></div>
      <div data-arcade-events></div>
      <div data-personal-shelves></div>
      ${shelf('New releases', [...new Set([...games.filter(game => game.settings?.is_new).map(game => game.id), ...releases])].map(find).filter(Boolean))}
      <section class="arcade-library" aria-labelledby="library-title">
        <div class="arcade-section-head"><h2 id="library-title">Game library</h2>
          <label class="arcade-search"><span aria-hidden="true">⌕</span><input id="game-search" type="search" placeholder="Search games" aria-label="Search games"></label></div>
        <div class="arcade-filters" aria-label="Game categories">${['All', ...Object.keys(genres)].map(name =>
          `<button data-filter="${name}" aria-pressed="${name === filter}">${name}</button>`).join('')}</div>
        <p class="arcade-results" role="status"></p>
        <div class="arcade-game-grid" id="game-grid"></div>
      </section>
    </div>`;

    const grid = el.querySelector('#game-grid');
    const search = el.querySelector('#game-search');
    search.value = searchBeforeRefresh || '';
    function drawLibrary() {
      const matches = games.filter(game => (filter === 'All' || (filter === 'Multiplayer' ? genres.Multiplayer.includes(game.id) : genre(game.id) === filter)) &&
        `${game.name} ${game.desc} ${genre(game.id)}`.toLowerCase().includes(query));
      grid.innerHTML = matches.map(card).join('');
      el.querySelector('.arcade-results').textContent = matches.length ? `${matches.length} games` : 'No games match your search.';
    }
    function drawPersonal() {
      const recent = state.recent.map(find).filter(Boolean).slice(0, 4);
      const favourites = state.favourites.map(find).filter(Boolean);
      const popular = games.filter(game => state.plays[game.id]).sort((a, b) => state.plays[b.id] - state.plays[a.id]).slice(0, 4);
      el.querySelector('[data-personal-shelves]').innerHTML =
        shelf('Recently played', recent) + shelf('Favourites', favourites) + shelf('Popular games', popular, 'Most played on this device');
    }
    function click(event) {
      const button = event.target.closest('button');
      if (!button) return;
      if (button.hasAttribute('data-home-season')) {
        show('season');
        el.focus({preventScroll:true});
        return;
      }
      if (button.dataset.play) {
        show(button.dataset.play);
        el.focus({preventScroll:true});
      }
      if (button.dataset.filter) {
        filter = button.dataset.filter;
        el.querySelectorAll('[data-filter]').forEach(item => item.setAttribute('aria-pressed', String(item === button)));
        drawLibrary();
      }
      if (button.dataset.favourite) {
        const id = button.dataset.favourite;
        const source = button.closest('.arcade-shelf')?.querySelector('h2')?.textContent;
        state.favourites = isFavourite(id) ? state.favourites.filter(value => value !== id) : [...state.favourites, id];
        store.save();
        drawPersonal();
        el.querySelectorAll(`[data-favourite="${id}"]`).forEach(item => {
          item.setAttribute('aria-pressed', String(isFavourite(id)));
          item.firstElementChild.textContent = isFavourite(id) ? '♥' : '♡';
        });
        if (!button.isConnected) {
          const preferred = [...el.querySelectorAll(`[data-favourite="${id}"]`)].find(item =>
            item.closest('.arcade-shelf')?.querySelector('h2')?.textContent === source);
          (preferred || grid.querySelector(`[data-favourite="${id}"]`) || search).focus({preventScroll:true});
        }
      }
    }
    el.querySelector('.arcade-home').addEventListener('click', click);
    search.addEventListener('input', () => { query = search.value.trim().toLowerCase(); drawLibrary(); });
    drawPersonal();
    drawLibrary();
    arcadeAnnouncements.showPublic(el.querySelector('[data-announcements]'),'home');
    arcadeEvents.showPublic(el.querySelector('[data-arcade-events]'));
  }

  function personalBests(el) {
    const results = GAMES.filter(game => Object.hasOwn(store.d.best, game.id));
    el.innerHTML = `<section class="v5-panel arcade-reading"><h2>Personal bests</h2>
      ${results.length ? `<ul>${results.map(game => `<li><b>${esc(game.name)}</b> <span>${esc(game.fmt(best(game.id)))}</span></li>`).join('')}</ul>`
        : '<p>Earn a personal best by playing a game.</p>'}</section>`;
  }

  function changelog(el) {
    el.innerHTML = `<section class="v5-panel arcade-reading"><div data-announcements></div>
      <h2>Pocket Arcade V8.4</h2>
      ${releaseNotes.map(([feature, description])=>`<article><h3>${feature}</h3><p>${description}</p></article>`).join('')}
      <details><summary>Earlier versions</summary>${versions.map(([version, description])=>
        `<article><h3>${version}</h3><p>${description}</p></article>`).join('')}</details></section>`;
    arcadeAnnouncements.showPublic(el.querySelector('[data-announcements]'),'changelog');
  }

  return {render, recordPlay, personalBests, changelog};
})();
