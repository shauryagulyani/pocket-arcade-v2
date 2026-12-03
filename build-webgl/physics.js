import { ARENA_SIZE } from './world.js';
import { sections, isSlope, thickness, topAt, TILE_SIZE, LEVEL_HEIGHT } from './building.js';

export const WALK_SPEED = 4.4;
export const SPRINT_SPEED = 7.6;
export const CROUCH_SPEED = 2.35;
const BODY_RADIUS = .32;
const STANDING = 1.94;
const CROUCHING = 1.53;
const GRAVITY = 21;
const JUMP_SPEED = 8;
const EPSILON = .002;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ease = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

function overlaps(box, x, y, radius) {
  const dx = Math.max(0, Math.abs(x - box.x) - box.halfX);
  const dy = Math.max(0, Math.abs(y - box.y) - box.halfY);
  return dx * dx + dy * dy <= radius * radius;
}

function intersects(box, x, y, feet, height, radius) {
  if (!overlaps(box, x, y, radius)) return false;
  const top = topAt(box, x, y);
  return feet < top - EPSILON && feet + height > top - thickness(box) + EPSILON;
}

function leadsTo(ramp, floor) {
  return floor.k === 2 && Math.abs(topAt(floor, floor.x, floor.y) - (ramp.base + LEVEL_HEIGHT)) < .035 &&
    Math.abs(floor.cx - ramp.cx - TILE_SIZE * ramp.dx) < EPSILON &&
    Math.abs(floor.cy - ramp.cy - TILE_SIZE * ramp.dy) < EPSILON;
}

export function createPhysics() {
  let source, tiles = [], buckets = new Map();
  const cell = value => Math.floor(value / TILE_SIZE);
  const key = (x,y) => 64*x+y;

  function sync(current) {
    if (source === current && tiles.length === current.length) return;
    if (tiles.length === current.length && tiles.every((tile,i) => tile === current[i])) { source=current; return; }
    source=current;
    tiles=current.slice();
    buckets.clear();
    for(const tile of current) for(const section of sections(tile)) {
      const box={...section,tile};
      for(let x=cell(box.x-box.halfX);x<=cell(box.x+box.halfX);x++) {
        for(let y=cell(box.y-box.halfY);y<=cell(box.y+box.halfY);y++) {
          const id=key(x,y);
          if(!buckets.has(id)) buckets.set(id,[]);
          buckets.get(id).push(box);
        }
      }
    }
  }

  function query(x,y,radius,ignore) {
    const found=new Set();
    for(let a=cell(x-radius);a<=cell(x+radius);a++) {
      for(let b=cell(y-radius);b<=cell(y+radius);b++) {
        for(const box of buckets.get(key(a,b)) || []) {
          if(box.tile!==ignore && overlaps(box,x,y,radius)) found.add(box);
        }
      }
    }
    return [...found];
  }

  function move(state, p, has, dt, speedScale = 1, axes) {
    sync(state.tiles);
    const nearby = query(p.x,p.y,1.3);
    const right = axes?.[0] ?? Number(has('d')) - Number(has('a'));
    const forward = axes?.[1] ?? Number(has('w')) - Number(has('s'));
    const input = Math.hypot(right, forward);
    const sine = Math.sin(p.a), cosine = Math.cos(p.a);
    p.jumpBuffer = Math.max(0, (p.jumpBuffer || 0) - dt);
    p.grace = p.ground ? .085 : Math.max(0, (p.grace || 0) - dt);
    p.landing = Math.max(0, (p.landing || 0) - dt);
    const canStand = !nearby.some(box => intersects(box, p.x, p.y, p.h, STANDING, BODY_RADIUS));
    p.crouched = has('crouch') || !canStand;
    p.sprinting = !p.crouched && has('shift') && input > 0;
    const height = p.crouched ? CROUCHING : STANDING;
    const speed = speedScale * (p.crouched ? CROUCH_SPEED : p.sprinting ? SPRINT_SPEED : WALK_SPEED) / Math.max(1,input);
    const response = p.ground ? (input ? 21 : 30) : (input ? 7 : 2.5);
    p.vx = ease(p.vx || 0, (sine * forward + cosine * right) * speed, response, dt);
    p.vy = ease(p.vy || 0, (cosine * forward - sine * right) * speed, response, dt);
    if (!input && Math.hypot(p.vx, p.vy) < .025) p.vx = p.vy = 0;
    if (p.jumpBuffer > 0 && p.grace > 0 && !p.crouched) {
      p.v = JUMP_SPEED;
      p.ground = false;
      p.jumpBuffer = p.grace = 0;
    }
    if (!dt) return;

    function stepTo(x, y) {
      const stepUp = p.ground ? .105 : EPSILON;
      let feet = p.h;
      for (const box of nearby) {
        const top = topAt(box, x, y);
        // Meet the shallow lip of a flat floor before the rounded body catches its edge.
        const radius = p.ground && box.k === 2 && top <= p.h + .035 ? BODY_RADIUS : EPSILON;
        if (top <= p.h + stepUp && overlaps(box, x, y, radius)) feet = Math.max(feet, top);
      }
      // The leading edge of the body reaches a connected floor before the feet.
      const ramp = p.ground && nearby.find(box => box.k === 3 && overlaps(box, x, y, EPSILON) &&
        Math.abs(topAt(box, x, y) - feet) <= .105);
      const continuous = box => ramp && leadsTo(ramp, box) &&
        topAt(box, x, y) - feet < BODY_RADIUS * LEVEL_HEIGHT / TILE_SIZE + .06;
      if (nearby.some(box => !continuous(box) && intersects(box, x, y, feet, height, BODY_RADIUS))) return false;
      p.x = x;
      p.y = y;
      p.h = feet;
      return true;
    }

    const steps = Math.ceil(dt * 120), slice = dt / steps;
    for (let i = 0; i < steps; i++) {
      const x = clamp(p.x + p.vx * slice, BODY_RADIUS, ARENA_SIZE - BODY_RADIUS);
      const y = clamp(p.y + p.vy * slice, BODY_RADIUS, ARENA_SIZE - BODY_RADIUS);
      if (!stepTo(x, y)) {
        if (!stepTo(x, p.y)) p.vx = 0;
        if (!stepTo(p.x, y)) p.vy = 0;
      }
      const rising = p.v > 0;
      const candidate = p.h + p.v * slice - .5 * GRAVITY * slice * slice;
      let floor = 0, ceiling = Infinity;
      const followSlope = p.ground ? .125 : EPSILON;
      const downhill = p.ground && nearby.find(box => box.k === 3 && overlaps(box, p.x, p.y, .025) &&
        p.h - topAt(box, p.x, p.y) <= followSlope && topAt(box, p.x, p.y) <= p.h + EPSILON);
      for (const box of nearby) {
        const contactRadius = isSlope(box) || (downhill && leadsTo(downhill, box)) ? .025 : BODY_RADIUS;
        const top = topAt(box, p.x, p.y);
        const bottom = top - thickness(box);
        if (top <= p.h + EPSILON && overlaps(box, p.x, p.y, contactRadius)) floor = Math.max(floor, top);
        if (rising && overlaps(box, p.x, p.y, BODY_RADIUS) && bottom >= p.h + height - EPSILON) {
          ceiling = Math.min(ceiling, bottom - height);
        }
      }
      if (rising && candidate >= ceiling) {
        p.h = Math.max(p.h, ceiling - EPSILON);
        p.v = 0;
        p.ground = false;
      } else if (!rising && (candidate <= floor || p.h - floor <= followSlope)) {
        if (!p.ground && p.v < -2.2) {
          p.landing = clamp(-p.v / 45, .085, .24);
        }
        p.h = floor;
        p.v = 0;
        p.ground = true;
      } else {
        p.h = candidate;
        p.v -= GRAVITY * slice;
        p.ground = false;
      }
    }
  }

  function permitsPlacement(state, tile) {
    const parts = sections(tile);
    return !state.p.some(p => parts.some(box => intersects(box, p.x, p.y, p.h, p.crouched ? CROUCHING : STANDING, BODY_RADIUS)));
  }

  function cameraClearance(origin, direction, reach) {
    const candidates = query(origin.x,-origin.z,reach+.23);
    const samples = Math.ceil(reach / .095);
    for (let i = 1; i <= samples; i++) {
      const distance = reach * i / samples;
      const x = origin.x + direction.x * distance, y = -(origin.z + direction.z * distance);
      const height = origin.y + direction.y * distance;
      if (height < .26 || candidates.some(box => intersects(box, x, y, height - .17, .34, .21))) {
        return Math.max(.16, distance - .16);
      }
    }
    return reach;
  }

  function blocksShot(state, shot, x, y, h = shot.h, radius = .075, ignore = null) {
    sync(state.tiles);
    const length = Math.hypot(x - shot.x, y - shot.y, h - shot.h);
    const count = Math.ceil(length / .12) || 1;
    const nearby = query(shot.x,shot.y,length+radius,ignore);
    for (let i = 1; i <= count; i++) {
      const u = i / count;
      const px = shot.x + (x - shot.x) * u, py = shot.y + (y - shot.y) * u;
      const height = shot.h + (h - shot.h) * u;
      if (nearby.some(box => intersects(box, px, py, height - radius, 2 * radius, radius))) return true;
    }
    return false;
  }

  return { sync, move, permitsPlacement, cameraClearance, blocksShot };
}
