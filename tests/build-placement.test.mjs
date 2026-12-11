import test from 'node:test';
import assert from 'node:assert/strict';
import { createBuilding, DIRS, pieceSlot, placementTarget } from '../build-webgl/building.js';
import { createPhysics } from '../build-webgl/physics.js';
import { createOnlineMatch, encodeControls } from '../build-webgl/online-match.js';
import { createRound, createPracticeCourse, scorePracticeCourse, tickRound } from '../build-webgl/arcade.js';
import { createCamera } from '../build-webgl/camera.js';

const piece = (k, { x = 6, y = 6, l = 0, r = 0, mask = 0 } = {}) =>
  ({ k, x, y, l, r, mask, material: 0, owner: 0 });
const arena = (tiles = [], p = []) => ({ tiles, p, time: 0 });
const player = (x, y, h = 0, a = 0) => ({ x, y, h, a, v: 0, ground: true, score:0 });
const setup = () => {
  const physics = createPhysics();
  return { physics, builds: createBuilding(physics) };
};
const noKeys = () => false;

test('the shoulder camera clears a wall and smoothly returns after turning away',()=>{
  const view=createCamera();
  let blocked=true;
  const physics={cameraClearance(_origin,direction,reach){
    return blocked && direction.x>0 ? .5 : reach;
  }};
  const rider=player(12,10);
  for(let i=0;i<55;i++) view.update(rider,{yaw:0,pitch:.2},1/60,physics);
  assert.ok(view.camera.position.x<rider.x-.7);
  blocked=false;
  view.update(rider,{yaw:0,pitch:.2},1/60,physics);
  assert.ok(view.camera.position.x<rider.x);
  for(let i=0;i<55;i++) view.update(rider,{yaw:0,pitch:.2},1/60,physics);
  assert.ok(view.camera.position.x>rider.x+.7);
});

for (const [kind, name] of [[3, 'ramp'], [4, 'cone']]) {
  for (const rotation of [0, 1, 2, 3]) {
    test(`floor and ${name} coexist in either order, rotation ${rotation}`, () => {
      for (const pair of [[piece(2), piece(kind, { r: rotation })], [piece(kind, { r: rotation }), piece(2)]]) {
        const { builds } = setup();
        const state = arena();
        for (const tile of pair) {
          assert.equal(builds.check(state, tile), '');
          assert.equal(builds.place(state, tile), '');
        }
        assert.equal(new Set(state.tiles.map(pieceSlot)).size, 2);
        assert.equal(builds.check(state, { ...pair[0], r: (rotation + 1) % 4 }), 'Space already occupied');
      }
    });
  }
}

test('each wall edge can frame floors, ramps and cones, with no duplicate shared edge', () => {
  for (const surface of [[2], [3], [4], [2, 3], [2, 4]]) {
    const { builds } = setup();
    const state = arena();
    for (const k of surface) assert.equal(builds.place(state, piece(k)), '');
    for (const [r, [dx, dy]] of DIRS.entries()) {
      assert.equal(builds.place(state, piece(1, { r })), '');
      assert.equal(builds.check(state, piece(1, { x: 6 + dx, y: 6 + dy, r: (r + 2) % 4 })),
        'Space already occupied');
    }
    assert.equal(state.tiles.length, 4 + surface.length);
  }
});

test('ramp/cone intersection follows orientation and edits, and compatible edits cannot restore the overlap', () => {
  for (const [r, mask] of [3, 5, 12, 10].entries()) {
    const { builds } = setup();
    const ramp = piece(3, { r });
    const full = piece(4);
    const trimmed = piece(4, { mask });
    assert.equal(builds.check(arena([ramp]), full), 'Ramp and cone intersect');
    assert.equal(builds.check(arena([full]), ramp), 'Ramp and cone intersect');
    assert.equal(builds.check(arena([ramp]), trimmed), '');
    assert.equal(builds.check(arena([trimmed]), ramp), '');
    assert.equal(builds.check(arena([trimmed]), { ...ramp, r: (r + 2) % 4 }), 'Ramp and cone intersect');
    assert.equal(builds.edit(arena([ramp, trimmed]), trimmed, 0), 'Ramp and cone intersect');
    assert.equal(builds.place(arena([ramp, trimmed]), piece(2)), '');
  }
});

for (const [r, [dx, dy]] of DIRS.entries()) {
  test(`connected levels and stable airborne snapping, rotation ${r}`, () => {
    const { builds } = setup();
    const state = arena();
    const climb = (offset, k, l) => piece(k, { x: 6 + dx * offset, y: 6 + dy * offset, r, l });
    const yaw = r * Math.PI / 2;
    for (let l = 0; l < 4; l++) {
      assert.equal(builds.place(state, climb(l, 2, l)), '');
      assert.equal(builds.place(state, climb(l, 3, l)), '');
      assert.equal(builds.place(state, climb(l, 1, l)), '');
      if (l === 3) break;
      const p = player(26 + dx * l * 4, 26 + dy * l * 4, l * 3 + 2.7, yaw);
      const rotation = 1;
      const aim = { yaw, pitch: .2 };
      const grounded = placementTarget(p, aim, { k: 3, rotation, material: 0 }, state.tiles);
      assert.deepEqual([grounded.x, grounded.y, grounded.l, grounded.r],
        [6 + (l + 1) * dx, 6 + (l + 1) * dy, l + 1, (r + 1) % 4]);
      const airborne = { ...p, h: p.h + 1.3, ground: false, buildGround: p.h };
      assert.deepEqual(placementTarget(airborne, aim, { k: 3, rotation, material: 0 }, state.tiles), grounded);
    }
    assert.equal(builds.check(state, piece(2, { x: 0, y: 0, l: 11 })), 'Needs connected support');
  });

  test(`floor and ramp transitions release crouch, rotation ${r}`, () => {
    for (const axes of [undefined, [0, 1]]) {
      const { physics } = setup();
      const p = player(26 - 3.4 * dx, 26 - 3.4 * dy, 0, r * Math.PI / 2);
      const tiles = [piece(2), piece(3, { r }), piece(2, { x: 6 + dx, y: 6 + dy, l: 1 })];
      const state = arena(tiles, [p]);
      physics.move(state, p, key => key === 'crouch', 1 / 120);
      assert.equal(p.crouched, true);
      for (let i = 0; i < 222; i++) {
        physics.move(state, p, key => !axes && key === 'w', 1 / 120, 1, axes);
        assert.equal(p.crouched, false, `unexpected crouch at ${p.x},${p.y},${p.h}`);
      }
      assert.ok((p.x - 26) * dx + (p.y - 26) * dy > 3.5);
      assert.ok(Math.abs(p.h - 3.018) < .03);
    }
  });
}

test('floor lip contact cannot leave the player stuck crouching in the foot of a ramp', () => {
  const { physics } = setup();
  const p = player(26, 24.015, .018);
  const seam = arena([piece(2), piece(3)], [p]);
  physics.move(seam, p, noKeys, 0);
  assert.equal(p.crouched, false);
  for (let i = 0; i < 75; i++) physics.move(seam, p, key => key === 'w', 1 / 120);
  assert.ok(p.y > 26 && p.h > 1.5);
});

test('placement stays inside the grid and snaps predictably at all twelve levels', () => {
  const { builds } = setup();
  const state = arena();
  for (let l = 0; l <= 11; l++) {
    const floor = piece(2, { l });
    assert.equal(builds.place(state, floor), '');
    assert.equal(builds.place(state, piece(3, { l })), '');
    assert.equal(builds.place(state, piece(1, { l })), '');
    const p = player(26, 22, l * 3 + .018);
    const selection = { k: 2, rotation: 0, material: 0 };
    const atLevel = placementTarget(p, { yaw: 0, pitch: .20 }, selection, state.tiles);
    assert.deepEqual([atLevel.x, atLevel.y, atLevel.l], [6, 6, l]);
    assert.equal(placementTarget(p, { yaw: 0, pitch: -.32 }, selection, state.tiles).l, Math.min(11, l + 1));
    assert.equal(placementTarget(p, { yaw: 0, pitch: .83 }, selection, state.tiles).l, Math.max(0, l - 1));
  }
  const edge = placementTarget(player(.32, .32), { yaw: Math.PI, pitch: .2 }, { k: 2, rotation: 0 },
    state.tiles);
  assert.deepEqual([edge.x, edge.y, edge.l], [0, 0, 0]);
});

test('climb a ramp over a crest wall and cross every two-cell doorway', () => {
  for (const [r,[dx,dy]] of DIRS.entries()) {
    for(const mask of [72,144,288]){
      const {physics}=setup();
      const u=(mask===72?-1:mask===288?1:0)*4/3;
      // Walls count columns from the opposite side when viewed along their outward normal.
      const p=player(26+dy*u,26-dx*u,1.5,r*Math.PI/2);
      const ramp=piece(3,{r}), crest=piece(1,{r}), landing=piece(2,{x:6+dx,y:6+dy,l:1});
      const door=piece(1,{x:6+dx,y:6+dy,l:1,r,mask});
      const far=piece(2,{x:6+2*dx,y:6+2*dy,l:1});
      const state=arena([ramp,crest,landing,door,far],[p]);
      for(let i=0;i<220;i++)physics.move(state,p,key=>key==='w',1/120);
      assert.ok((p.x-26)*dx+(p.y-26)*dy>6.4,JSON.stringify({r,mask,p}));
      assert.equal(p.crouched,false);
    }
  }
});

test('ramp editing retains walkable panels and rejects edits that remove structural support', () => {
  const {builds,physics}=setup();
  const ramp=piece(3), landing=piece(2,{y:7,l:1});
  const state=arena([ramp,landing]);
  assert.equal(builds.edit(state,ramp,12),'This edit would remove support');
  assert.equal(builds.edit(state,ramp,5),'');
  const right=player(27,22);
  const left=player(25,22);
  for(let i=0;i<147;i++){
    physics.move(state,right,key=>key==='w',1/120);
    physics.move(state,left,key=>key==='w',1/120);
  }
  assert.ok(right.h>2);
  assert.equal(left.h,0);
});

test('a reachable aligned ramp preview extends beyond an occupied ramp crest', () => {
  const near=piece(3), next=piece(3,{y:7,l:1});
  const p=player(26,27.8,2.85);
  const target=placementTarget(p,{yaw:0,pitch:.2},{k:3,rotation:0,material:0},[near,next]);
  assert.deepEqual([target.x,target.y,target.l],[6,8,2]);
  assert.equal(setup().builds.check(arena([near,next],[p]),target),'');
});

test('low ceilings still crouch, wall corners slide, and same-height parallel ramps connect', () => {
  const { physics } = setup();
  const crouching = player(26, 26, 1.3);
  const ceiling = arena([piece(2, { l: 1 })], [crouching]);
  physics.move(ceiling, crouching, noKeys, 0);
  assert.equal(crouching.crouched, true);
  crouching.x = 29;
  physics.move(ceiling, crouching, noKeys, 0);
  assert.equal(crouching.crouched, false);

  // Walk along a wall while the diagonal component points into it.
  const walker = player(27.4, 25);
  const corridor = arena([piece(1, { r: 1 }), piece(2)], [walker]);
  for (let i = 0; i < 70; i++) physics.move(corridor, walker, key => key === 'd' || key === 'w', 1 / 120);
  assert.ok(walker.x < 27.59 && walker.y > 26.5);
  assert.equal(walker.crouched, false);

  const crossing = player(27.5, 26, 1.5);
  const ramps = arena([piece(3), piece(3, { x: 7 })], [crossing]);
  for (let i = 0; i < 54; i++) physics.move(ramps, crossing, key => key === 'd', 1 / 120);
  assert.ok(crossing.x > 28.7 && Math.abs(crossing.h - 1.5) < .03);
  assert.equal(crossing.crouched, false);
});

test('continuous ramp building survives a moving jump and still rejects intersecting placement', () => {
  const { physics, builds } = setup();
  const p = player(26, 20);
  const selection = { k: 3, rotation: 0, material: 0 };
  const look = { yaw: 0, pitch: .2 };
  const state = arena([], [p]);
  let leftGround = false;
  for (let frame = 0; frame < 400; frame++) {
    if (frame === 115) p.jumpBuffer = .125;
    physics.move(state, p, key => key === 'w', 1 / 120);
    if (frame >= 115 && !p.ground) leftGround = true;
    const tile = placementTarget(p, look, selection, state.tiles);
    if (!builds.check(state, tile)) assert.equal(builds.place(state, tile), '');
  }
  assert.ok(leftGround && p.h > 6, JSON.stringify({ leftGround, p, tiles: state.tiles }));
  assert.deepEqual(state.tiles.filter(t => t.k === 3).map(t => t.l), [0, 1, 2, 3]);
  const grounded = player(26, 26);
  assert.equal(builds.check(arena([], [grounded]), piece(3)), 'Player in the way');
  assert.equal(builds.check(arena([], [grounded]), piece(2)), '');
});

test('authoritative placement keeps deterministic cell identity and synced floor/ramp combinations', () => {
  const { physics, builds } = setup();
  const engine = { init: () => ({ p: [player(26, 22), player(35, 35)], time: 0, paint: [] }) };
  const floor = piece(2);
  const createState = () => createRound(engine, 'online', 'normal', [floor]);
  const state = createState();
  state.match.phase = 'play';
  const net = createOnlineMatch(createState, physics, builds);
  net.receive({ seat: 0, phase: 'playing', code: 'fixture', round: 1, peerAge: 0, frame: state,
    world: { tiles: state.tiles, nodes: state.nodes }, frameRev: 1, worldRev: 1 });
  const controls = encodeControls(new Set(), 0, .2, 2, true);
  net.tick(controls, 0, true);
  const opts = { k: 3, material: 0, rotation: 0 };
  assert.ok(net.command('place', { ...opts, cell: [1, 1, 0] }, controls));
  net.tick(controls, 0, true);
  assert.equal(net.placementState().tiles.length, 1);
  assert.ok(net.takeEvents().some(event => event.kind === 'blockedBuild'));
  assert.ok(net.command('place', { ...opts, cell: [6, 6, 0] }, controls));
  net.tick(controls, 0, true);
  const world = net.request().world;
  assert.deepEqual(world.tiles.map(pieceSlot), ['floor/0/6/6', 'ramp/0/6/6']);

  // Shoot the edit ray at a floor that shares its slot coordinates with a ramp.
  // The floor can be selected from under the high end while the ramp stays intact.
  const { p } = net.placementState();
  Object.assign(p[0], { x: 26, y: 29.15, h: 0 });
  const floorKey = pieceSlot(world.tiles[0]);
  assert.ok(net.command('edit', { tile: floorKey, previous: 0, mask: 8 }, controls));
  net.tick(controls, 0, true);
  const edited = net.request().world.tiles;
  assert.equal(edited.find(tile => pieceSlot(tile) === floorKey).mask, 8);
  assert.deepEqual(edited.find(tile => tile.k === 3), world.tiles.find(tile => tile.k === 3));
  const rampKey = pieceSlot(edited.find(tile => tile.k === 3));
  assert.ok(net.command('edit', { tile: rampKey, previous: 0, mask: 5 }, controls));
  net.tick(controls, 0, true);
  assert.equal(net.request().world.tiles.find(tile => pieceSlot(tile) === rampKey).mask, 5);
});

test('the moving-target drill stays mobile without firing or placing structures',()=>{
  const {physics,builds}=setup();
  const engine={init:()=>({p:[player(25,18),player(25,28)],time:0,paint:[]})};
  const state=createRound(engine,'cpu','hard',[],'tracking');
  state.match.phase='play';
  for(let i=0;i<720;i++) tickRound(state,new Set(),0,1/120,physics,builds);
  assert.ok(Math.hypot(state.p[1].x-25,state.p[1].y-28)>1);
  assert.equal(state.volley,0);
  assert.equal(state.tiles.length,0);
  assert.equal(state.p[1].score,0);
});

test('the pressure drill applies closer range pressure and counters the player',()=>{
  const {physics,builds}=setup();
  const engine={init:()=>({p:[player(25,18),player(25,28)],time:0,paint:[]})};
  const state=createRound(engine,'cpu','normal',[],'pressure');
  state.match.phase='play';
  for(let i=0;i<480;i++) tickRound(state,new Set(),0,1/120,physics,builds);
  assert.ok(state.volley>0);
  assert.ok(state.match.nextBuild>0);
});

test('slope edits can share a cell if the intersecting ramp panels are removed',()=>{
  const {builds}=setup();
  const cut=piece(3,{r:0,mask:3});
  const cone=piece(4);
  const state=arena([cut]);
  assert.equal(builds.place(state,cone),'');
  assert.equal(builds.edit(state,cut,0),'Ramp and cone intersect');
});

test('course scoring requires validated edits or all three distinct build objectives',()=>{
  const state={p:[player(26,22)],tiles:[]};
  const course=createPracticeCourse(state,'edit-course');
  for(const tile of state.tiles) {
    scorePracticeCourse(course,tile,true);
    assert.equal(course.finished,false);
  }
  for(const tile of state.tiles) scorePracticeCourse(course,{...tile,mask:16},true);
  assert.equal(course.finished,true);

  const build=createPracticeCourse(state,'build-course');
  scorePracticeCourse(build,piece(1),false);
  scorePracticeCourse(build,piece(3),false);
  scorePracticeCourse(build,piece(2),false);
  assert.equal(build.finished,false);
  scorePracticeCourse(build,piece(2,{l:1}),false);
  assert.equal(build.finished,true);
});
