import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import * as THREE from '../build-webgl/vendor/three/three.module.js';

const scripts = ['speed-trials-core','speed-trials-render'].map(name=>
  readFileSync(new URL('../games/'+name+'.js',import.meta.url),'utf8'));
const [core,renderer] = runInNewContext(scripts.join('\n')+'\n;[speedTrialsCore,speedTrialsRender]');

test('all five circuits reach every gate and have attainable medals', () => {
  assert.equal(core.tracks.length,5);
  for (const data of core.tracks) {
    const track = renderer.trackGeometry(THREE,data);
    const race = core.create();
    for (let frame=0;frame<120*80 && !race.done;frame++) {
      const bend = track.bend(race.distance);
      const drift = Math.max(-13,Math.min(13,bend*race.speed*race.speed*.17));
      const steer = (drift-race.offset*1.4)/Math.max(1,Math.min(16,race.speed*.4));
      core.step(race,{steer:Math.max(-1,Math.min(1,steer)),throttle:1,brake:0},track,1/120);
    }
    assert.equal(race.done,true,track.name);
    assert.equal(race.splits.length,track.laps*core.checkpointsPerLap);
    assert.equal(race.penalty,0);
    assert.ok(race.time<core.medals(track)[0][1]);
  }
});

test('respawn restores the last gate and adds three seconds', () => {
  const track = renderer.trackGeometry(THREE,core.tracks[0]);
  const race = {...core.create(),checkpoint:2,distance:200,time:8,offset:3,sideSpeed:-4,speed:20};
  core.respawn(race,track);
  assert.equal(race.distance,track.length*2/5);
  assert.equal(race.time,11);
  assert.equal(race.penalty,3);
  assert.equal(race.offset,0);
  assert.equal(race.speed,0);
});

test('ghost samples interpolate and skip the respawn gap', () => {
  const record = {version:core.version,frames:[[0,0,0],[.1,2,1],[3.2,0,0],[3.3,1,0]]};
  assert.equal(core.ghostAt(record,.05).distance,1);
  assert.equal(core.ghostAt(record,1).distance,2);
  assert.equal(core.ghostAt(record,3.3),null);
  assert.equal(core.ghostAt({...record,version:0},.05),null);
});

test('replays retain the final pose and leave saved ghost playback unchanged', () => {
  const record = {version:core.version,frames:[[0,0,0],[.1,2,1],[3.2,0,0],[3.3,1,0]]};
  assert.equal(core.replayAt(record,1).distance,2);
  assert.equal(core.replayAt(record,3.3).distance,1);
  assert.equal(core.replayAt(record,4).distance,1);
  assert.equal(core.ghostAt(record,3.3),null);
  assert.equal(core.replayAt({...record,frames:[]},0),null);
});
