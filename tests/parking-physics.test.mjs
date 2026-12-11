import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../games/parking-physics.js',import.meta.url),'utf8');
const parking=runInNewContext(source+'\nparkingPhysics');

test('a narrow barrier crossing the side of the car registers contact without contained corners',()=>{
  const car={x:180,y:200,angle:Math.PI/4};
  assert.equal(parking.collision(car,[[145,196,70,8]]),true);
  assert.equal(parking.collision(car,[[145,236,70,8]]),false);
});

test('parking accepts either direction and checks the whole footprint',()=>{
  const bay={x:75,y:170};
  assert.equal(parking.withinBay({...bay,angle:Math.PI/2},bay),true);
  assert.equal(parking.withinBay({...bay,angle:-Math.PI/2},bay),true);
  assert.equal(parking.withinBay({...bay,angle:.6},bay),false);
  assert.equal(parking.withinBay({x:85,y:170,angle:Math.PI/2},bay),false);
});

test('reverse steering turns the opposite way and the brake wins over throttle',()=>{
  const forward=parking.reset(), reverse=parking.reset();
  const dt=1/120;
  for(let i=0;i<25;i++) {
    parking.advance(forward,{turn:1,drive:.7,brake:false},[],dt);
    parking.advance(reverse,{turn:1,drive:-.7,brake:false},[],dt);
  }
  assert.ok(forward.angle> -Math.PI/2);
  assert.ok(reverse.angle< -Math.PI/2);
  const speed=forward.speed;
  parking.advance(forward,{turn:1,drive:1,brake:true},[],dt);
  assert.ok(forward.speed<speed);
});

test('the car uses the available travel before contact instead of stopping a full tick early',()=>{
  const car={x:55,y:200,angle:0,speed:110,steering:0};
  const obstacle=[[77,190,9,22]];
  assert.ok(parking.advance(car,{drive:1,turn:0,brake:0},obstacle,1/60)>100);
  assert.ok(car.x>55.9 && car.x<=56);
  assert.equal(parking.collision(car,obstacle),false);
  assert.equal(car.speed,0);
});
