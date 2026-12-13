import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
import '../../supabase/functions/verify-mtb/simulator.js';

const filename = process.argv[2];
if (!filename) throw Error('Pass the output staging replay fixture filename.');

const core = globalThis.mtbDownhillCore;
const track = core.pinewood;
const bike = 'downhill';
const run = core.create();
const controls = [];
for (let tick = 0; tick < 10000 && !run.done; tick++) {
  const steer = Math.max(-1, Math.min(1, -run.offset * .85 - run.lateral * .15));
  const hop = track.rocks.some(([s,x]) => s > run.s + 1.9 && s < run.s + 4.5 && Math.abs(run.offset - x) < 1.3);
  const input = core.recordInput(controls, {drive:1, brake:0, steer, hop, trick:run.hop>0});
  core.step(run, input, track, core.bikes[bike], 1/core.tickRate);
}
const {score} = core.replayVerified(track.id, bike, controls);
assert.equal(score, 59975);
await writeFile(filename, JSON.stringify({track:track.id, bike, score, controls}) + '\n');
