import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/minigolf.js',import.meta.url),'utf8');
const contact=runInNewContext(source+'\nminiGolfContact',{registerGame(){}});

test('a glancing corner redirects both components and moves the ball clear of the wall',()=>{
  const ball={x:96,y:96,vx:80,vy:28};
  assert.equal(contact(ball,[100,100,24,18]),true);
  assert.ok(ball.vx<80 && ball.vy<0);
  assert.equal(contact(ball,[100,100,24,18]),false);
});

test('a sliding gate transfers momentum and an opening gate leaves a separating shot alone',()=>{
  const wall=[100,100,24,18];
  const stationary={x:128,y:109,vx:0,vy:0};
  assert.equal(contact(stationary,wall,42),true);
  assert.ok(stationary.vx>60);
  const rolling={x:128,y:109,vx:80,vy:0};
  contact(rolling,wall,42);
  assert.equal(rolling.vx,80);
});

test('the aiming guide previews a rebound while leaving the shot state intact',()=>{
  const {putt,guide}=runInNewContext(source+'\n({putt:miniGolfPutt,guide:miniGolfGuide})',{registerGame(){}});
  const shot=putt(110,130,100,{x:58,y:130});
  const path=guide(shot,[[150,100,12,60]],()=>[],()=>0);
  assert.ok(path[1][0]>path[0][0]);
  assert.ok(path.at(-1)[0]<path[3][0]);
  assert.equal(shot.x,110);
  assert.equal(shot.vx,416);
});
