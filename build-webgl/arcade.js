
import { ITEMS } from './items.js';
import { MATERIALS, pieceSlot, placementTarget } from './building.js?v=8.3';

const ROUND_TIME = 90;
export const SCORE_LIMIT = 10;
const TOOL_RANGE = 3.9;
const HARVEST_AMOUNT = 15;
const DIFFICULTY = {
  easy: { speed: .59, turn: 2.4, cooldown: 1.45, drift: .17, reach: 14, build: 8, slot: 2 },
  normal: { speed: .83, turn: 3.9, cooldown: .92, drift: .080, reach: 20, build: 5, slot: 3 },
  hard: { speed: 1, turn: 6.3, cooldown: .87, drift: .028, reach: 25, build: 4.1, slot: 5 }
};
const CPU_DRILLS = {
  duel: {range:7.4, retreat:4.7, builds:1, fires:1, strafe:2.25},
  tracking: {range:12, retreat:7, builds:0, fires:0, strafe:1.2},
  pressure: {range:5.5, retreat:3.1, builds:.68, fires:.76, strafe:1.65}
};
const RESOURCES = [
  [14, 17.4, 0], [10, 10, 1], [18, 14, 2], [10, 46, 0],
  [46, 10, 1], [46, 46, 2], [26, 26, 0], [34, 34, 1], [31, 20, 2]
];
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const range = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const chest = p => p.h + (p.crouched ? .9 : 1.21);
const active = state => state.match.phase === 'play';

export function createRound(engine, mode, difficulty, showcase, drill = 'duel') {
  const state = engine.init('build');
  if (mode === 'free') state.p.length = 1;
  else Object.assign(state.p[1], { x: 25, y: 28 });
  state.p.forEach((p, i) => {
    p.slot = i && mode === 'cpu' ? DIFFICULTY[difficulty].slot : mode === 'free' ? 1 : 2;
    p.materials = i && mode === 'cpu' ? [65, 55, 45] : mode === 'free' ? [0, 0, 0] : [30, 20, 20];
    p.safeUntil = 0;
    p.readyAt = 0;
  });
  state.nodes = RESOURCES.map(([x, y, material]) => ({ x, y, material, n: 4, flashAt: -10, refillAt: null }));
  state.tiles = showcase.map(tile => ({ ...tile }));
  state.effects = [];
  state.volley = 0;
  state.cues = [];
  state.match = {
    mode, difficulty, drill:Object.hasOwn(CPU_DRILLS,drill)?drill:'duel', phase: mode === 'free' ? 'play' : 'countdown', countdown: 3,
    remaining: ROUND_TIME, winner: null, nextBuild: 1.6, nextJump: 2, nextBurst: 0
  };
  return state;
}

export function createPracticeCourse(state, mode) {
  if(mode==='edit-course') {
    state.tiles=[5,6,7].map((x,index)=>({x,y:6,l:0,r:0,k:1,owner:0,material:index}));
    Object.assign(state.p[0],{x:26,y:23});
    return {edit:true,wallSlots:state.tiles.map(pieceSlot),completed:new Set(),target:3};
  }
  state.tiles=[];
  Object.assign(state.p[0],{x:26,y:22});
  return {edit:false,completed:new Set(),target:3};
}

export function scorePracticeCourse(course, tile, edited) {
  if(!course || course.finished || edited!==course.edit) return;
  const slot=pieceSlot(tile);
  if(edited) {
    if(tile.mask && course.wallSlots.includes(slot)) course.completed.add(slot);
  } else {
    if(tile.k===1) course.completed.add('wall');
    if(tile.k===3) course.completed.add('ramp');
    if(tile.k===2 && tile.l>0) course.completed.add('floor');
  }
  course.finished=course.completed.size===course.target;
}

function cue(state, kind, source, material) {
  state.cues.push({ kind, source, material });
}

function effect(state, x, y, h, material, kind) {
  state.effects.push({ x, y, h, material, kind, at: state.time });
  if (state.effects.length > 28) state.effects.shift();
}

function hasCover(state, physics, player, target) {
  return physics.blocksShot(state, { x: player.x, y: player.y, h: chest(player) },
    target.x, target.y, target.h, .065);
}

function useTool(state, player, seat) {
  if (state.time < player.readyAt) return;
  player.readyAt = state.time + .48;
  player.action = { kind: 'harvest', at: state.time };
  player.harvestAt = state.time + .15;
  cue(state, 'swing', seat, 0);
}

function harvest(state, physics, p, seat) {
  p.harvestAt = undefined;
  const sin = Math.sin(p.a), cos = Math.cos(p.a);
  const candidates = state.nodes.filter(node => {
    const dx = node.x - p.x, dy = node.y - p.y, dist = Math.hypot(dx, dy);
    return node.n && dist <= TOOL_RANGE && p.h < 1.6 &&
      (dist < .75 || (sin * dx + cos * dy) / dist >= .77);
  }).sort((a, b) => range(a, p) - range(b, p));
  const node = candidates.find(target => !hasCover(state, physics, p, { ...target, h: .75 }));
  if (!node) {
    cue(state, 'miss', seat, 0);
    return;
  }
  node.n--;
  node.flashAt = state.time;
  if (!node.n) node.refillAt = state.time + 8;
  p.materials[node.material] += HARVEST_AMOUNT;
  effect(state, node.x, node.y, .82, node.material, 'harvest');
  cue(state, 'harvest', seat, node.material);
}

function toss(state, p, index, aim) {
  if (state.time < p.readyAt) return;
  const item = ITEMS[p.slot - 1];
  const dy = aim.y - p.y, dx = aim.x - p.x;
  const direction = Math.atan2(dx, dy), pitch = Math.atan2(aim.h - chest(p), Math.hypot(dx, dy));
  const plane = Math.cos(pitch);
  p.readyAt = state.time + item.refill;
  p.action = { kind: 'paint', at: state.time };
  const volley = { id: ++state.volley, scored: false };
  for (const offset of item.pattern) {
    state.paint.push({
      x: p.x, y: p.y, h: chest(p), dx: Math.sin(direction + offset) * plane,
      dy: Math.cos(direction + offset) * plane, dz: Math.sin(pitch), life: item.reach / item.speed,
      i: index, slot: p.slot, speed: item.speed, size: item.size, volley
    });
  }
  cue(state, 'paint', index, p.slot);
}

export function useSelected(state, aim, seat = 0) {
  if (!active(state)) return;
  const p = state.p[seat];
  if (p.slot === 1) useTool(state, p, seat);
  else toss(state, p, seat, aim);
}

function finish(state) {
  const [you, cpu] = state.p;
  state.match.winner = you.score === cpu.score ? -1 : you.score > cpu.score ? 0 : 1;
  state.match.phase = 'result';
  state.paint.length = 0;
}

function updatePaint(state, dt, physics) {
  const remaining = [];
  for (const shot of state.paint) {
    if (shot.life <= 0) continue;
    const steps = Math.max(1, Math.ceil(dt * shot.speed / .24)), delta = dt * shot.speed / steps;
    let stopped = false;
    for (let i = 0; i < steps && !stopped; i++) {
      const x = shot.x + shot.dx * delta, y = shot.y + shot.dy * delta, h = shot.h + shot.dz * delta;
      const rival = state.p[1 - shot.i];
      const wall = physics.blocksShot(state, shot, x, y, h, shot.size * .52);
      if (wall || h <= .04 || x < 0 || y < 0 || x > 56 || y > 56) {
        effect(state, x, y, Math.max(.06, h), shot.slot, 'splash');
        stopped = true;
      } else if (rival && Math.hypot(x - rival.x, y - rival.y) < .36 + shot.size &&
          h >= rival.h && h <= chest(rival) + .62) {
        effect(state, x, y, h, shot.slot, 'tag');
        stopped = true;
        if (!shot.volley.scored && rival.safeUntil <= state.time) {
          shot.volley.scored = true;
          rival.safeUntil = state.time + .78;
          state.p[shot.i].score++;
          cue(state, 'tag', shot.i, shot.slot);
        }
      } else {
        shot.x = x;
        shot.y = y;
        shot.h = h;
      }
    }
    shot.life -= dt;
    if (!stopped && shot.life > 0) remaining.push(shot);
  }
  state.paint = remaining;
}

function runCPU(state, dt, physics, building) {
  const match = state.match, tune = DIFFICULTY[match.difficulty];
  const drill=CPU_DRILLS[match.drill];
  const [opponent, bot] = state.p;
  const dx = opponent.x - bot.x, dy = opponent.y - bot.y, distance = Math.hypot(dx, dy);
  const target = { x: opponent.x, y: opponent.y, h: chest(opponent) };
  const cover = distance < 26 && hasCover(state, physics, bot, target);
  const wantYaw = Math.atan2(dx, dy);
  bot.a += clamp(angleDiff(wantYaw, bot.a), -tune.turn * dt, tune.turn * dt);
  const side = Math.floor(state.time / drill.strafe) % 2 ? 'a' : 'd';
  const advance = distance > drill.range + (cover ? 1.6 : 0);
  const moving = new Set(advance ? ['w'] : distance < drill.retreat ? ['s', side] : [side]);
  if (cover) moving.add(side);
  if (match.difficulty === 'hard' && distance > 14) moving.add('shift');
  if (cover && match.nextJump <= state.time) {
    bot.jumpBuffer = .125;
    match.nextJump = state.time + 2.2;
  }
  physics.move(state, bot, key => moving.has(key), dt, tune.speed);

  if (drill.builds && match.nextBuild <= state.time && distance < 27) {
    const type = Math.floor(state.time / tune.build) % 3;
    const selection = { k: [1, 3, 2][type], material: type, rotation: 0 };
    const chosen = placementTarget(bot, { yaw: bot.a + (type === 0 ? -.95 : 0), pitch: .2 }, selection, state.tiles);
    building.place(state, { ...chosen, owner: 1 });
    match.nextBuild = state.time + tune.build * drill.builds;
  }
  if (drill.fires && distance < Math.min(tune.reach, ITEMS[bot.slot - 1].reach) && !cover && Math.abs(angleDiff(wantYaw, bot.a)) < .35 && match.nextBurst <= state.time) {
    const spread = Math.sin(state.time * 6.34) * tune.drift * Math.min(distance, 14);
    const lead = match.difficulty === 'hard' ? distance / 30 : 0;
    toss(state, bot, 1, {
      x: target.x + Math.cos(wantYaw) * spread + opponent.vx * lead,
      y: target.y - Math.sin(wantYaw) * spread + opponent.vy * lead,
      h: target.h + .12 * Math.sin(state.time * 8.9)
    });
    match.nextBurst = state.time + tune.cooldown * drill.fires;
  }
}

export function tickRound(state, keys, yaw, dt, physics, building, axes) {
  advanceRound(state, [{ keys, yaw, axes }], dt, physics, building);
}

export function advanceRound(state, inputs, dt, physics, building) {
  const match = state.match;
  if (match.phase === 'result') return;
  if (match.phase === 'countdown') {
    match.countdown -= dt;
    if (match.countdown > 0) return;
    match.phase = 'play';
    cue(state, 'start', 0, 0);
  }
  state.time += dt;
  for (const [seat, { keys, yaw, axes }] of inputs.entries()) {
    const p = state.p[seat];
    p.a = yaw;
    physics.move(state, p, key => keys.has(key), dt, 1, axes);
    if (p.harvestAt !== undefined && p.harvestAt <= state.time) {
      if (p.slot === 1 && !p.build) harvest(state, physics, p, seat);
      else p.harvestAt = undefined;
    }
  }
  for (const node of state.nodes) {
    if (node.refillAt !== null && node.refillAt <= state.time) {
      node.n = 4;
      node.refillAt = null;
    }
  }
  if (match.mode === 'cpu') {
    runCPU(state, dt, physics, building);
  }
  if (match.mode !== 'free') match.remaining = Math.max(0, match.remaining - dt);
  updatePaint(state, dt, physics);
  state.effects = state.effects.filter(item => state.time - item.at < .56);
  if (match.mode !== 'free' && (!match.remaining || state.p.some(player => player.score >= SCORE_LIMIT))) finish(state);
}

export const harvestLabel = material => '+' + HARVEST_AMOUNT + ' ' + MATERIALS[material].toLowerCase();
