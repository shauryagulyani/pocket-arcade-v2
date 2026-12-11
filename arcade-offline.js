const scope = self.registration.scope;
const prefix = 'pocket-arcade-offline:' + scope + ':';
const cacheName = prefix + '8.4.0-dev.1';
const shell = new URL('index.html', scope).href;
const files = [
  'arcade-auth.js',
  'arcade-account-wallet.js',
  'arcade-home.js',
  'arcade-announcements.js',
  'arcade-install.js',
  'arcade-controller-nav.js',
  'arcade-game-bindings.js',
  'arcade-performance.js',
  'arcade.webmanifest',
  'assets/icon-192.png',
  'assets/icon-512.png',
  'assets/icon-maskable.png',
  'assets/apple-touch-icon.png',
  'arcade-progress.js',
  'arcade-season.js',
  'arcade-golf-maps.js',
  'arcade-online-golf.js',
  'arcade-creative.js',
  'arcade-reports.js',
  'arcade-owner-players.js',
  'arcade-owner-audit.js',
  'arcade-library-admin.js',
  'arcade-shop-admin.js',
  'arcade-events.js',
  'arcade-owner-analytics.js',
  'arcade-legacy-wallet.js',
  'arcade-clubs.js',
  'arcade-competitive.js',
  'arcade-parties.js',
  'arcade-quick-play.js',
  'arcade-rematch.js',
  'arcade-spectate.js',
  'arcade-friend-activity.js',
  'arcade-v8.css',
  'arcade-saves.js',
  'arcade-social.js',
  'arcade-v7.css',
  'assets/arcade-social.webp',
  'assets/brickbreaker.webp',
  'assets/buildbattle.webp',
  'assets/dino.webp',
  'assets/driftmasters.webp',
  'assets/favicon.svg',
  'assets/hoops.webp',
  'assets/block-world.webp',
  'assets/rocket-arena.webp',
  'assets/speed-trials.webp',
  'assets/obstacle-royale.webp',
  'assets/golf-courses.webp',
  'assets/golf-pine.webp',
  'assets/golf-mesa.webp',
  'assets/golf-bay.webp',
  'assets/minigolf.webp',
  'assets/moto.webp',
  'assets/parkingmaster.webp',
  'build-webgl/animation.js',
  'build-webgl/arcade-props.js',
  'build-webgl/arcade-ui.js',
  'build-webgl/arcade.js',
  'build-webgl/arena.js',
  'build-webgl/arenas.js',
  'build-webgl/build-audio.js',
  'build-webgl/build-batches.js',
  'build-webgl/building.js',
  'build-webgl/camera.js',
  'build-webgl/controller-ui.js',
  'build-webgl/controller.js',
  'build-webgl/display.js',
  'build-webgl/items.js',
  'build-webgl/models.js',
  'build-webgl/online-match.js',
  'build-webgl/online-room.js',
  'build-webgl/physics.js',
  'build-webgl/practice.css',
  'build-webgl/practice.js',
  'build-webgl/settings.js',
  'build-webgl/showcase.js',
  'build-webgl/structures.js',
  'build-webgl/vendor/three/three.core.js',
  'build-webgl/vendor/three/three.module.js',
  'build-webgl/world.js',
  'build3d.js',
  'challenge-classics.js',
  'challenge-runner.js',
  'challenge.html',
  'games/brickbreaker.js',
  'games/catalogue.js',
  'games/chess.js',
  'games/cubejump.js',
  'games/dino.js',
  'games/driftmasters.js',
  'games/geoguess.js',
  'games/higherlower.js',
  'games/hoops.js',
  'games/golf-courses.js',
  'games/golf-courses-data.js',
  'games/golf-physics.js',
  'games/item-shop.js',
  'games/maze.js',
  'games/minigolf.js',
  'games/moto.js',
  'games/mtbrider.js',
  'games/parkingmaster.js',
  'games/parking-physics.js',
  'games/pirate-practice.js',
  'games/raredive.js',
  'games/registry.js',
  'games/block-world-core.js',
  'games/block-world.js',
  'games/mtb-downhill.js',
  'games/mtb-competition.js',
  'games/mtb-live.js',
  'games/mtb-rivals.js',
  'supabase/functions/verify-mtb/simulator.js',
  'games/mtb-downhill-render.js',
  'assets/mtb-downhill.webp',
  'games/rocket-arena-core.js',
  'games/rocket-arena.js',
  'games/speed-trials-core.js',
  'games/speed-trials-render.js',
  'games/speed-trials.js',
  'games/obstacle-royale.js',
  'games/obstacle-royale-core.js',
  'index.html',
  'leaderboard.js',
  'live-engine.js',
  'live.js',
  'games/street-hoops.js',
  'multiplayer.js',
  'music.js',
  'online-config.js',
  'online.js',
  'popup.css',
  'popup.js',
  'room-browser.js',
];
const release = new Set(files.map(path => new URL(path,scope).href));
const essentialGames = new Set(['games/registry.js','games/catalogue.js','games/item-shop.js']);
const essentialAssets = new Set(['assets/icon-192.png','assets/icon-512.png','assets/icon-maskable.png',
  'assets/apple-touch-icon.png','assets/favicon.svg']);
const coreFiles = files.filter(path=>{
  if (path.startsWith('games/')) return essentialGames.has(path);
  if (path.startsWith('assets/')) return essentialAssets.has(path);
  if (path.startsWith('build-webgl/')) return path==='build-webgl/practice.css';
  if (path.startsWith('supabase/functions/')) return false;
  return !path.startsWith('challenge');
});
const cacheFiles = async paths => {
  const cache = await caches.open(cacheName);
  await cache.addAll(paths.map(path=>new Request(new URL(path,scope),{cache:'reload'})));
};

self.addEventListener('install', event => event.waitUntil((async () => {
  // Keep the downloaded library when upgrading an existing offline installation.
  const versions = (await caches.keys()).filter(name=>name.startsWith(prefix) && name!==cacheName);
  for (const name of versions) {
    const previous = await caches.open(name);
    if (await previous.match(new URL('build-webgl/vendor/three/three.module.js',scope))) {
      await cacheFiles(files);
      return;
    }
  }
  await cacheFiles(coreFiles);
})()));

self.addEventListener('message', event => {
  const action = event.data?.action;
  if (action==='activate') {
    event.waitUntil(self.skipWaiting());
    return;
  }
  const port = event.ports[0];
  if (!port || !['status','remove','download'].includes(action)) return;
  event.waitUntil((async () => {
    try {
      if (action==='download') await cacheFiles(files);
      if (action==='remove') {
        const cache = await caches.open(cacheName);
        const keep = new Set(coreFiles.map(path=>new URL(path,scope).href));
        await Promise.all((await cache.keys()).filter(request=>!keep.has(request.url)).map(request=>cache.delete(request)));
      }
      const cache = await caches.has(cacheName) ? await caches.open(cacheName) : null;
      port.postMessage({ok:true,downloaded:!!cache && (await cache.keys()).length === release.size});
    } catch {
      port.postMessage({ok:false});
    }
  })());
});

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    for (const name of await caches.keys()) {
      if (name.startsWith(prefix) && name !== cacheName) await caches.delete(name);
    }
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  url.search = '';
  url.hash = '';
  const key = url.href === scope ? shell : url.href;
  if (!release.has(key)) return;
  event.respondWith((async () => {
    const cache = await caches.open(cacheName);
    return await cache.match(key) || fetch(request);
  })());
});
