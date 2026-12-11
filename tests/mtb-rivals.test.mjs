import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import test from 'node:test';
import '../supabase/functions/verify-mtb/simulator.js';

const core=globalThis.mtbDownhillCore;
const source=readFileSync(new URL('../games/mtb-rivals.js',import.meta.url),'utf8');
const rivals=runInNewContext(source+'\nmtbRivals',{mtbDownhillCore:core});
for(const track of core.environments) {
  test('both offline riders clear every gate on '+track.name,()=>{
    const field=rivals.create();
    for(let i=0;i<core.maxTicks && field.some(rider=>!rider.state.done);i++) {
      rivals.step(field,track,1/core.tickRate);
    }
    for(const {state} of field) {
      assert.equal(state.done,true);
      assert.equal(state.checkpoint,core.segments);
      assert.equal(state.s,track.length);
    }
    assert.notEqual(field[0].state.time,field[1].state.time);
  });
}

for(const track of core.practiceRoutes) {
  test('both riders can complete the Simulation line at '+track.name,()=>{
    const field=rivals.create();
    for(let i=0;i<core.maxTicks && field.some(rider=>!rider.state.done);i++) {
      rivals.step(field,track,1/core.tickRate,'simulation');
    }
    for(const {state} of field) {
      assert.equal(state.checkpoint,core.segments);
      assert.equal(state.s,track.length);
      assert.ok(state.time<100);
    }
  });
}
