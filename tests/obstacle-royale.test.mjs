import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/obstacle-royale-core.js',import.meta.url),'utf8');
const game=runInNewContext(source+'\nobstacleRoyaleCore');
const tick=1/90;
const human={id:0,name:'You'};

test('a grounded runner can clear the first gap by jumping before its edge',()=>{
  const course=game.courses[0];
  const runner=game.runners([human])[0];
  let jumped=false;
  for(let frame=1;frame<250;frame++){
    const jump=!jumped && runner.s>=11.5;
    if(jump)jumped=true;
    game.step(course,runner,{drive:1,side:0,jump},frame*tick,tick);
  }
  assert.equal(jumped,true);
  assert.ok(runner.s>16);
  assert.equal(runner.falls,0);
});

test('falls restore the last checkpoint and moving platforms carry runners',()=>{
  const course=game.courses[0];
  const runner=Object.assign(game.runners([human])[0],{s:42,x:6,h:-3.19,vertical:-3,checkpoint:22});
  game.step(course,runner,{drive:0,side:0,jump:false},1,tick);
  assert.equal(runner.s,22);
  assert.equal(runner.x,0);
  assert.equal(runner.falls,1);
  const bridge=course.pontoons[0];
  runner.penalty=0;runner.s=28;runner.x=game.platformX(bridge,1-tick);
  game.step(course,runner,{drive:0,side:0,jump:false},1,tick);
  assert.ok(Math.abs(runner.x-game.platformX(bridge,1))<1e-6);
  assert.equal(runner.h,0);
});

test('the bot cup can qualify four runners, then two, then award one winner',()=>{
  let names=game.bots;
  for(const [i,course] of game.courses.entries()){
    const entrants=game.runners(names);
    for(let frame=1;frame<=5850;frame++){
      const time=frame*tick;
      for(const runner of entrants)game.step(course,runner,game.botInput(course,runner,time),time,tick);
    }
    const qualified=game.qualifiers(entrants,[4,2,1][i]);
    assert.equal(qualified.length,[4,2,1][i]);
    assert.ok(qualified.every(runner=>runner.bot && Number.isFinite(runner.finish)));
    names=qualified;
  }
});
