// Metadata for games loaded on demand. Each game still registers its existing implementation.
[
  {"id":"moto","name":"Moto Rush","icon":"🏍️","desc":"Closed course","order":1, fmt: v => v + ' pts'},
  {"id":"hoops","name":"Hoops","icon":"🏀","desc":"Half-court 1v1 · timed shots","order":2, fmt: v=>v+' wins'},
  {"id":"minigolf","name":"Mini Golf","icon":"⛳","desc":"6-hole course","order":4, fmt: v=>v+' strokes'},
  {"id":"dino","name":"Dino Run","icon":"🦖","desc":"Jump & duck","order":5, fmt: v=>v+' pts'},
  {"id":"brickbreaker","name":"Brick Breaker","icon":"🧱","desc":"Smash bricks, catch power-ups","order":6, fmt: v=>v+' pts'},
  {"id":"raredive","name":"Rare Dive","icon":"🌊","desc":"Rare answers","order":20, fmt: v=>v+' pts'},
  {"id":"geoguess","name":"GeoGuess","icon":"🌍","desc":"Flags & capitals","order":21, fmt: v=>v+'/10'},
  {"id":"higherlower","name":"Higher or Lower","icon":"📈","desc":"Compare values","order":22, fmt: v=>v+' streak'},
  {"id":"driftmasters","name":"Drift Masters","icon":"🏎️","desc":"Closed-track drifting","order":23, fmt: v=>v+' pts'},
  {"id":"mtbrider","name":"MTB Rider Classic","icon":"🚴","desc":"Original 2D trail time trials","order":24, fmt: v=>v+' m'},
  {"id":"cubejump","name":"Cube Jump","icon":"🟨","desc":"Neon platformer","order":25, fmt: v=>v+'%'},
  {"id":"chess","name":"Chess","icon":"♟️","desc":"CPU or 2 players","label":"Wins","order":20, fmt: v=>String(v)},
  {"id":"pirate-practice","name":"Pirate Token Practice","icon":"🏴‍☠️","desc":"Treasure chest simulator","label":"Collected","title":"Pirate Token Practice","order":18, fmt: v=>`${v}/22 treasures`},
  {"id":"maze","name":"Maze Escape","icon":"🌀","desc":"Procedural maze · timed","order":29, fmt: v=>v+' sec'},
].forEach(game => registerLazyGame(game, `games/${game.id}.js?v=${game.id==='driftmasters'?'8.3-drift-garage':game.id==='minigolf'?'8.3-putting':['mtbrider','pirate-practice'].includes(game.id)?'8.2':'7.0'}`));

registerLazyGame({id:'parkingmaster',name:'Parking Master',icon:'🅿️',desc:'12 parking challenges',order:24,fmt:value=>value+' stars'},
  'games/parkingmaster.js?v=8.3',['games/parking-physics.js?v=2']);

registerLazyGame({
  id:'golf-courses', name:'Mini Golf Courses', icon:'⛳', desc:'18 holes · 3 courses', order:3, localOnly:true,
  fmt:value=>value+' strokes'
}, 'games/golf-courses.js?v=5', ['games/golf-courses-data.js?v=1','games/golf-physics.js?v=1']);

registerLazyGame({
  id:'speed-trials',name:'Speed Trials',icon:'🏁',desc:'3D track racing · 5 circuits',order:1.5,localOnly:true,
  fmt:value=>value.toFixed(3)+'s'
}, 'games/speed-trials.js?v=6', ['games/speed-trials-core.js?v=2','games/speed-trials-render.js?v=1']);

registerLazyGame({
  id:'rocket-arena',name:'Rocket Arena',icon:'⚽',desc:'Car football · training and bot matches',order:3.5,
  localOnly:true,fmt:value=>value+' goals'
}, 'games/rocket-arena.js?v=5', ['games/rocket-arena-core.js?v=4']);

registerLazyGame({
  id:'block-world',name:'Block World',icon:'🧊',desc:'3D creative sandbox · saved worlds',order:6.5,localOnly:true,fmt:String
}, 'games/block-world.js?v=5', ['games/block-world-core.js?v=2']);

registerLazyGame({
  id:'mtb-downhill',name:'MTB Rider 3D',icon:'🚵',desc:'Six downhill environments · time trials, stunts and free ride',order:4.5,localOnly:true,
  fmt:milliseconds=>(milliseconds/1000).toFixed(2)+'s'
}, 'games/mtb-downhill.js?v=8.3-riding', ['supabase/functions/verify-mtb/simulator.js?v=4','games/mtb-downhill-render.js?v=8.3-riding',
  'games/mtb-competition.js?v=2','games/mtb-live.js?v=8.3-riding','games/mtb-rivals.js?v=8.3-riding']);

registerLazyGame({id:'obstacle-royale',name:'Obstacle Royale',icon:'🏝️',desc:'Obstacle courses · solo and bot cups',order:6.2,
  localOnly:true,fmt:value=>value.toFixed(1)+'s'}, 'games/obstacle-royale.js?v=3', ['games/obstacle-royale-core.js?v=2']);
