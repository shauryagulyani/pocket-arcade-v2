import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/mtb-downhill-core.js',import.meta.url),'utf8');
const core=runInNewContext(source+'\nmtbDownhillCore');
const dt=1/120;
const idle={drive:0,brake:0,steer:0,hop:false,trick:false};

test('each trail can finish within its gold target and score style points',()=>{
  assert.equal(core.trails.length,4);
  for(const trail of core.trails) {
    const run=core.create();
    for(let i=0;i<120*65 && !run.done;i++) {
      const steer=Math.max(-1,Math.min(1,-run.offset*.85));
      const hop=trail.rocks.some(([s,x])=>s>run.s+1.8 && s<run.s+4.25 && Math.abs(run.offset-x)<1.1);
      core.step(run,{...idle,drive:1,steer,hop,trick:run.hop>0},trail,core.bikes.sprint,dt);
    }
    assert.ok(run.done,trail.name);
    assert.equal(run.checkpoint,4);
    assert.equal(run.penalty,0);
    assert.ok(run.time<trail.gold,trail.name);
    assert.ok(run.landed>0);
  }
});

test('brakes slow the bike and an out-of-bounds ride resets to the last gate',()=>{
  const trail=core.trails[0];
  const run={...core.create(),s:200,speed:18,checkpoint:1};
  for(let i=0;i<48;i++) core.step(run,{...idle,brake:1},trail,core.bikes.trail,dt);
  assert.ok(run.speed<12);
  run.offset=trail.width;
  const before=run.time;
  core.step(run,idle,trail,core.bikes.trail,dt);
  assert.equal(run.penalty,1);
  assert.equal(run.s,trail.length/4);
  assert.equal(run.speed,0);
  assert.ok(run.time>=before+2.5);
});

test('aerial tricks score only after landing and taking off is edge-triggered',()=>{
  const trail=core.trails[0];
  const run={...core.create(),speed:8};
  core.step(run,{...idle,hop:true,trick:true},trail,core.bikes.trail,dt);
  assert.ok(run.hop>0);
  assert.equal(run.tricks,0);
  for(let i=0;i<110;i++) core.step(run,{...idle,hop:true,trick:true},trail,core.bikes.trail,dt);
  assert.equal(run.landed,1);
  assert.equal(run.hop,0);
  assert.ok(run.tricks>100);
});

test('ghost samples interpolate, hold across a respawn and expire at the finish',()=>{
  const ghost={version:core.version,time:4,frames:[[0,0,0,0],[.2,4,1,2],[3.4,0,0,0],[4,2,0,0]]};
  assert.equal(core.ghostAt(ghost,.1).s,2);
  assert.equal(core.ghostAt(ghost,.1).hop,1);
  assert.equal(core.ghostAt(ghost,2).s,4);
  assert.equal(core.ghostAt(ghost,4),null);
});
