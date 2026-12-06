import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const script = readFileSync(new URL('../arcade-golf-maps.js',import.meta.url),'utf8');
const maps = runInNewContext(script+'\n;arcadeGolfMaps');

test('golf maps produce playable positions and ramp directions', () => {
  const map = maps.create();
  map.cells[0] = 'north';
  map.cells[1] = 'sand';
  const hole = maps.holeFor(map);
  assert.equal(JSON.stringify(hole.tee),'[2.5,5.5]');
  assert.equal(JSON.stringify(hole.cup),'[15.5,5.5]');
  assert.equal(JSON.stringify(hole.ramps),'[[1,1,1,1,0,-1]]');
  assert.equal(JSON.stringify(hole.sand),'[[2,1,1,1]]');
});

test('golf maps validate bounded formats, tile kinds and connectivity', () => {
  assert.throws(()=>maps.validate({...maps.create(),format:2}),/valid Pocket Arcade/);
  assert.throws(()=>maps.validate({...maps.create(),script:'something'}),/valid Pocket Arcade/);
  const map = maps.create();
  map.cells[0] = 'invalid';
  assert.throws(()=>maps.validate(map),/valid Pocket Arcade/);
  map.cells[0] = 'tee';
  assert.throws(()=>maps.validate(map),/one tee/);
  map.cells[0] = 'grass';
  for (let row=0;row<maps.height;row++) map.cells[row*maps.width+7] = 'wall';
  assert.throws(()=>maps.validate(map),/route between/);
});
