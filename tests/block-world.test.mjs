import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const core=runInNewContext(readFileSync(new URL('../games/block-world-core.js',import.meta.url),'utf8')+'\n;blockWorldCore');
const fixture={format:1,name:'Test garden',seed:123,biome:'meadow',edits:[]};

test('seeded worlds are deterministic and keep edits in a portable snapshot',()=>{
  const first=core.create(fixture), second=core.create(fixture);
  assert.deepEqual(first.cells,second.cells);
  assert.ok(core.set(first,8,16,8,8));
  const restored=core.create(JSON.parse(JSON.stringify(core.snapshot(first))));
  assert.equal(core.get(restored,8,16,8),8);
  assert.equal(core.get(second,8,16,8),0);
  assert.ok(core.set(restored,8,16,8,0));
  assert.equal(restored.edits.size,0);
});

test('world import rejects extra fields, duplicate edits and invalid coordinates',()=>{
  for (const candidate of [
    {...fixture,biome:['meadow']},{...fixture,script:'invalid'},{...fixture,edits:[[0,0]]},
    {...fixture,edits:[[8192,8],[8192,3]]},{...fixture,edits:[[8192,99]]}
  ]) assert.throws(()=>core.clean(candidate),/valid Block World file|block edit/);
  assert.equal(core.set(core.create(fixture),0,0,0,0),false);
});

test('a ray returns the hit and placement side, and player movement respects blocks',()=>{
  const world=core.create(fixture);
  core.set(world,10,17,10,8);
  const hit=core.trace(world,[8.5,17.5,10.5],[1,0,0]);
  assert.equal(JSON.stringify(hit.cell),'[10,17,10]');
  assert.equal(JSON.stringify(hit.adjacent),'[9,17,10]');
  const position=[9.55,17,10.5];
  assert.equal(core.move(world,position,[.28,0,0])[0],true);
  assert.ok(position[0]<10);
});

test('chunk geometry drops hidden faces, including across a chunk seam',()=>{
  const world=core.create(fixture);
  world.cells.fill(0);
  core.set(world,7,17,5,8);
  core.set(world,8,17,5,8);
  const a=core.meshChunk(world,0,0),b=core.meshChunk(world,1,0);
  assert.equal(a.positions.length,5*6*3);
  assert.equal(b.positions.length,5*6*3);
  assert.equal(a.positions.length,a.normals.length);
  assert.equal(a.positions.length,a.colors.length);
});
