
import { advanceRound, useSelected } from './arcade.js?v=8.2';
import { gridSize, pieceSlot, placementTarget, wallEdge } from './building.js?v=8.2';

const BUTTONS = ['w', 'a', 's', 'd', 'shift', 'crouch'];
const TAU = Math.PI * 2;
const round = value => Number(value.toFixed(5));
const angle = value => Math.atan2(Math.sin(value), Math.cos(value));
const safeInteger = (value, min, max) => Number.isInteger(value) && value >= min && value <= max;
const inRange = (value, min, max) => Number.isFinite(value) && value >= min && value <= max;
const neutral = { keys: 0, yaw: 0, pitch: .2, slot: 2, build: false, actions: [] };

export function encodeControls(keys, yaw, pitch, slot, build, axes) {
  let mask = 0;
  BUTTONS.forEach((key, bit) => { if (keys.has(key)) mask |= 1 << bit; });
  return { keys: mask, yaw: round(angle(yaw)), pitch: round(pitch), slot, build,
    ...(axes && { mx:Math.round(axes[0]*100), my:Math.round(axes[1]*100) }) };
}

function validControls(control) {
  return control && safeInteger(control.keys, 0, 63) && inRange(control.yaw, -TAU, TAU) &&
    inRange(control.pitch, -.36, .83) && safeInteger(control.slot, 1, 6) && typeof control.build === 'boolean' &&
    (control.mx === undefined && control.my === undefined || safeInteger(control.mx,-100,100) && safeInteger(control.my,-100,100));
}

function equip(player, control) {
  if (player.slot !== control.slot || player.build !== control.build) {
    player.action = undefined;
    player.harvestAt = undefined;
  }
  player.slot = control.slot;
  player.build = control.build;
}

function actionAim(player, control, action) {
  const { x, y, h } = action;
  if (!inRange(x, -40, 96) || !inRange(y, -40, 96) || !inRange(h, -32, 64)) return null;
  const dx = x - player.x, dy = y - player.y;
  const flat = Math.hypot(dx, dy);
  const pitch = Math.atan2(h - player.h - 1.21, flat);
  if (flat < .5 || flat > 44 || Math.abs(angle(Math.atan2(dx, dy) - control.yaw)) > 1.05 ||
      Math.abs(pitch + control.pitch) > .9) return null;
  return { x, y, h };
}

function applyAction(state, seat, command, physics, builds) {
  const control = command.control;
  if (!validControls(control) || state.match.phase !== 'play') return;
  const player = state.p[seat];
  equip(player, control);
  player.a = control.yaw;
  if (command.kind === 'jump') {
    player.jumpBuffer = .125;
  } else if (command.kind === 'use' && !player.build) {
    const aim = player.slot === 1 ? {} : actionAim(player, control, command);
    if (aim) useSelected(state, aim, seat);
  } else if (command.kind === 'place' && player.build) {
    if (!safeInteger(command.k, 1, 4) || !safeInteger(command.rotation, 0, 3) ||
        !safeInteger(command.material, 0, 2)) return;
    const tile = placementTarget(player, control, command, state.tiles);
    // Revalidate on the host without moving the build to another cell in transit.
    const cellMatches = command.cell === undefined || (Array.isArray(command.cell) && command.cell.length === 3 &&
      command.cell[0] === tile.x && command.cell[1] === tile.y && command.cell[2] === tile.l);
    const reason = !cellMatches ? 'Aim moved before placement' :
      builds.place(state, { ...tile, owner: seat });
    state.cues.push({ kind: reason ? 'blockedBuild' : 'build', source: seat, material: tile.material,
      ...(reason && { reason, command: command.id }) });
  } else if (command.kind === 'edit' && player.build) {
    const tile = state.tiles.find(piece => pieceSlot(piece) === command.tile);
    if (!tile || tile.owner !== seat || tile.k === 3 || (tile.mask || 0) !== command.previous ||
        !safeInteger(command.mask, 0, (1 << gridSize(tile) ** 2) - 1)) return;
    const { x, y } = tile.k === 1 ? wallEdge(tile) : { x: (tile.x + .5) * 4, y: (tile.y + .5) * 4 };
    const h = tile.l * 3 + (tile.k === 1 ? 1.5 : .2);
    const eye = player.h + 1.42;
    if (Math.hypot(x - player.x, y - player.y, h - eye) > 11.5 ||
        physics.blocksShot(state, { x: player.x, y: player.y, h: eye }, x, y, h, .04, tile)) return;
    const result = builds.edit(state, tile, command.mask);
    state.cues.push({ kind: result ? 'blockedEdit' : 'edit', source: seat, material: tile.material ?? 0 });
  }
}

const nodeStamp = nodes => nodes.map(node => node.n + ':' + node.flashAt + ':' + node.refillAt).join('|');

function frameFor(state, events) {
  return { time: state.time, p: state.p, match: state.match, paint: state.paint,
    effects: state.effects, volley: state.volley, events };
}

function restore(base, frame, world) {
  const volleys = new Map();
  for (const shot of frame.paint) {
    if (!volleys.has(shot.volley.id)) volleys.set(shot.volley.id, shot.volley);
    shot.volley = volleys.get(shot.volley.id);
  }
  return Object.assign(base, frame, world, { cues: [] });
}

function interpolate(target, old, dt) {
  return { ...target, p: target.p.map((p, i) => {
    const last = old.p[i];
    const gain = 1 - Math.exp(-dt * 13);
    if (Math.hypot(p.x - last.x, p.y - last.y, p.h - last.h) > 9) return p;
    return { ...p, x: last.x + (p.x - last.x) * gain, y: last.y + (p.y - last.y) * gain,
      h: last.h + (p.h - last.h) * gain, a: last.a + angle(p.a - last.a) * gain };
  }) };
}

export function createOnlineMatch(createState, physics, builds) {
  let room, state, view, local = neutral, guest, guestAt = 0;
  let knownFrame = -1, knownWorld = -1, ack = 0, localCursor = 0, sequence = Date.now() * 1000;
  let world, lastTiles, lastNodes, lastInput, pending = [], events = [], heard = 0, eventId = 0, notifications = [];
  let frameDirty = false;

  function reset(next) {
    state = createState();
    view = null;
    pending = [];
    guest = undefined;
    knownFrame = knownWorld = -1;
    ack = next.ack || 0;
    sequence = Math.max(sequence, ack);
    localCursor = sequence;
    lastInput = lastTiles = lastNodes = world = undefined;
    notifications = [];
    events = [];
    heard = eventId = 0;
    frameDirty = true;
  }

  function receive(next) {
    const changed = !room || next.code !== room.code || next.round !== room.round;
    if (changed) reset(next);
    room = next;
    if (room.seat === 1) {
      ack = next.ack;
      pending = pending.filter(command => command.id > ack);
    }
    if (next.world) {
      world = next.world;
      knownWorld = next.worldRev;
    }
    if (next.frame && world) {
      if (room.seat === 1 || changed) {
        state = restore(state, next.frame, world);
        for (const event of next.frame.events || []) {
          if (event.id > heard) notifications.push(event);
          heard = Math.max(heard, event.id);
        }
        events = next.frame.events || [];
        eventId = heard;
        lastTiles = state.tiles;
        lastNodes = nodeStamp(state.nodes);
      }
      knownFrame = next.frameRev;
    }
    if (room.seat === 0 && validControls(next.input)) {
      guest = next.input;
      guestAt = performance.now();
    }
  }

  function connected() {
    return room?.phase === 'playing' && Number.isFinite(room.peerAge) && room.peerAge < 5;
  }

  function command(kind, extra = {}, control = local) {
    if (!connected() || state.match.phase !== 'play' || !validControls(local) || pending.length >= 12) return false;
    pending.push({ kind, ...extra, control, id: ++sequence });
    return sequence;
  }

  function tick(control, dt, syncHealthy) {
    local = control;
    if (!state) return;
    if (room.seat === 0 && connected() && syncHealthy) {
      const remote = guest && room.peerAge < .75 && performance.now() - guestAt < 650 ? guest :
        { ...neutral, yaw: state.p[1].a, slot: state.p[1].slot, build: !!state.p[1].build };
      for (const act of remote.actions || []) {
        if (!safeInteger(act.id, ack + 1, Number.MAX_SAFE_INTEGER)) continue;
        applyAction(state, 1, act, physics, builds);
        ack = act.id;
      }
      for (const act of pending) {
        if (act.id <= localCursor) continue;
        applyAction(state, 0, act, physics, builds);
        localCursor = act.id;
      }
      pending = [];
      const input = [local, remote].map((item, i) => {
        equip(state.p[i], item);
        return { yaw: item.yaw, keys: new Set(BUTTONS.filter((_, bit) => item.keys & (1 << bit))),
          axes: item.mx === undefined ? undefined : [item.mx/100,item.my/100] };
      });
      advanceRound(state, input, dt, physics, builds);
      for (const event of state.cues) {
        const entry = { ...event, id: ++eventId };
        events.push(entry);
        notifications.push(entry);
      }
      state.cues.length = 0;
      if (events.length > 24) events = events.slice(-24);
      frameDirty = true;
    }
    if (!view || room.seat === 0) view = state;
    else view = interpolate(state, view, dt);
    return view;
  }

  function request() {
    const payload = { round: room.round, knownFrame, knownWorld };
    if (room.phase !== 'playing') return payload;
    if (room.seat === 1) {
      const input = { ...local, actions: pending };
      const stamp = JSON.stringify(input);
      if (stamp !== lastInput || pending.length) payload.input = structuredClone(input);
    } else if (frameDirty && (connected() || state.match.phase === 'result')) {
      payload.frame = structuredClone(frameFor(state, events));
      payload.ack = ack;
      if (state.tiles !== lastTiles || nodeStamp(state.nodes) !== lastNodes) {
        payload.world = { tiles: state.tiles, nodes: structuredClone(state.nodes) };
      }
    }
    return payload;
  }

  function sent(payload, reply) {
    if (payload.round !== reply.round) return;
    if (payload.input) lastInput = JSON.stringify(payload.input);
    if (payload.world) {
      lastTiles = payload.world.tiles;
      lastNodes = nodeStamp(payload.world.nodes);
    }
    if (payload.frame) {
      knownFrame = reply.frameRev;
      knownWorld = reply.worldRev;
    }
    if (payload.frame && payload.frame.time === state.time && payload.frame.match.phase === state.match.phase) frameDirty = false;
  }

  function takeEvents() {
    return notifications.splice(0);
  }

  return { receive, connected, command, tick, request, sent, takeEvents, placementState: () => state };
}
