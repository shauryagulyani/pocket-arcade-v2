import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';

const source=readFileSync(new URL('../games/mtb-live.js',import.meta.url),'utf8');
const {accept,render}=runInNewContext(source+'\nmtbRemotePose');
const packet=(serial,s,hop=0)=>[serial,s*10,0,hop*10,0,0];

test('live poses buffer updates and bound prediction over a gap',()=>{
  const rider=accept(null,packet(1,10),0);
  accept(rider,packet(2,15,1),250);
  assert.ok(render(rider,250).s>10 && render(rider,250).s<12);
  assert.equal(render(rider,480).s,15);
  assert.ok(render(rider,800).s<17);
  assert.equal(render(rider,1400).speed,0);
});

test('reordered packets are ignored and a respawn snaps at its checkpoint',()=>{
  const rider=accept(null,packet(7,280),0);
  accept(rider,packet(8,287),250);
  accept(rider,packet(7,280),300);
  assert.equal(rider.target.s,287);
  accept(rider,packet(9,160),501);
  assert.equal(render(rider,503).s,160);
});
