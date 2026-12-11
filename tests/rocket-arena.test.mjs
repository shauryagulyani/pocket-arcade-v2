import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/rocket-arena-core.js',import.meta.url),'utf8');
const rules=runInNewContext(source+'\n;rocketArenaCore');
const tick=1/120;
const drive={drive:1,turn:0,boost:false,jump:false};

function advance(state,input,seconds) {
  for (let i=0;i<Math.round(seconds/tick);i++) rules.step(state,input,tick);
}

test('a training drive moves the ball into goal and restarts kickoff',()=>{
  const match=rules.create({opponent:'practice',seconds:0,limit:0});
  assert.equal(match.cars.length,1);
  advance(match,drive,6.25);
  assert.equal(match.scores[0],1);
  assert.equal(match.scores[1],0);
  assert.equal(match.phase,'goal');
  advance(match,rules.idle,1.5);
  assert.equal(match.phase,'kickoff');
  assert.equal(match.ball.x,0);
});

test('boost increases speed, runs out and recovers, while a jump lands',()=>{
  const match=rules.create({opponent:'practice',seconds:0,limit:0});
  match.phase='play';
  match.cars[0].y=-10;
  advance(match,{...drive,boost:true,jump:true},.24);
  assert.ok(match.cars[0].z>1);
  assert.ok(match.cars[0].boost<100);
  assert.ok(match.cars[0].vx>5);
  advance(match,{...rules.idle,boost:true},3);
  assert.equal(match.cars[0].z,0);
  assert.equal(match.cars[0].boosting,false);
  const remaining=match.cars[0].boost;
  advance(match,rules.idle,1);
  assert.ok(match.cars[0].boost>remaining);
});

test('shots outside the mouth or above the bar rebound',()=>{
  for (const [y,z] of [[8,rules.radius],[0,4]]) {
    const match=rules.create({opponent:'practice',seconds:0,limit:0});
    match.phase='play';
    Object.assign(match.ball,{x:26.1,y,z,vx:19});
    advance(match,rules.idle,.07);
    assert.equal(match.scores[0],0);
    assert.ok(match.ball.vx<0);
  }
});

test('side contact takes the car orientation into account and an over-bar edge rebounds',()=>{
  const match=rules.create({opponent:'practice'});
  match.phase='play';
  Object.assign(match.cars[0],{x:0,y:0,angle:Math.PI/2});
  Object.assign(match.ball,{x:1.61,y:0,vx:-5});
  rules.step(match,rules.idle,tick);
  assert.ok(match.ball.vx<0);
  Object.assign(match.cars[0],{x:-12,y:0});
  Object.assign(match.ball,{x:26.22,y:0,z:rules.field.goalHeight-rules.radius+.12,vx:16,vy:0,vz:0});
  rules.step(match,rules.idle,tick);
  assert.ok(match.ball.vx<0);
  assert.equal(match.scores[0],0);
});

test('a tied clock starts overtime, which ends on the next goal',()=>{
  const match=rules.create({opponent:'rookie',seconds:60,limit:3});
  match.phase='play';match.remaining=.02;
  advance(match,rules.idle,.04);
  assert.equal(match.overtime,true);
  assert.equal(match.phase,'kickoff');
  advance(match,rules.idle,2);
  Object.assign(match.ball,{x:26.8,y:0,z:rules.radius,vx:12,vy:0,vz:0});
  advance(match,rules.idle,1.6);
  assert.equal(match.scores[0],1);
  assert.equal(match.phase,'final');
});

test('private human opponent responds only to the remote controls',()=>{
  const match=rules.create({opponent:'human'});
  advance(match,rules.idle,4);
  assert.equal(match.cars[1].x,12);
  for(let i=0;i<120;i++)rules.step(match,rules.idle,tick,drive);
  assert.ok(match.cars[1].x<7);
  assert.equal(match.cars[0].x,-12);
  assert.equal(rules.controls({turn:10,drive:-10,jump:true,boost:'yes'}).turn,1);
  assert.equal(rules.controls({turn:10,drive:-10,jump:true,boost:'yes'}).boost,false);
});

test('network snapshots require the correct protocol and two finite car poses',()=>{
  const state=rules.create({opponent:'human'});
  const packet={game:'rocket-arena',version:1,state};
  assert.equal(rules.readSnapshot(packet),state);
  assert.equal(rules.readSnapshot({...packet,version:2}),null);
  assert.equal(rules.readSnapshot({...packet,state:{...state,cars:[]}}),null);
  state.cars[1].x=Infinity;
  assert.equal(rules.readSnapshot(packet),null);
});

test('wall-pass training sends a moving ball across the arena and alternates the feed after a goal',()=>{
  const match=rules.create({opponent:'practice',seconds:0,limit:0,drill:'wall-pass'});
  assert.equal(match.cars.length,1);
  assert.equal(match.ball.y,12);
  advance(match,rules.idle,2.75);
  assert.ok(match.ball.y<10);
  match.phase='goal';match.delay=0;match.scores[0]=1;
  advance(match,rules.idle,tick);
  assert.equal(match.ball.y,-12);
  assert.ok(match.ball.vy>0);
});
