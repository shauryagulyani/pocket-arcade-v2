export const TILE_SIZE = 4;
export const LEVEL_HEIGHT = 3;
export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
export const PIECES = ['Wall', 'Floor', 'Ramp', 'Cone'];
export const MATERIALS = ['Wood', 'Brick', 'Metal'];
export const BUILD_COST = 10;
const ONLINE_LIMIT = 240;
const PRACTICE_LIMIT = 600;
const MAX_LEVEL = 11;
const GRID = 14;
const THICKNESS = [0, 1, .16, .19, .14];
const SURFACE_SLOTS = ['', '', 'floor', 'ramp', 'cone'];
const clamp = (n, low, high) => Math.min(Math.max(n, low), high);
export const gridSize = tile => tile.k === 1 ? 3 : 2;
export const removed = (tile, index) => Boolean((tile.mask || 0) & (1 << index));

export function wallEdge(tile) {
  const [dx, dy] = DIRS[tile.r];
  return { dx, dy, x: (tile.x + .5) * TILE_SIZE + 2 * dx, y: (tile.y + .5) * TILE_SIZE + 2 * dy };
}

export function pieceSlot(tile) {
  if (tile.k !== 1) return `${SURFACE_SLOTS[tile.k]}/${tile.l}/${tile.x}/${tile.y}`;
  const { dx, x, y } = wallEdge(tile);
  return `wall/${tile.l}/${dx ? 'x' : 'y'}/${x}/${y}`;
}

export function sections(tile, includeRemoved = false, split = false) {
  const { dx, dy, x: edgeX, y: edgeY } = wallEdge(tile);
  const level = tile.l * LEVEL_HEIGHT;
  const cx = (tile.x + .5) * TILE_SIZE, cy = (tile.y + .5) * TILE_SIZE;
  const count = ((tile.k === 2 || tile.k === 3) && !tile.mask && !split) ? 1 : gridSize(tile);
  const width = TILE_SIZE / count;
  const result = [];
  for (let row = 0; row < count; row++) {
    for (let col = 0; col < count; col++) {
      const index = row * count + col;
      if (!includeRemoved && removed(tile, index)) continue;
      const u = (col + .5) * width - 2;
      const box = { index, dx, dy, cx, cy, k: tile.k, base: level,
        x: cx + u, y: cy - 2 + (row + .5) * width, halfX: width / 2, halfY: width / 2 };
      if (tile.k === 1) {
        box.x = edgeX + dy * u;
        box.y = edgeY - dx * u;
        box.halfX = dx ? .105 : width / 2;
        box.halfY = dy ? .105 : width / 2;
        box.base += LEVEL_HEIGHT - row - 1;
      }
      result.push(box);
    }
  }
  return result;
}

export function topAt(box, x, y) {
  switch (box.k) {
    case 1: return box.base + 1;
    case 2: return box.base + .018;
    case 3: {
      const along = (x - box.cx) * box.dx + (y - box.cy) * box.dy;
      return box.base + LEVEL_HEIGHT * clamp(.5 + along / TILE_SIZE, 0, 1);
    }
    default: {
      const edge = Math.max(Math.abs(x - box.cx), Math.abs(y - box.cy));
      return box.base + 1.26 * clamp(1 - edge / 2, 0, 1);
    }
  }
}

export const thickness = box => THICKNESS[box.k];

export function isSlope(box) {
  return box.k === 3 || box.k === 4;
}

function crossesSlope(tile, occupied) {
  if (!isSlope(tile)) return false;
  const other = occupied.get(pieceSlot({ ...tile, k: tile.k === 3 ? 4 : 3 }));
  if (!other) return false;
  const ramp = tile.k === 3 ? tile : other;
  const cone = tile.k === 4 ? tile : other;
  const [dx, dy] = DIRS[ramp.r];
  // The ramp clears the cone in its upper half. Any retained cone section
  // in the lower half intersects the ramp near its foot.
  return [0, 1, 2, 3].some(i => !removed(cone, i) && !removed(ramp, i) &&
    ((i % 2 - .5) * dx + (Math.floor(i / 2) - .5) * dy < 0));
}

export function placementTarget(player, look, selection, tiles = []) {
  const aim = (Math.round(look.yaw / (Math.PI / 2)) % 4 + 4) % 4;
  const forwardX = Math.sin(look.yaw), forwardY = Math.cos(look.yaw);
  const distance = clamp((selection.k === 1 ? 3.42 : 4.15) - (look.pitch - .20) * 3.1, 2.45, 5.8);
  const x = player.x + forwardX * distance + forwardY * .78;
  const y = player.y + forwardY * distance - forwardX * .78;
  const rise = -Math.tan(look.pitch) * distance;
  const lift = rise > .86 ? 1 : rise < -2.55 ? -1 : 0;
  const jumping = !player.ground && player.h >= player.buildGround - .18;
  const height = jumping ? player.buildGround : player.h;
  const target = {
    k: selection.k, r: (aim + selection.rotation) % 4, material: selection.material, owner: 0,
    x: clamp(Math.floor(x / TILE_SIZE), 0, GRID - 1),
    y: clamp(Math.floor(y / TILE_SIZE), 0, GRID - 1),
    l: clamp(Math.floor((height + .002) / LEVEL_HEIGHT) + lift, 0, MAX_LEVEL)
  };
  if (!lift && target.l < MAX_LEVEL) {
    const [dx, dy] = DIRS[aim];
    const previousRamp = (offset, level) => tiles.some(tile => tile.k === 3 && tile.r === aim &&
      tile.x === target.x - offset * dx && tile.y === target.y - offset * dy && tile.l === level);
    if (target.l + 2 <= MAX_LEVEL && previousRamp(1, target.l + 1) && previousRamp(2, target.l)) target.l += 2;
    else if (previousRamp(1, target.l)) target.l++;
    // From a ramp crest, aim through the next aligned segment to extend it when in reach.
    const nextX = target.x + dx, nextY = target.y + dy;
    if (target.k === 3 && target.r === aim && previousRamp(0, target.l) &&
        target.l < MAX_LEVEL && nextX >= 0 && nextX < GRID && nextY >= 0 && nextY < GRID) {
      const seamX = (target.x + .5 + .5 * dx) * TILE_SIZE;
      const seamY = (target.y + .5 + .5 * dy) * TILE_SIZE;
      const approachX = (target.x + .5 - .5 * dx) * TILE_SIZE;
      const approachY = (target.y + .5 - .5 * dy) * TILE_SIZE;
      if (Math.hypot(seamX - player.x, seamY - player.y) <= 6.15 &&
          Math.hypot(approachX - player.x, approachY - player.y) <= 2.2 &&
          height >= target.l * LEVEL_HEIGHT - .75 &&
          !tiles.some(tile => tile.k === 3 && tile.x === nextX && tile.y === nextY && tile.l === target.l + 1)) {
        Object.assign(target, { x: nextX, y: nextY, l: target.l + 1 });
      }
    }
  }
  return target;
}

function contactPoints(tile) {
  const points = new Set();
  const add = (x, y, l) => points.add(`${x},${y},${l}`);
  const cx = 4 * tile.x + 2, cy = 4 * tile.y + 2;
  const [dx, dy] = DIRS[tile.r];
  if (tile.k === 1) {
    const edge = wallEdge(tile);
    for (const [i, offset] of [-2, 0, 2].entries()) {
      const x = edge.x + dy * offset, y = edge.y - dx * offset;
      if (!removed(tile, i + 6)) add(x, y, tile.l);
      if (!removed(tile, i)) add(x, y, tile.l + 1);
    }
  } else if (tile.k === 3) {
    for (const box of sections(tile, false, true)) {
      for (const x of [box.x - box.halfX, box.x + box.halfX]) {
        for (const y of [box.y - box.halfY, box.y + box.halfY]) {
          const along = (x - cx) * dx + (y - cy) * dy;
          if (Math.abs(along) === 2) add(x, y, tile.l + Number(along > 0));
        }
      }
    }
  } else {
    for (const box of sections(tile, false, true)) {
      for (const offsetX of [-1, 1]) {
        for (const offsetY of [-1, 1]) add(box.x + offsetX, box.y + offsetY, tile.l);
      }
    }
  }
  return points;
}

function isConnected(tile) {
  const width = gridSize(tile), count = width ** 2;
  const start = Array.from({ length: count }, (_, i) => i).find(i => !removed(tile, i));
  if (start === undefined) return false;
  const reached = new Set([start]);
  for (const index of reached) {
    for (const other of [index - 1, index + 1, index - width, index + width]) {
      if (other >= 0 && other < count && !removed(tile, other) &&
          (Math.floor(index / width) === Math.floor(other / width) || index % width === other % width)) {
        reached.add(other);
      }
    }
  }
  return reached.size === sections(tile, false, true).length;
}

function supportNetwork(tiles) {
  const ports = new Map();
  const reached = new Set();
  const links = tiles.map(tile => contactPoints(tile));
  for (const [i, tile] of tiles.entries()) {
    if (tile.l === 0) reached.add(i);
    for (const point of links[i]) {
      if (!ports.has(point)) ports.set(point, []);
      ports.get(point).push(i);
    }
  }
  const connected = new Set();
  for (const i of reached) {
    for (const point of links[i]) {
      if (connected.has(point)) continue;
      connected.add(point);
      for (const neighbor of ports.get(point)) reached.add(neighbor);
    }
  }
  return { reached, connected };
}

export function createBuilding(physics) {
  let previous = null, occupied, support;
  function sync(tiles) {
    if (tiles === previous) return;
    previous = tiles;
    occupied = new Map(tiles.map(tile => [pieceSlot(tile), tile]));
    support = null;
  }

  function check(state, tile) {
    sync(state.tiles);
    if (state.tiles.length >= (state.match?.mode === 'online' ? ONLINE_LIMIT : PRACTICE_LIMIT)) return 'Structure limit reached';
    if (state.match && state.match.mode !== 'free' && state.p[tile.owner].materials[tile.material] < BUILD_COST) {
      return 'Need ' + BUILD_COST + ' ' + MATERIALS[tile.material].toLowerCase();
    }
    if (occupied.has(pieceSlot(tile))) return 'Space already occupied';
    if (crossesSlope(tile, occupied)) return 'Ramp and cone intersect';
    if (tile.l > 0) {
      support ??= supportNetwork(state.tiles);
      if (![...contactPoints(tile)].some(point => support.connected.has(point))) return 'Needs connected support';
    }
    if (!physics.permitsPlacement(state, tile)) return 'Player in the way';
    return '';
  }

  function place(state, tile) {
    const reason = check(state, tile);
    if (reason) return reason;
    if (state.match && state.match.mode !== 'free') state.p[tile.owner].materials[tile.material] -= BUILD_COST;
    state.tiles = [...state.tiles, { ...tile, placedAt: state.time }];
    return '';
  }

  function edit(state, original, mask) {
    const index = state.tiles.indexOf(original);
    if (index < 0) return 'Structure is gone';
    if (!Number.isInteger(mask) || mask < 0 || mask >= 1 << gridSize(original) ** 2) return 'Invalid edit pattern';
    if ((original.mask || 0) === mask) return '';
    const changed = { ...original, mask };
    if (!isConnected(changed)) return 'Leave one connected shape';
    sync(state.tiles);
    if (crossesSlope(changed, occupied)) return 'Ramp and cone intersect';
    if (!physics.permitsPlacement(state, changed)) return 'Player in the way';
    const updated = state.tiles.slice();
    updated[index] = changed;
    const next = supportNetwork(updated);
    support ??= supportNetwork(state.tiles);
    if ([...support.reached].some(i => !next.reached.has(i))) return 'This edit would remove support';
    state.tiles = updated;
    return '';
  }

  return { check, place, edit };
}
