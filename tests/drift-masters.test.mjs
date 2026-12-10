import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/driftmasters.js',import.meta.url),'utf8');
const chain=runInNewContext(source+'\ndriftChainWindow',{registerGame(){}});

test('a brief straightening links two drifts without awarding points in the gap',()=>{
  const earned=chain({seconds:1.98,gap:0,tier:1},true,110,.28,.03);
  assert.equal(earned.tier,2);
  const transition=chain(earned,true,105,.08,.17);
  assert.equal(transition.points,0);
  assert.equal(transition.tier,2);
  assert.equal(chain(transition,true,100,.27,.03).tier,2);
  assert.equal(chain(transition,true,100,.08,.12).tier,0);
  assert.equal(chain(earned,false,110,.28,.01).tier,0);
});
