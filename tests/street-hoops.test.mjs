import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../live-engine.js',import.meta.url),'utf8');
const engine=runInNewContext(source+'\nwindow.ArcadeLiveEngine',{window:{}});
const dt=1/60;

for(const [mode,limit] of [['free',10],['midrange',15],['three',15]]) {
  test(mode+' drill counts each shot once and finishes at its limit',()=>{
    const game=engine.init('hoops');
    engine.startDrill(game,mode);
    const firstLocation=[game.p[0].x,game.p[0].y];
    for(let attempt=0;attempt<limit;attempt++){
      const input={seq:String(attempt),acts:[{type:'hoops-shot',held:.72}]};
      for(let i=0;i<120;i++)engine.step(game,[input],dt);
      assert.equal(game.drill.attempts,attempt+1);
      assert.equal(game.drill.makes,attempt+1);
      if(mode!=='free' && attempt===0)assert.notEqual(game.p[0].x,firstLocation[0]);
    }
    assert.equal(game.done,true);
  });
}

test('1v1 uses normal host snapshots, movement and release scoring',()=>{
  const game=engine.init('hoops');
  assert.equal(game.version,4);
  assert.equal(game.drill,undefined);
  for(let i=0;i<50;i++)engine.step(game,[{},{}],dt);
  const x=game.p[1].x;
  for(let i=0;i<30;i++)engine.step(game,[{},{keys:'d'}],dt);
  assert.ok(game.p[1].x>x+30);
  engine.step(game,[{seq:'made',acts:[{type:'hoops-shot',held:.72}]},{}],dt);
  for(let i=0;i<90;i++)engine.step(game,[{},{}],dt);
  assert.equal(game.p[0].score,3);
  assert.equal(game.owner,1);
});

test('a player jumping across the court does not narrow a clean release',()=>{
  const game=engine.init('hoops');
  game.delay=0;
  Object.assign(game.p[0],{x:360,y:190});
  Object.assign(game.p[1],{x:650,y:360,z:27});
  engine.step(game,[{seq:'open',acts:[{type:'hoops-shot',held:.802}]},{}],dt);
  assert.equal(game.ball.kind,'shot');
  assert.equal(game.ball.green,true);
});
