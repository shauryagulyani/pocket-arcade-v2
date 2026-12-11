import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../supabase/functions/verify-mtb/simulator.js',import.meta.url),'utf8');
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

test('Pinewood Valley can reach each checkpoint and finish with a stunt record',()=>{
  const track=core.pinewood;
  const run=core.create();
  const gates=new Set();
  for(let i=0;i<120*90 && !run.done;i++) {
    const steer=Math.max(-1,Math.min(1,-run.offset*.85));
    const hop=track.rocks.some(([s,x])=>s>run.s+2.1 && s<run.s+4.35 && Math.abs(run.offset-x)<1.05);
    core.step(run,{...idle,drive:1,steer,hop,trick:run.hop>0},track,core.bikes.downhill,dt);
    gates.add(run.checkpoint);
  }
  assert.equal(run.done,true);
  assert.deepEqual([...gates],[0,1,2,3,4]);
  assert.equal(run.penalty,0);
  assert.ok(run.time<track.gold,run.time+' seconds');
  assert.ok(run.tricks>300);
});

test('Pinewood traction, banks, rock contacts and tilted landing use the track geometry',()=>{
  const track=core.pinewood;
  assert.equal(core.sector(track,240).surface,'Loose gravel');
  assert.ok(core.sector(track,240).grip<core.sector(track,10).grip);
  assert.notEqual(core.height(track,83,3),core.height(track,83,-3));
  const [s,offset]=track.rocks[0];
  const low={...core.create(),s:s-.6,offset,speed:12};
  const high={...low,hop:1.2};
  core.step(low,idle,track,core.bikes.trail,dt);
  core.step(high,idle,track,core.bikes.trail,dt);
  assert.equal(low.collisions,1);
  assert.equal(high.collisions,0);
  const jump={...core.create(),speed:10,hop:.15,vy:5.9};
  core.step(jump,{...idle,steer:.9,trick:true},track,core.bikes.trail,dt);
  while(jump.hop>0) core.step(jump,idle,track,core.bikes.trail,dt);
  assert.equal(jump.lastTrick,'360');
  assert.equal(jump.landed,1);
});

test('rewind restores a bounded history and interpolation snaps at checkpoint recovery',()=>{
  const history=core.rewindBuffer(), run=core.create();
  for(let i=0;i<161;i++) history.save({...run,s:i,time:i/30,tricks:i});
  for(let i=160;i>40;i--) {
    assert.equal(history.back(run),true);
    assert.equal(run.s,i);
    assert.equal(run.tricks,i);
  }
  assert.equal(history.back(run),false);
  const previous={...run,s:10};
  const next={...run,s:12};
  assert.equal(core.interpolate(previous,next,.5,{}).s,11);
  next.penalty++;
  assert.equal(core.interpolate(previous,next,.5,{}).s,12);
});

test('all six modern trails finish with ordered sectors and attainable medals',()=>{
  assert.equal(new Set(core.environments.map(track=>track.area)).size,6);
  for(const track of core.environments) {
    const run=core.create();
    const gates=new Set();
    for(let i=0;i<120*90 && !run.done;i++) {
      const steer=Math.max(-1,Math.min(1,-run.offset*.85-run.lateral*.15));
      const hop=track.rocks.some(([s,x])=>s>run.s+1.9 && s<run.s+4.5 && Math.abs(run.offset-x)<1.3);
      core.step(run,{...idle,drive:1,steer,hop,trick:run.hop>0},track,core.bikes.downhill,dt);
      gates.add(run.checkpoint);
    }
    assert.deepEqual([...gates],[0,1,2,3,4],track.name);
    assert.equal(run.s,track.length);
    assert.equal(run.penalty,0);
    assert.ok(run.time<track.gold,track.name+' '+run.time);
    assert.ok(run.landed>2,track.name);
  }
});

test('ice produces longer stopping distance and a hard impact settles before checkpoint recovery',()=>{
  const track=core.environments.find(track=>track.id==='frozen');
  const ice={...core.create(),s:305,speed:14};
  const snow={...core.create(),s:35,speed:14};
  for(let i=0;i<60;i++) {
    core.step(ice,{...idle,brake:1},track,core.bikes.trail,dt);
    core.step(snow,{...idle,brake:1},track,core.bikes.trail,dt);
  }
  assert.ok(ice.speed>snow.speed+.5);
  const [s,offset]=track.rocks.find(([distance])=>distance>track.sectors[0].end);
  const run={...core.create(),s:s-.47,offset,speed:19,checkpoint:1};
  core.step(run,idle,track,core.bikes.downhill,dt);
  assert.ok(run.crashTime>0);
  assert.equal(run.penalty,0);
  for(let i=0;i<145;i++) core.step(run,idle,track,core.bikes.downhill,dt);
  assert.equal(run.penalty,1);
  assert.ok(Math.abs(run.s-track.sectors[0].end)<.2);
});

test('simulation loads the fork during braking and settles without changing the arcade state',()=>{
  const course=core.pinewood;
  const rules=core;
  const bike=rules.bikes.enduro, arcade=rules.create(), simulation=rules.create(), dt=1/rules.tickRate;
  for(const run of [arcade,simulation]) Object.assign(run,{s:38,speed:14});
  for(let i=0;i<30;i++) {
    const input={drive:0,brake:.8,steer:.3,hop:false,trick:false};
    rules.step(arcade,input,course,bike,dt);
    rules.step(simulation,input,course,bike,dt,'simulation');
  }
  assert.equal(arcade.load,0);
  assert.ok(simulation.load>.25);
  assert.notEqual(simulation.suspension,arcade.suspension);
  assert.ok(simulation.speed<14);
  assert.ok(simulation.rearTravel>=0 && simulation.rearTravel<.24);
});
