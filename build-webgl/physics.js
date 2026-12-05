import { ARENA_SIZE } from './world.js';
import { sections, isSlope, thickness, topAt, TILE_SIZE, LEVEL_HEIGHT } from './building.js?v=8.3';

export const WALK_SPEED = 4.4;
export const SPRINT_SPEED = 7.6;
export const CROUCH_SPEED = 2.35;
const BODY_RADIUS = .32;
export const STANDING = 1.78;
const CROUCHING = 1.40;
const WALK_STEP = .17;
const GRAVITY = 21;
const JUMP_SPEED = 8;
const EPSILON = .002;
const FLOOR_LIP = .018;
const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
const ease = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt));

function overlaps(box, x, y, radius) {
  const dx = Math.max(0, Math.abs(x - box.x) - box.halfX);
  const dy = Math.max(0, Math.abs(y - box.y) - box.halfY);
  return dx * dx + dy * dy <= radius * radius;
}

function rampSpan(box, x, y, radius) {
  const sideways = box.dx ? y : x;
  const center = box.dx ? box.y : box.x;
  const half = box.dx ? box.halfY : box.halfX;
  const outside = Math.max(0, Math.abs(sideways - center) - half);
  const reach = Math.sqrt(Math.max(0, radius * radius - outside * outside));
  const along = box.dx ? x : y;
  const middle = box.dx ? box.x : box.y;
  const halfLength = box.dx ? box.halfX : box.halfY;
  const a = clamp(along - reach, middle - halfLength, middle + halfLength);
  const b = clamp(along + reach, middle - halfLength, middle + halfLength);
  const first = topAt(box, box.dx ? a : x, box.dx ? y : a);
  const second = topAt(box, box.dx ? b : x, box.dx ? y : b);
  const low = Math.min(first, second), high = Math.max(first, second);
  return [low - thickness(box), high];
}

function intersects(box, x, y, feet, height, radius, rampVolume = false) {
  if (!overlaps(box, x, y, radius)) return false;
  if (rampVolume && box.k === 3) {
    const [bottom, top] = rampSpan(box, x, y, radius);
    return feet < top - EPSILON && feet + height > bottom + EPSILON;
  }
  const top = topAt(box, x, y);
  return feet < top - EPSILON && feet + height > top - thickness(box) + EPSILON;
}

function parallelSeam(ramp, other) {
  if (other.k !== 3 || other.dx !== ramp.dx || other.dy !== ramp.dy || other.base !== ramp.base) return false;
  if (ramp.tile === other.tile) return true;
  const dx = other.cx - ramp.cx, dy = other.cy - ramp.cy;
  return dx * ramp.dx + dy * ramp.dy === 0 && Math.abs(dx * ramp.dy - dy * ramp.dx) === TILE_SIZE;
}

function leadsTo(ramp, floor) {
  const nextLevel = ramp.base + LEVEL_HEIGHT;
  return (floor.k === 2 || floor.k === 3 && floor.dx === ramp.dx && floor.dy === ramp.dy) &&
    Math.abs(floor.base - nextLevel) < EPSILON &&
    Math.abs(floor.cx - ramp.cx - TILE_SIZE * ramp.dx) < EPSILON &&
    Math.abs(floor.cy - ramp.cy - TILE_SIZE * ramp.dy) < EPSILON;
}

function meetsCrest(ramp, wall) {
  if (wall.k !== 1 || wall.dx && !ramp.dx || wall.dy && !ramp.dy) return false;
  const forward = (wall.x - ramp.cx) * ramp.dx + (wall.y - ramp.cy) * ramp.dy;
  const sideways = (wall.x - ramp.cx) * ramp.dy - (wall.y - ramp.cy) * ramp.dx;
  return Math.abs(forward - TILE_SIZE / 2) < EPSILON && Math.abs(sideways) < TILE_SIZE / 2 &&
    Math.abs(wall.base + 1 - ramp.base - LEVEL_HEIGHT) < EPSILON;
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
    const supportsAt = (x, y, feet) => nearby.find(box => {
      if (box.k !== 3 || !overlaps(box, x, y, EPSILON)) return false;
      const rise = feet - topAt(box, x, y);
      return rise >= -EPSILON && rise <= FLOOR_LIP + EPSILON;
    });
    function blocksBody(box, x, y, feet, height, supportingRamp, groundedRamp = supportingRamp) {
      if (box === supportingRamp || box === groundedRamp) return false;
      // Let the body reach the low edge before its centre steps onto the slope.
      if (box.k === 3 && feet >= box.base - EPSILON &&
          (x - box.cx) * box.dx + (y - box.cy) * box.dy <= -TILE_SIZE / 2 + EPSILON) return false;
      if (supportingRamp && (leadsTo(supportingRamp, box) || meetsCrest(supportingRamp, box)) &&
          supportingRamp.base + LEVEL_HEIGHT - feet < (BODY_RADIUS + .105) * LEVEL_HEIGHT / TILE_SIZE + .04) return false;
      if (supportingRamp && (parallelSeam(supportingRamp, box) || box.k === 3 && leadsTo(box, supportingRamp))) return false;
      return intersects(box, x, y, feet, height, BODY_RADIUS, box.k === 3);
    }
    const support = supportsAt(p.x, p.y, p.h);
    const blockedAt = height => nearby.some(box => blocksBody(box, p.x, p.y, p.h, height, support));
    // Body contact with a side or seam is not overhead clearance.
    p.crouched = has('crouch') || (blockedAt(STANDING) && !blockedAt(CROUCHING));
    p.sprinting = !p.crouched && has('shift') && input > 0;
    const height = p.crouched ? CROUCHING : STANDING;
    const speed = speedScale * (p.crouched ? CROUCH_SPEED : p.sprinting ? SPRINT_SPEED : WALK_SPEED) / Math.max(1,input);
    const response = p.ground ? (input ? 21 : 30) : (input ? 7 : 2.5);
    p.vx = ease(p.vx || 0, (sine * forward + cosine * right) * speed, response, dt);
    p.vy = ease(p.vy || 0, (cosine * forward - sine * right) * speed, response, dt);
    if (!input && Math.hypot(p.vx, p.vy) < .025) p.vx = p.vy = 0;
    if (p.ground) p.buildGround = p.h;
    if (p.jumpBuffer > 0 && p.grace > 0 && !p.crouched) {
      p.v = JUMP_SPEED;
      p.ground = false;
      p.jumpBuffer = p.grace = 0;
    }
    if (!dt) return;

    function stepTo(x, y) {
      const stepUp = p.ground ? WALK_STEP : EPSILON;
      let feet = p.h;
      for (const box of nearby) {
        const top = topAt(box, x, y);
        // Meet the shallow lip of a flat floor before the rounded body catches its edge.
        const radius = p.ground && box.k === 2 && top <= p.h + .035 ? BODY_RADIUS : EPSILON;
        if (top <= p.h + stepUp && overlaps(box, x, y, radius)) feet = Math.max(feet, top);
      }
      // Feet follow the descent during the vertical step. Until then, the same
      // ramp can still touch the uphill side of the body's footprint.
      const downhill = p.ground && supportsAt(p.x, p.y, p.h);
      const ramp = supportsAt(x, y, feet) || (p.ground && nearby.find(box => box.k === 3 &&
        overlaps(box, x, y, EPSILON) && feet >= topAt(box, x, y) && feet - topAt(box, x, y) <= stepUp &&
        (box === downhill || nearby.some(floor => (leadsTo(box, floor) || meetsCrest(box, floor)) &&
          overlaps(floor, p.x, p.y, BODY_RADIUS) && Math.abs(topAt(floor, p.x, p.y) - p.h) <= EPSILON))));
      if (nearby.some(box => blocksBody(box, x, y, feet, height, ramp, downhill))) return false;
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
        const contactRadius = isSlope(box) || (downhill && (leadsTo(downhill, box) || meetsCrest(downhill, box))) ? .025 : BODY_RADIUS;
        const top = topAt(box, p.x, p.y);
        if (top <= p.h + EPSILON && overlaps(box, p.x, p.y, contactRadius)) floor = Math.max(floor, top);
        if (rising && overlaps(box, p.x, p.y, BODY_RADIUS)) {
          const bottom = box.k === 3 ? rampSpan(box, p.x, p.y, BODY_RADIUS)[0] : top - thickness(box);
          if (bottom >= p.h + height - EPSILON) ceiling = Math.min(ceiling, bottom - height);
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
        p.buildGround = floor;
      } else {
        p.h = candidate;
        p.v -= GRAVITY * slice;
        p.ground = false;
      }
    }
  }

  function permitsPlacement(state, tile) {
    const parts = sections(tile);
    return !state.p.some(p => parts.some(box => {
      if (box.k === 2 && p.ground && p.h >= box.base - EPSILON) return false;
      return intersects(box, p.x, p.y, p.h, p.crouched ? CROUCHING : STANDING, BODY_RADIUS, true);
    }));
  }

  function cameraClearance(origin, direction, reach) {
    const candidates = query(origin.x,-origin.z,reach+.23);
    const samples = Math.ceil(reach / .095);
    for (let i = 1; i <= samples; i++) {
      const distance = reach * i / samples;
      const x = origin.x + direction.x * distance, y = -(origin.z + direction.z * distance);
      const height = origin.y + direction.y * distance;
      if (height < .26 || candidates.some(box => intersects(box, x, y, height - .17, .34, .21, true))) {
        return Math.max(0, distance - .16);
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
