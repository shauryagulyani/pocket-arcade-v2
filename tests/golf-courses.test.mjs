import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { test } from 'node:test';
import assert from 'node:assert/strict';

const games = ['golf-courses-data.js','golf-physics.js'].map(script =>
  readFileSync(new URL('../games/'+script,import.meta.url),'utf8')).join('\n');
const [courses,physics] = runInNewContext(games+'\n;[golfCourses,golfPhysics]');
const step = 1/120;
// Angles in radians, percentage power and seconds waited before each shot.
const routes = {
  "First Light": [[0, 64, 0]],
  "Split Cedar": [[-0.6981317, 82, 0], [1.3750969, 6, 0]],
  "Pine Needles": [[0.8765892, 94, 0], [1.1363899, 8, 0]],
  "Up the Ridge": [[0, 58, 0]],
  "Fern Run": [[-0.4402569, 100, 0], [1.3056466, 14, 0]],
  "Creek Crossing": [[0, 64, 0]],
  "Dust Bowl": [[0.5478508, 100, 0], [-1.7212536, 8, 0]],
  "Switchback": [[0.9554554, 100, 0]],
  "Red Channel": [[0, 64, 0]],
  "Copper Gate": [[0.2617994, 88, 0]],
  "Canyon Ferry": [[0.8545566, 98, 0], [-0.1425004, 12, 0]],
  "Mesa Crown": [[-0.7020562, 100, 0], [-0.3718959, 14, 0]],
  "Harbour Lights": [[-0.2267988, 62, 0]],
  "Boardwalk": [[0.8765892, 100, 0], [-0.0977845, 12, 0]],
  "Tidepool": [[0.6981317, 82, 0], [-1.3750969, 6, 0]],
  "Beacon Turn": [[-0.942, 94, 1.5], [-2.7048149, 6, 0]],
  "Night Ferry": [[-0.4324078, 78, 0]],
  "Last Lantern": [[-0.8726646, 98, 0], [-2.8927277, 98, 0]],
};

for (const course of courses) {
  test(course.name+' has six playable holes', () => {
    assert.equal(course.holes.length,6);
    for (const hole of course.holes) {
      let [x,y] = hole.tee;
      let outcome, time = 0;
      for (const [angle,power,wait] of routes[hole.name]) {
        time += wait;
        const ball = physics.launch(x,y,angle,power);
        for (let frame=0;frame<1200;frame++) {
          time += step;
          outcome = physics.step(ball,hole,step,time);
          if (outcome !== 'moving') break;
        }
        assert.ok(['hole','stop'].includes(outcome), hole.name);
        [x,y] = [ball.x,ball.y];
      }
      assert.equal(outcome,'hole',hole.name);
    }
  });
}

test('verified online rounds use the same course geometry as the browser', () => {
  const migration = readFileSync(new URL('../supabase/migrations/20261208130838_v81_verified_golf.sql',import.meta.url),'utf8');
  const databaseCourses = JSON.parse(migration.split('$courses$')[1]);
  const browserCourses = courses.map(course => course.holes.map(({name,par,...geometry}) => geometry));
  assert.deepEqual(databaseCourses,JSON.parse(JSON.stringify(browserCourses)));
});
